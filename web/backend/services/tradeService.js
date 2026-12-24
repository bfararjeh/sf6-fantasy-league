import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../db/supabaseClient.js';
import { globalCache } from './ttlCache.js';

const TRADE_WINDOWS_TTL_MS = 15 * 60 * 1000; // 15 minutes: trade window dates are fixed ahead of time
const PLAYERS_TTL_MS = 5 * 60 * 1000; // 5 minutes: shared with LeaderboardService.getPlayers()
const MAX_TRADE_NOTE_LENGTH = 120;

export class TradeService {
	/**
	 * @param {import('./baseService.js').BaseService} base
	 */
	constructor(base) {
		this.base = base;
		this.supabase = base.supabase;
		this.userId = base.userId;
	}

	/**
	 * @returns {Promise<import('../types.js').TradeWindow[]>}
	 */
	async getTradeWindows() {
		// Cache shared trade windows so every visit to /trades doesn't re-query the calendar.
		return await globalCache.getOrFetch('trade_windows', TRADE_WINDOWS_TTL_MS, async () => {
			const data = await this.base.verifyQuery(
				this.supabase.from('trade_windows').select('*').order('start_date', { ascending: true }),
			);
			return data || [];
		});
	}

	/**
	 * Fetches pending trade requests involving `userId` scoped to the active trade window and active league.
	 *
	 * @param {string | null} userId
	 * @param {number | null} [activeWindowId]
	 * @param {string | null} [leagueId]
	 * @returns {Promise<import('../types.js').TradeRequest[]>}
	 */
	async getOpenRequests(userId, activeWindowId = undefined, leagueId = undefined) {
		let windowId = activeWindowId;
		if (windowId === undefined) {
			const nowMs = Date.now();
			const windows = await this.getTradeWindows();
			const current = windows.find(
				(w) => new Date(w.start_date).getTime() <= nowMs && nowMs <= new Date(w.end_date).getTime(),
			);
			windowId = current ? current.id : null;
		}

		if (windowId === null) {
			return [];
		}

		const targetLeagueId = leagueId === undefined ? await this.base.getMyLeague() : leagueId;
		if (targetLeagueId === null) {
			return [];
		}

		const data = await this.base.verifyQuery(
			this.supabase
				.from('trade_requests')
				.select('*')
				.eq('league_id', targetLeagueId)
				.eq('trade_window_id', windowId)
				.or(`initiator_id.eq.${userId},receiver_id.eq.${userId}`),
		);
		return data || [];
	}

	/**
	 * @returns {Promise<import('../types.js').PlayerRow[]>}
	 */
	async getPoolPlayers() {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not in a league.');
		}

		/** @type {{ player_name: string }[]} */
		const claimed = await this.base.verifyQuery(
			this.supabase
				.from('team_players')
				.select('player_name')
				.eq('league_id', leagueId)
				.is('left_at', null),
		);

		const claimedNames = new Set((claimed || []).map((p) => p.player_name));
		if (claimedNames.size === 0) {
			return [];
		}

		// Pull the full player pool from globalCache instead of downloading every player from Supabase again.
		const allPlayers = await globalCache.getOrFetch('players', PLAYERS_TTL_MS, async () => {
			const players = await this.base.verifyQuery(this.supabase.from('players').select('*'));
			return players || [];
		});

		return (allPlayers || []).filter((p) => !claimedNames.has(p.name));
	}

	/**
	 * @returns {Promise<Record<string, unknown>[]>}
	 */
	async getTradeHistory() {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not in a league.');
		}

		const data = await this.base.verifyQuery(
			this.supabase
				.from('trades')
				.select('*')
				.eq('league_id', leagueId)
				.order('completed_at', { ascending: false }),
		);
		return data || [];
	}

	/**
	 * Fires a non-blocking trade email notification through the `send-trade-email` Edge Function.
	 *
	 * @param {{ type: 'request' | 'accepted' | 'rejected', league_id: string, recipient_id: string, initiator_player: string, receiver_player: string, note?: string | null }} payload
	 */
	_notifyTradeEmail(payload) {
		if (!this.base.accessToken || !SUPABASE_URL || !SUPABASE_ANON_KEY) return;
		const url = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/send-trade-email`;
		fetch(url, {
			method: 'POST',
			headers: {
				apikey: SUPABASE_ANON_KEY,
				Authorization: `Bearer ${this.base.accessToken}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(4000),
		}).catch(() => {});
	}

	/**
	 * Creates a pending user-to-user trade request within an active trade window via atomic RPC.
	 *
	 * @param {string | null} initiatorId
	 * @param {string} receiverId
	 * @param {string} initiatorPlayer
	 * @param {string} receiverPlayer
	 * @param {string | null} [note]
	 * @returns {Promise<boolean>}
	 */
	async createPlayerRequest(initiatorId, receiverId, initiatorPlayer, receiverPlayer, note = null) {
		const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
		if (!uuidRegex.test(String(initiatorId)) || !uuidRegex.test(String(receiverId))) {
			throw new Error('Invalid user ID.');
		}
		if (String(initiatorId) === String(receiverId)) {
			throw new Error('You cannot trade with yourself.');
		}

		const trimmedNote = note ? String(note).trim() : '';
		if (trimmedNote.length > MAX_TRADE_NOTE_LENGTH) {
			throw new Error(`Trade note must be ${MAX_TRADE_NOTE_LENGTH} characters or less.`);
		}
		if (trimmedNote.includes('<') || trimmedNote.includes('>')) {
			throw new Error('Trade note contains unsupported characters.');
		}

		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not in a league.');
		}

		const cleanNote = trimmedNote || null;
		const { error } = await this.supabase.rpc('create_player_request', {
			p_league_id: leagueId,
			p_receiver_id: receiverId,
			p_initiator_player: initiatorPlayer,
			p_receiver_player: receiverPlayer,
			p_note: cleanNote,
		});

		if (error) {
			throw new Error(error.message);
		}

		this._notifyTradeEmail({
			type: 'request',
			league_id: leagueId,
			recipient_id: receiverId,
			initiator_player: initiatorPlayer,
			receiver_player: receiverPlayer,
			note: cleanNote,
		});

		return true;
	}

	/**
	 * Accepts a pending incoming trade request via atomic Postgres RPC.
	 *
	 * @param {string | number} requestId
	 * @returns {Promise<boolean>}
	 */
	async acceptRequest(requestId) {
		const existingRows = await this.base.verifyQuery(
			this.supabase
				.from('trade_requests')
				.select('initiator_id, league_id, initiator_player, receiver_player, note')
				.eq('request_id', requestId)
				.eq('receiver_id', this.userId),
		);
		const reqRow = /** @type {import('../types.js').TradeRequest | undefined} */ (
			existingRows?.[0]
		);

		const { error } = await this.supabase.rpc('accept_trade_request', {
			p_request_id: requestId,
			p_receiver_id: this.userId,
		});

		if (error) {
			const msg = error.message || '';
			if (error.code === '40P01' || msg.toLowerCase().includes('deadlock detected')) {
				throw new Error('This trade was blocked by another ongoing trade. Someone beat you to it!');
			}
			throw new Error(msg);
		}

		if (reqRow?.initiator_id && reqRow.league_id) {
			this._notifyTradeEmail({
				type: 'accepted',
				league_id: reqRow.league_id,
				recipient_id: reqRow.initiator_id,
				initiator_player: reqRow.initiator_player,
				receiver_player: reqRow.receiver_player,
				note: reqRow.note ?? null,
			});
		}

		return true;
	}

	/**
	 * @param {string | number} requestId
	 * @returns {Promise<boolean>}
	 */
	async rejectRequest(requestId) {
		const rows = await this.base.verifyQuery(
			this.supabase
				.from('trade_requests')
				.delete()
				.eq('request_id', requestId)
				.eq('receiver_id', this.userId)
				.select('request_id, initiator_id, league_id, initiator_player, receiver_player, note'),
		);
		if (!rows || rows.length === 0) {
			throw new Error('Trade request no longer exists.');
		}
		const deleted = /** @type {import('../types.js').TradeRequest} */ (rows[0]);
		if (deleted?.initiator_id && deleted.league_id) {
			this._notifyTradeEmail({
				type: 'rejected',
				league_id: deleted.league_id,
				recipient_id: deleted.initiator_id,
				initiator_player: deleted.initiator_player,
				receiver_player: deleted.receiver_player,
				note: deleted.note ?? null,
			});
		}
		return true;
	}

	/**
	 * @param {string | number} requestId
	 * @returns {Promise<boolean>}
	 */
	async deleteRequest(requestId) {
		const rows = await this.base.verifyQuery(
			this.supabase
				.from('trade_requests')
				.delete()
				.eq('request_id', requestId)
				.eq('initiator_id', this.userId)
				.select('request_id'),
		);
		if (!rows || rows.length === 0) {
			throw new Error('Trade request no longer exists.');
		}
		return true;
	}

	/**
	 * Executes an instant pool trade via atomic Postgres RPC during an active trade window.
	 *
	 * @param {string} givePlayer
	 * @param {string} receivePlayer
	 * @returns {Promise<boolean>}
	 */
	async createPoolRequest(givePlayer, receivePlayer) {
		const nowMs = Date.now();
		const windows = await this.getTradeWindows();
		const activeWindow = windows.find(
			(w) => new Date(w.start_date).getTime() <= nowMs && nowMs <= new Date(w.end_date).getTime(),
		);

		if (!activeWindow) {
			throw new Error('There is no active trade window.');
		}
		const windowId = activeWindow.id;

		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not in a league.');
		}

		const { error } = await this.supabase.rpc('execute_pool_trade', {
			p_initiator_id: this.userId,
			p_league_id: leagueId,
			p_window_id: windowId,
			p_give_player: givePlayer,
			p_receive_player: receivePlayer,
		});

		if (error) {
			const msg = error.message || '';
			if (error.code === '40P01' || msg.toLowerCase().includes('deadlock detected')) {
				throw new Error('This trade was blocked by another ongoing trade. Someone beat you to it!');
			}
			throw new Error(msg);
		}

		return true;
	}
}
