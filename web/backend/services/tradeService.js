import { globalCache } from './ttlCache.js';

const TRADE_WINDOWS_TTL_MS = 15 * 60 * 1000; // 15 minutes: trade window dates are fixed ahead of time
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

		if (!userId) {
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
		const cleanInitiatorId = typeof initiatorId === 'string' ? initiatorId.trim() : '';
		const cleanReceiverId = typeof receiverId === 'string' ? receiverId.trim() : '';
		if (!uuidRegex.test(cleanInitiatorId) || !uuidRegex.test(cleanReceiverId)) {
			throw new Error('Invalid user ID.');
		}
		if (cleanInitiatorId.toLowerCase() === cleanReceiverId.toLowerCase()) {
			throw new Error('You cannot trade with yourself.');
		}

		const cleanInitPlayer = typeof initiatorPlayer === 'string' ? initiatorPlayer.trim() : '';
		const cleanRecvPlayer = typeof receiverPlayer === 'string' ? receiverPlayer.trim() : '';
		if (!cleanInitPlayer || !cleanRecvPlayer) {
			throw new Error('Both trade players must be specified.');
		}

		if (note !== null && note !== undefined && typeof note !== 'string') {
			throw new Error('Trade note must be a string.');
		}
		const trimmedNote = note ? note.trim() : '';
		if (trimmedNote.length > MAX_TRADE_NOTE_LENGTH) {
			throw new Error(`Trade note must be ${MAX_TRADE_NOTE_LENGTH} characters or less.`);
		}
		if (trimmedNote.includes('<') || trimmedNote.includes('>')) {
			throw new Error('Trade note contains unsupported characters.');
		}

		const leagueId = await this.base.requireMyLeague();

		const cleanNote = trimmedNote || null;
		const { error } = await this.supabase.rpc('create_player_request', {
			p_league_id: leagueId,
			p_receiver_id: cleanReceiverId,
			p_initiator_player: cleanInitPlayer,
			p_receiver_player: cleanRecvPlayer,
			p_note: cleanNote,
		});

		if (error) {
			throw this.base.toRpcError(error);
		}

		return true;
	}

	/**
	 * Accepts a pending incoming trade request via atomic Postgres RPC.
	 *
	 * @param {string | number} requestId
	 * @returns {Promise<boolean>}
	 */
	async acceptRequest(requestId) {
		const { error } = await this.supabase.rpc('accept_trade_request', {
			p_request_id: requestId,
			p_receiver_id: this.userId,
		});

		if (error) {
			const msg = error.message || '';
			if (error.code === '40P01' || msg.toLowerCase().includes('deadlock detected')) {
				throw new Error('This trade was blocked by another ongoing trade. Someone beat you to it!');
			}
			throw this.base.toRpcError(error);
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
				.select('request_id'),
		);
		if (!rows || rows.length === 0) {
			throw new Error('Trade request no longer exists.');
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
		const cleanGive = typeof givePlayer === 'string' ? givePlayer.trim() : '';
		const cleanReceive = typeof receivePlayer === 'string' ? receivePlayer.trim() : '';
		if (!cleanGive || !cleanReceive) {
			throw new Error('Both trade players must be specified.');
		}
		if (cleanGive === cleanReceive) {
			throw new Error('Cannot trade a player for themselves.');
		}

		const nowMs = Date.now();
		const windows = await this.getTradeWindows();
		const activeWindow = windows.find(
			(w) => new Date(w.start_date).getTime() <= nowMs && nowMs <= new Date(w.end_date).getTime(),
		);

		if (!activeWindow) {
			throw new Error('There is no active trade window.');
		}
		const windowId = activeWindow.id;

		const leagueId = await this.base.requireMyLeague();

		const { error } = await this.supabase.rpc('execute_pool_trade', {
			p_initiator_id: this.userId,
			p_league_id: leagueId,
			p_window_id: windowId,
			p_give_player: cleanGive,
			p_receive_player: cleanReceive,
		});

		if (error) {
			const msg = error.message || '';
			if (error.code === '40P01' || msg.toLowerCase().includes('deadlock detected')) {
				throw new Error('This trade was blocked by another ongoing trade. Someone beat you to it!');
			}
			throw this.base.toRpcError(error);
		}

		return true;
	}
}
