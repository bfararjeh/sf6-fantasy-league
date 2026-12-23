import { globalCache } from './ttlCache.js';

const TRADE_WINDOWS_TTL_MS = 15 * 60 * 1000; // 15 minutes: trade window dates are fixed ahead of time
const PLAYERS_TTL_MS = 5 * 60 * 1000; // 5 minutes: shared with LeaderboardService.getPlayers()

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
	 * @param {string | null} userId
	 * @returns {Promise<import('../types.js').TradeRequest[]>}
	 */
	async getOpenRequests(userId) {
		const data = await this.base.verifyQuery(
			this.supabase
				.from('trade_requests')
				.select('*')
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
	 * Creates a pending user-to-user trade request within an active trade window.
	 *
	 * @param {string | null} initiatorId
	 * @param {string} receiverId
	 * @param {string} initiatorPlayer
	 * @param {string} receiverPlayer
	 * @returns {Promise<boolean>}
	 */
	async createPlayerRequest(initiatorId, receiverId, initiatorPlayer, receiverPlayer) {
		const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
		if (!uuidRegex.test(String(initiatorId)) || !uuidRegex.test(String(receiverId))) {
			throw new Error('Invalid user ID.');
		}

		const now = new Date().toISOString();

		const windows = await this.base.verifyQuery(
			this.supabase
				.from('trade_windows')
				.select('*')
				.lte('start_date', now)
				.gte('end_date', now)
				.limit(1),
		);

		if (!windows || windows.length === 0) {
			throw new Error('You are not in an active trade window!');
		}
		const windowId = windows[0].id;

		const initiatorLeague = await this.base.getMyLeague();
		if (!initiatorLeague) {
			throw new Error('You are not in a league!');
		}

		/** @type {{ league_id: string | null } | null} */
		const receiverData = await this.base.verifyQuery(
			this.supabase.from('managers').select('league_id').eq('user_id', receiverId).single(),
		);

		if (!receiverData) {
			throw new Error('Receiver not found.');
		}
		if (receiverData.league_id !== initiatorLeague) {
			throw new Error('You are not in the same league as the receiver!');
		}

		const initiatorTeam = await this.base.getMyTeam();
		if (!initiatorTeam) {
			throw new Error('You do not have a team!');
		}

		const initRoster = await this.base.verifyQuery(
			this.supabase
				.from('team_players')
				.select('roster_id')
				.eq('team_id', initiatorTeam)
				.eq('player_name', initiatorPlayer)
				.is('left_at', null),
		);

		if (!initRoster || initRoster.length === 0) {
			throw new Error(`You do not own ${initiatorPlayer}!`);
		}

		/** @type {{ team_id: string } | null} */
		const receiverTeam = await this.base.verifyQuery(
			this.supabase
				.from('teams')
				.select('team_id')
				.eq('league_id', initiatorLeague)
				.eq('team_owner', receiverId)
				.single(),
		);

		if (!receiverTeam) {
			throw new Error('Receiver does not have a team!');
		}

		const recRoster = await this.base.verifyQuery(
			this.supabase
				.from('team_players')
				.select('roster_id')
				.eq('team_id', receiverTeam.team_id)
				.eq('player_name', receiverPlayer)
				.is('left_at', null),
		);

		if (!recRoster || recRoster.length === 0) {
			throw new Error(`Receiver does not own ${receiverPlayer}!`);
		}

		for (const [uid, label] of [
			[initiatorId, 'You have'],
			[receiverId, 'Receiver has'],
		]) {
			const count = await this.base.verifyQuery(
				this.supabase
					.from('trades')
					.select('trade_id')
					.eq('league_id', initiatorLeague)
					.eq('trade_window_id', windowId)
					.or(`initiator_id.eq.${uid},receiver_id.eq.${uid}`),
			);
			if (count && count.length >= 2) {
				throw new Error(`${label} reached the trade limit for this window.`);
			}
		}

		await this.base.verifyQuery(
			this.supabase.from('trade_requests').insert({
				initiator_id: initiatorId,
				receiver_id: receiverId,
				league_id: initiatorLeague,
				initiator_player: initiatorPlayer,
				receiver_player: receiverPlayer,
				trade_window_id: windowId,
			}),
		);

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
			throw new Error(msg);
		}
		return true;
	}

	/**
	 * @param {string | number} requestId
	 * @returns {Promise<boolean>}
	 */
	async rejectRequest(requestId) {
		await this.base.verifyQuery(
			this.supabase
				.from('trade_requests')
				.delete()
				.eq('request_id', requestId)
				.eq('receiver_id', this.userId),
		);
		return true;
	}

	/**
	 * @param {string | number} requestId
	 * @returns {Promise<boolean>}
	 */
	async deleteRequest(requestId) {
		await this.base.verifyQuery(
			this.supabase
				.from('trade_requests')
				.delete()
				.eq('request_id', requestId)
				.eq('initiator_id', this.userId),
		);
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
		const now = new Date().toISOString();

		const windows = await this.base.verifyQuery(
			this.supabase
				.from('trade_windows')
				.select('*')
				.lte('start_date', now)
				.gte('end_date', now)
				.limit(1),
		);

		if (!windows || windows.length === 0) {
			throw new Error('There is no active trade window.');
		}
		const windowId = windows[0].id;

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
