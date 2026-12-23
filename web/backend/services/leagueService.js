/**
 * Tracks last message timestamp per user_id so chat rate-limiting is isolated per user.
 * @type {Map<string, number>}
 */
const _lastChatSentByUser = new Map();

export class LeagueService {
	/**
	 * @param {import('./baseService.js').BaseService} base
	 */
	constructor(base) {
		this.base = base;
		this.supabase = base.supabase;
		this.userId = base.userId;
	}

	/**
	 * Fetches full league details, member roster, and active draft state.
	 *
	 * @returns {Promise<import('../types.js').LeagueInfo>}
	 */
	async getFullLeagueInfo() {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not currently in a league.');
		}

		/** @type {{ league_owner: string, forfeit: string | null, league_name: string, locked: boolean, draft_order: string[] | null, pick_turn: string | null, pick_direction: number, draft_complete: boolean, managers: import('../types.js').LeagueMember[] }} */
		const data = await this.base.verifyQuery(
			this.supabase
				.from('leagues')
				.select(
					`
					league_owner,
					forfeit,
					league_name,
					locked,
					draft_order,
					pick_turn,
					pick_direction,
					draft_complete,
					managers:managers!managers_league_id_fkey(
						user_id,
						manager_name
					)
				`,
				)
				.eq('league_id', leagueId)
				.single(),
		);

		const mates = data.managers || [];
		const managerMap = Object.fromEntries(mates.map((m) => [m.user_id, m.manager_name]));

		/** @type {import('../types.js').LeagueInfo} */
		const result = {
			league_id: leagueId,
			league_name: data.league_name,
			forfeit: data.forfeit,
			league_owner: data.league_owner,
			leaguemates: mates,
			locked: data.locked,
		};

		try {
			if (Array.isArray(data.draft_order) && data.pick_turn && managerMap[data.pick_turn]) {
				Object.assign(result, {
					draft_order: data.draft_order.map((uid) => managerMap[uid]),
					next_pick: managerMap[data.pick_turn],
					pick_direction: data.pick_direction,
					draft_complete: data.draft_complete,
				});
			}
		} catch {
			// draft not started or incomplete mapping
		}

		return result;
	}

	/**
	 * Creates a new league and assigns the creator as its owner and first member via atomic RPC.
	 *
	 * @param {string} leagueName
	 * @returns {Promise<string | null>}
	 */
	async createThenJoinLeague(leagueName) {
		if (!leagueName || leagueName.length < 4 || leagueName.length > 24) {
			throw new Error('League name must be inbetween 4 and 24 characters.');
		}
		if (!/^[\w']+$/.test(leagueName)) {
			throw new Error('League name must only include letters, numbers, and underscores.');
		}

		const { data, error } = await this.supabase.rpc('create_league', {
			p_league_name: leagueName,
		});

		if (error) {
			throw new Error(error.message);
		}

		// Reset request memo so getMyLeague() fetches the new league ID instead of returning null.
		this.base.invalidateRequestCache();
		return /** @type {string | null} */ (data ?? null);
	}

	/**
	 * Joins an unlocked league that has fewer than 5 members via atomic RPC.
	 *
	 * @param {string} leagueId
	 * @returns {Promise<boolean>}
	 */
	async joinLeague(leagueId) {
		const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
		if (!uuidRegex.test(String(leagueId || '').trim())) {
			throw new Error('League not found.');
		}

		const { error } = await this.supabase.rpc('join_league', {
			p_league_id: String(leagueId).trim(),
		});

		if (error) {
			throw new Error(error.message);
		}

		this.base.invalidateRequestCache();
		return true;
	}

	/**
	 * Removes the user from their current unlocked league (and deletes empty owned leagues) via atomic RPC.
	 *
	 * @returns {Promise<boolean>}
	 */
	async leaveLeague() {
		const { error } = await this.supabase.rpc('leave_league');

		if (error) {
			throw new Error(error.message);
		}

		this.base.invalidateRequestCache();
		return true;
	}

	/**
	 * Sets the draft pick order using manager usernames (league owner only) via atomic RPC.
	 *
	 * @param {string[]} orderedUsernames
	 * @returns {Promise<boolean>}
	 */
	async assignDraftOrder(orderedUsernames) {
		if (!Array.isArray(orderedUsernames) || orderedUsernames.length === 0) {
			throw new Error('Draft order list must consist of all managers in the league.');
		}

		const { error } = await this.supabase.rpc('assign_draft_order', {
			p_ordered_usernames: orderedUsernames.map((name) => String(name)),
		});

		if (error) {
			throw new Error(error.message);
		}

		return true;
	}

	/**
	 * Locks the league and begins the draft once draft order and >= 2 managers are ready via atomic RPC.
	 *
	 * @returns {Promise<boolean>}
	 */
	async beginDraft() {
		const { error } = await this.supabase.rpc('begin_draft');

		if (error) {
			throw new Error(error.message);
		}

		return true;
	}

	/**
	 * Updates the league forfeit description (league owner only, unlocked league) via RPC.
	 *
	 * @param {string} forfeit
	 * @returns {Promise<boolean>}
	 */
	async setForfeit(forfeit) {
		if (!forfeit || forfeit.length < 4 || forfeit.length > 64) {
			throw new Error('Forfeit must be inbetween 4 and 64 characters.');
		}
		if (!/^[\w' ]+$/.test(forfeit)) {
			throw new Error('Forfeit must only include letters, numbers, spaces, and underscores.');
		}

		const { error } = await this.supabase.rpc('set_forfeit', {
			p_forfeit: forfeit,
		});

		if (error) {
			throw new Error(error.message);
		}

		return true;
	}

	/**
	 * @returns {Promise<Record<string, unknown>[]>}
	 */
	async getLeagueHistory() {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not in a league.');
		}

		const data = await this.base.verifyQuery(
			this.supabase
				.from('league_history')
				.select('*')
				.eq('league_id', leagueId)
				.order('created_at', { ascending: true }),
		);

		return data || [];
	}

	/**
	 * @returns {Promise<Record<string, unknown>[]>}
	 */
	async getLeagueChat() {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			return [];
		}

		const data = await this.base.verifyQuery(
			this.supabase
				.from('league_chat')
				.select('*')
				.eq('league_id', leagueId)
				.order('created_at', { ascending: true }),
		);

		return data || [];
	}

	/**
	 * Validates, rate-limits, and sends a chat message to the user's league.
	 *
	 * @param {string} message
	 * @param {string} username
	 * @returns {Promise<boolean>}
	 */
	async sendChatMessage(message, username) {
		const now = Date.now();
		const uidKey = this.userId || '';
		const lastSent = _lastChatSentByUser.get(uidKey) || 0;
		if (now - lastSent < 1000) {
			throw new Error('Please wait before sending another message.');
		}

		const pattern = /^[A-Za-z0-9 .,!?#*'|]{1,128}$/;
		if (!pattern.test(message)) {
			throw new Error('Message contains illegal characters.');
		}
		_lastChatSentByUser.set(uidKey, now);

		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not currently in a league.');
		}

		await this.base.verifyQuery(
			this.supabase.from('league_chat').insert({
				league_id: leagueId,
				message,
				sender: username,
				created_at: new Date().toISOString(),
			}),
		);

		return true;
	}
}
