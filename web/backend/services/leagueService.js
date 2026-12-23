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
	 * Creates a new league and assigns the creator as its owner and first member.
	 *
	 * @param {string} leagueName
	 * @returns {Promise<string | null>}
	 */
	async createThenJoinLeague(leagueName) {
		if (await this.base.getMyLeague()) {
			throw new Error('User is already in a league.');
		}

		if (!leagueName || leagueName.length < 4 || leagueName.length > 24) {
			throw new Error('League name must be inbetween 4 and 24 characters.');
		}
		if (!/^[\w']+$/.test(leagueName)) {
			throw new Error('League name must only include letters, numbers, and underscores.');
		}

		const inserted = await this.base.verifyQuery(
			this.supabase
				.from('leagues')
				.insert({
					league_name: leagueName,
					league_owner: this.userId,
					locked: false,
				})
				.select(),
		);

		await this.base.verifyQuery(
			this.supabase
				.from('managers')
				.update({ league_id: inserted[0].league_id })
				.eq('user_id', this.userId),
		);

		// Reset request memo so getMyLeague() fetches the new league ID instead of returning null.
		this.base.invalidateRequestCache();
		return await this.base.getMyLeague();
	}

	/**
	 * Joins an unlocked league that has fewer than 5 members.
	 *
	 * @param {string} leagueId
	 * @returns {Promise<boolean>}
	 */
	async joinLeague(leagueId) {
		if (await this.base.getMyLeague()) {
			throw new Error('User is already in a league.');
		}

		/** @type {{ league_id: string, locked: boolean } | null} */
		let check;
		try {
			check = await this.base.verifyQuery(
				this.supabase
					.from('leagues')
					.select('league_id, locked')
					.eq('league_id', leagueId)
					.single(),
			);
		} catch {
			throw new Error('League not found.');
		}

		if (!check || check.locked) {
			throw new Error('League is currently closed for joining.');
		}

		const members = await this.base.verifyQuery(
			this.supabase.from('managers').select('*').eq('league_id', leagueId),
		);

		if (members.length >= 5) {
			throw new Error('League is full.');
		}

		await this.base.verifyQuery(
			this.supabase.from('managers').update({ league_id: leagueId }).eq('user_id', this.userId),
		);

		this.base.invalidateRequestCache();
		return true;
	}

	/**
	 * Removes the user from their current unlocked league (and deletes empty owned leagues).
	 *
	 * @returns {Promise<boolean>}
	 */
	async leaveLeague() {
		const myLeague = await this.base.getMyLeague();
		const myTeam = await this.base.getMyTeam();

		if (!myLeague) {
			throw new Error('User is not in a league.');
		}

		/** @type {{ league_owner: string, locked: boolean } | null} */
		const league = await this.base.verifyQuery(
			this.supabase.from('leagues').select('*').eq('league_id', myLeague).single(),
		);

		if (!league || league.locked) {
			throw new Error('You cannot leave a league once the draft has begun.');
		}

		const members = await this.base.verifyQuery(
			this.supabase.from('managers').select('*').eq('league_id', myLeague),
		);

		if (league.league_owner === this.userId) {
			if (members.length !== 1) {
				throw new Error('You cannot leave a league you own that is not empty!');
			}

			if (myTeam) {
				await this.base.verifyQuery(this.supabase.from('teams').delete().eq('team_id', myTeam));
			}

			await this.base.verifyQuery(this.supabase.from('leagues').delete().eq('league_id', myLeague));

			this.base.invalidateRequestCache();
			return true;
		} else {
			if (myTeam) {
				await this.base.verifyQuery(this.supabase.from('teams').delete().eq('team_id', myTeam));
			}

			await this.base.verifyQuery(
				this.supabase.from('managers').update({ league_id: null }).eq('user_id', this.userId),
			);

			this.base.invalidateRequestCache();
			return true;
		}
	}

	/**
	 * Sets the draft pick order using manager usernames (league owner only).
	 *
	 * @param {string[]} orderedUsernames
	 * @returns {Promise<boolean>}
	 */
	async assignDraftOrder(orderedUsernames) {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not currently in a league.');
		}

		/** @type {{ league_owner: string, locked: boolean } | null} */
		const league = await this.base.verifyQuery(
			this.supabase
				.from('leagues')
				.select('league_owner, locked')
				.eq('league_id', leagueId)
				.single(),
		);

		if (!league || league.league_owner !== this.userId) {
			throw new Error('Only the league owner can set draft order.');
		}
		if (league.locked) {
			throw new Error('Cannot modify draft order once the draft has begun.');
		}

		/** @type {import('../types.js').LeagueMember[]} */
		const managers = await this.base.verifyQuery(
			this.supabase.from('managers').select('user_id, manager_name').eq('league_id', leagueId),
		);

		/** @type {Record<string, string>} */
		const managerMap = Object.fromEntries(managers.map((m) => [m.manager_name, m.user_id]));
		/** @type {Record<string, string>} */
		const managerMapLower = Object.fromEntries(
			Object.keys(managerMap).map((name) => [name.toLowerCase(), name]),
		);

		if (!Array.isArray(orderedUsernames) || orderedUsernames.length !== managers.length) {
			throw new Error('Draft order list must consist of all managers in the league.');
		}

		const seen = new Set();
		for (const username of orderedUsernames) {
			const key = String(username).toLowerCase();
			if (!(key in managerMapLower) || seen.has(key)) {
				throw new Error(`Invalid username in draft list: ${username}`);
			}
			seen.add(key);
		}

		const draftOrder = orderedUsernames.map(
			(name) => managerMap[managerMapLower[String(name).toLowerCase()]],
		);

		await this.base.verifyQuery(
			this.supabase
				.from('leagues')
				.update({
					draft_order: draftOrder,
					pick_turn: draftOrder[0],
				})
				.eq('league_owner', this.userId),
		);

		return true;
	}

	/**
	 * Locks the league and begins the draft once draft order and >= 2 managers are ready.
	 *
	 * @returns {Promise<boolean>}
	 */
	async beginDraft() {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not currently in a league.');
		}

		/** @type {{ league_owner: string, locked: boolean, draft_order: string[] | null } | null} */
		const league = await this.base.verifyQuery(
			this.supabase
				.from('leagues')
				.select('league_owner, locked, draft_order')
				.eq('league_id', leagueId)
				.single(),
		);

		if (!league || league.league_owner !== this.userId) {
			throw new Error('Only the league owner can begin the draft.');
		}
		if (league.locked) {
			throw new Error('The draft has already begun!');
		}
		if (league.draft_order === null || league.draft_order === undefined) {
			throw new Error('Draft order must be set before beginning the draft.');
		}

		const managers = await this.base.verifyQuery(
			this.supabase.from('managers').select('user_id').eq('league_id', leagueId),
		);

		if (managers.length < 2) {
			throw new Error('A league must have at least 2 managers to begin the draft.');
		}
		if (managers.length !== league.draft_order.length) {
			throw new Error('The draft order must be updated before beginning the draft!');
		}

		await this.base.verifyQuery(
			this.supabase
				.from('leagues')
				.update({ locked: true })
				.eq('league_id', leagueId)
				.eq('league_owner', this.userId),
		);

		return true;
	}

	/**
	 * Updates the league forfeit description (league owner only).
	 *
	 * @param {string} forfeit
	 * @returns {Promise<boolean>}
	 */
	async setForfeit(forfeit) {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error('You are not currently in a league.');
		}

		if (!forfeit || forfeit.length < 4 || forfeit.length > 64) {
			throw new Error('Forfeit must be inbetween 4 and 64 characters.');
		}
		if (!/^[\w' ]+$/.test(forfeit)) {
			throw new Error('Forfeit must only include letters, numbers, spaces, and underscores.');
		}

		/** @type {{ league_owner: string, locked: boolean } | null} */
		const league = await this.base.verifyQuery(
			this.supabase
				.from('leagues')
				.select('league_owner, locked')
				.eq('league_id', leagueId)
				.single(),
		);

		if (!league || league.league_owner !== this.userId) {
			throw new Error('Only the league owner can set the forfeit');
		}

		await this.base.verifyQuery(
			this.supabase.from('leagues').update({ forfeit }).eq('league_id', leagueId),
		);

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
