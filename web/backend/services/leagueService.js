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

		/** @typedef {{ manager?: import('../types.js').LeagueMember | null }} LeagueMemberJoinRow */
		/** @type {{ league_owner: string, forfeit: string | null, league_name: string, locked: boolean, draft_order: string[] | null, pick_turn: string | null, pick_direction: number, draft_complete: boolean, league_members: LeagueMemberJoinRow[] }} */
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
					league_members(
						manager:managers!league_members_user_id_fkey(
							user_id,
							manager_name
						)
					)
				`,
				)
				.eq('league_id', leagueId)
				.single(),
		);

		const mates = (data.league_members || [])
			.map((row) => row.manager)
			.filter(
				/** @param {import('../types.js').LeagueMember | null | undefined} m @returns {m is import('../types.js').LeagueMember} */
				(m) => Boolean(m?.user_id),
			);
		const managerMap = Object.fromEntries(mates.map((m) => [m.user_id, m.manager_name]));

		/** @type {import('../types.js').LeagueInfo} */
		const result = {
			league_id: leagueId,
			league_name: data.league_name,
			forfeit: data.forfeit,
			league_owner: data.league_owner,
			leaguemates: mates,
			locked: data.locked,
			draft_complete: Boolean(data.draft_complete),
		};

		try {
			if (Array.isArray(data.draft_order)) {
				Object.assign(result, {
					draft_order: data.draft_order.map((uid) => managerMap[uid] ?? ''),
					draft_order_user_ids: data.draft_order,
					pick_direction: data.pick_direction,
					draft_complete: Boolean(data.draft_complete),
				});
			}
			if (data.pick_turn && managerMap[data.pick_turn]) {
				Object.assign(result, {
					next_pick: managerMap[data.pick_turn],
					next_pick_user_id: data.pick_turn,
				});
			}
		} catch {
			// draft not started or incomplete mapping
		}

		return result;
	}

	/**
	 * Fetches every leaguemate's live drafted picks in chronological order for the draft board.
	 *
	 * @param {string} leagueId
	 * @returns {Promise<import('../types.js').DraftBoardEntry[]>}
	 */
	async getDraftBoard(leagueId) {
		/** @typedef {{ player_name: string, joined_at: string, left_at: string | null }} DraftRosterRow */
		/** @typedef {{ team_name: string, owner?: { user_id?: string, manager_name?: string } | null, roster?: DraftRosterRow[] }} DraftTeamRow */
		const raw = await this.base.verifyQuery(
			this.supabase
				.from('teams')
				.select(
					`
					team_name,
					owner:managers!teams_team_owner_fkey(
						user_id,
						manager_name
					),
					roster:team_players(
						player_name,
						joined_at,
						left_at
					)
				`,
				)
				.eq('league_id', leagueId),
		);
		const teams = /** @type {DraftTeamRow[]} */ (/** @type {unknown} */ (raw || []));
		return teams
			.filter((t) => Boolean(t.owner?.user_id))
			.map((t) => ({
				user_id: t.owner?.user_id || '',
				manager_name: t.owner?.manager_name || 'Unknown',
				team_name: t.team_name || null,
				picks: (t.roster || [])
					.filter((r) => r.left_at === null)
					.sort((a, b) => new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime())
					.map((r) => ({ player_name: r.player_name, joined_at: r.joined_at })),
			}));
	}

	/**
	 * Creates a new league and assigns the creator as its owner and first member via atomic RPC.
	 *
	 * @param {string} leagueName
	 * @returns {Promise<string | null>}
	 */
	async createThenJoinLeague(leagueName) {
		const state = await this.base.getSystemState().catch(() => null);
		if (state?.phase === 'post_season') {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('You cannot create a league during the post-season.');
			err.status = 403;
			throw err;
		}

		const trimmed = typeof leagueName === 'string' ? leagueName.trim() : '';
		if (!trimmed || trimmed.length < 4 || trimmed.length > 24) {
			throw new Error('League name must be between 4 and 24 characters.');
		}
		if (!/^[\w' -]+$/.test(trimmed)) {
			throw new Error(
				'League name must only include letters, numbers, spaces, hyphens, underscores, and apostrophes.',
			);
		}

		const { data, error } = await this.supabase.rpc('create_league', {
			p_league_name: trimmed,
		});

		if (error) {
			throw this.base.toRpcError(error);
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
		const state = await this.base.getSystemState().catch(() => null);
		if (state?.phase === 'post_season') {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('You cannot join a league during the post-season.');
			err.status = 403;
			throw err;
		}

		const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
		const trimmedId = typeof leagueId === 'string' ? leagueId.trim() : '';
		if (!uuidRegex.test(trimmedId)) {
			throw new Error('League not found.');
		}

		const { error } = await this.supabase.rpc('join_league', {
			p_league_id: trimmedId,
		});

		if (error) {
			throw this.base.toRpcError(error);
		}

		this.base.invalidateRequestCache();
		return true;
	}

	/**
	 * Removes the user from their active unlocked league (and deletes empty owned leagues) via atomic RPC.
	 *
	 * @returns {Promise<boolean>}
	 */
	async leaveLeague() {
		const leagueId = await this.base.requireMyLeague();

		const { error } = await this.supabase.rpc('leave_league', {
			p_league_id: leagueId,
		});

		if (error) {
			throw this.base.toRpcError(error);
		}

		this.base.invalidateRequestCache();
		return true;
	}

	/**
	 * Removes a non-owner member from an unlocked league lobby (league owner only).
	 *
	 * @param {string} targetUserId
	 * @returns {Promise<boolean>}
	 */
	async kickMember(targetUserId) {
		const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
		const trimmedTarget = typeof targetUserId === 'string' ? targetUserId.trim() : '';
		if (!uuidRegex.test(trimmedTarget)) {
			throw new Error('Invalid target user ID.');
		}

		const leagueId = await this.base.requireMyLeague();

		const { error } = await this.supabase.rpc('kick_member', {
			p_league_id: leagueId,
			p_target_user_id: trimmedTarget,
		});

		if (error) {
			throw this.base.toRpcError(error);
		}

		return true;
	}

	/**
	 * Sets the draft pick order using manager usernames (league owner only) via atomic RPC.
	 *
	 * @param {string[]} orderedUsernames
	 * @returns {Promise<boolean>}
	 */
	async assignDraftOrder(orderedUsernames) {
		if (
			!Array.isArray(orderedUsernames) ||
			orderedUsernames.length === 0 ||
			!orderedUsernames.every((name) => typeof name === 'string' && name.trim().length > 0)
		) {
			throw new Error('Draft order list must consist of all managers in the league.');
		}

		const leagueId = await this.base.requireMyLeague();

		const { error } = await this.supabase.rpc('assign_draft_order', {
			p_league_id: leagueId,
			p_ordered_usernames: orderedUsernames.map((name) => name.trim()),
		});

		if (error) {
			throw this.base.toRpcError(error);
		}

		return true;
	}

	/**
	 * Locks the league and begins the draft once draft order and >= 2 managers are ready via atomic RPC.
	 *
	 * @returns {Promise<boolean>}
	 */
	async beginDraft() {
		const leagueId = await this.base.requireMyLeague();

		const { error } = await this.supabase.rpc('begin_draft', {
			p_league_id: leagueId,
		});

		if (error) {
			throw this.base.toRpcError(error);
		}

		return true;
	}

	/**
	 * Resets an unfinished draft (owner only, while locked and draft_complete is false) via atomic RPC.
	 *
	 * @returns {Promise<boolean>}
	 */
	async resetDraft() {
		const leagueId = await this.base.requireMyLeague();

		const { error } = await this.supabase.rpc('reset_draft', {
			p_league_id: leagueId,
		});

		if (error) {
			throw this.base.toRpcError(error);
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
		const trimmed = typeof forfeit === 'string' ? forfeit.trim() : '';
		if (!trimmed || trimmed.length < 4 || trimmed.length > 64) {
			throw new Error('Forfeit must be between 4 and 64 characters.');
		}
		if (!/^[\w' !.,$?:()-]+$/.test(trimmed)) {
			throw new Error('Forfeit contains unsupported characters.');
		}

		const leagueId = await this.base.requireMyLeague();

		const { error } = await this.supabase.rpc('set_forfeit', {
			p_league_id: leagueId,
			p_forfeit: trimmed,
		});

		if (error) {
			throw this.base.toRpcError(error);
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
				.order('created_at', { ascending: false })
				.limit(200),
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
				.order('created_at', { ascending: false })
				.limit(200),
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
		if (_lastChatSentByUser.size > 500) {
			for (const [uid, ts] of _lastChatSentByUser) {
				if (now - ts > 60_000) _lastChatSentByUser.delete(uid);
			}
		}
		const uidKey = this.userId || '';
		const lastSent = _lastChatSentByUser.get(uidKey) || 0;
		if (now - lastSent < 1000) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('Please wait before sending another message.');
			err.status = 429;
			throw err;
		}

		const trimmed = typeof message === 'string' ? message.trim() : '';
		if (trimmed.length < 1 || trimmed.length > 128) {
			throw new Error('Message must be between 1 and 128 characters.');
		}
		for (let i = 0; i < trimmed.length; i++) {
			const code = trimmed.charCodeAt(i);
			if (code < 0x20 || code === 0x7f || trimmed[i] === '<' || trimmed[i] === '>') {
				throw new Error('Message contains illegal characters.');
			}
		}
		_lastChatSentByUser.set(uidKey, now);

		const leagueId = await this.base.requireMyLeague();

		await this.base.verifyQuery(
			this.supabase.from('league_chat').insert({
				league_id: leagueId,
				message: trimmed,
				sender: username,
				created_at: new Date().toISOString(),
			}),
		);

		return true;
	}

	/**
	 * Returns all leagues the caller belongs to along with their team name, active roster,
	 * total points, and competition rank within each league.
	 *
	 * @returns {Promise<import('../types.js').LeagueOverviewEntry[]>}
	 */
	async getMyLeaguesOverview() {
		const leagues = await this.base.getMyLeagues();
		if (leagues.length === 0) {
			return [];
		}

		const leagueIds = leagues.map((l) => l.league_id);

		/** @typedef {{ player_name: string, points: number | null, joined_at: string, left_at: string | null }} OverviewRosterRow */
		/** @typedef {{ team_id: string, league_id: string, team_owner: string, team_name: string, roster?: OverviewRosterRow[] }} OverviewTeamRow */
		const [teamsRaw, membersRaw] = await Promise.all([
			this.base.verifyQuery(
				this.supabase
					.from('teams')
					.select(
						`
						team_id,
						league_id,
						team_owner,
						team_name,
						roster:team_players(
							player_name,
							points,
							joined_at,
							left_at
						)
					`,
					)
					.in('league_id', leagueIds),
			),
			this.base.verifyQuery(
				this.supabase.from('league_members').select('league_id').in('league_id', leagueIds),
			),
		]);

		const teams = /** @type {OverviewTeamRow[]} */ (/** @type {unknown} */ (teamsRaw || []));
		const members = /** @type {{ league_id: string }[]} */ (membersRaw || []);

		/** @type {Map<string, number>} */
		const memberCounts = new Map();
		for (const m of members) {
			memberCounts.set(m.league_id, (memberCounts.get(m.league_id) || 0) + 1);
		}

		/** @type {Map<string, OverviewTeamRow[]>} */
		const teamsByLeague = new Map();
		for (const t of teams) {
			const list = teamsByLeague.get(t.league_id) || [];
			list.push(t);
			teamsByLeague.set(t.league_id, list);
		}

		return leagues.map((league) => {
			const leagueTeams = teamsByLeague.get(league.league_id) || [];
			const scoredTeams = leagueTeams
				.map((t) => ({
					team: t,
					totalPoints: (t.roster || []).reduce((sum, r) => sum + (r.points || 0), 0),
				}))
				.sort((a, b) => b.totalPoints - a.totalPoints);

			/** @type {number | null} */
			let lastPoints = null;
			let lastRank = 0;
			/** @type {typeof scoredTeams[number] | null} */
			let myEntry = null;
			/** @type {number | null} */
			let myRank = null;

			for (let idx = 0; idx < scoredTeams.length; idx += 1) {
				const entry = scoredTeams[idx];
				const rank = entry.totalPoints === lastPoints ? lastRank : idx + 1;
				lastRank = rank;
				lastPoints = entry.totalPoints;
				if (entry.team.team_owner === this.userId) {
					myEntry = entry;
					myRank = rank;
				}
			}

			const activePlayers = myEntry
				? (myEntry.team.roster || [])
						.filter((p) => p.left_at === null)
						.sort((a, b) => new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime())
						.map((p) => ({
							player_name: p.player_name,
							points: p.points,
							joined_at: p.joined_at,
						}))
				: [];

			const memberCount = memberCounts.get(league.league_id) ?? Math.max(1, scoredTeams.length);

			return {
				league_id: league.league_id,
				league_name: league.league_name,
				league_owner: league.league_owner,
				locked: league.locked,
				draft_complete: league.draft_complete,
				joined_at: league.joined_at,
				member_count: memberCount,
				team_count: scoredTeams.length,
				team_id: myEntry ? myEntry.team.team_id : null,
				team_name: myEntry ? myEntry.team.team_name : null,
				players: activePlayers,
				total_points: myEntry ? myEntry.totalPoints : 0,
				rank: league.draft_complete ? myRank : null,
				pick_turn: league.pick_turn ?? null,
			};
		});
	}
}
