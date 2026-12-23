export class TeamService {
	/**
	 * @param {import('./baseService.js').BaseService} base
	 */
	constructor(base) {
		this.base = base;
		this.supabase = base.supabase;
		this.userId = base.userId;
	}

	/**
	 * Fetches the user's team name, active roster, former players, and point total.
	 *
	 * @returns {Promise<import('../types.js').TeamInfo>}
	 */
	async getFullTeamInfo() {
		const teamId = await this.base.getMyTeam();
		if (!teamId) {
			throw new Error('You do not own a team!');
		}

		/** @typedef {{ player_name: string, points: number | null, players?: { region?: string } | null, joined_at: string, left_at: string | null }} RosterQueryRow */
		/** @type {{ team_name: string, team_players: RosterQueryRow[] }} */
		const data = await this.base.verifyQuery(
			this.supabase
				.from('teams')
				.select(
					`
					team_name,
					team_players(
						player_name,
						points,
						players(region),
						joined_at,
						left_at
					)
				`,
				)
				.eq('team_id', teamId)
				.single(),
		);

		const teamName = data.team_name;
		const rows = data.team_players || [];

		const active = rows.filter((r) => r.left_at === null);
		const inactive = rows.filter((r) => r.left_at !== null);

		/**
		 * @param {RosterQueryRow} r
		 * @returns {import('../types.js').TeamPlayerSummary}
		 */
		const formatPlayer = (r) => ({
			id: r.player_name,
			points: r.points,
			region: r.players?.region || 'Unknown',
			joined_at: r.joined_at,
			left_at: r.left_at,
		});

		return {
			team_name: teamName,
			team_id: teamId,
			players: active.map(formatPlayer),
			inactive_players: inactive.map(formatPlayer),
			total_points: active.reduce((sum, r) => sum + (r.points || 0), 0),
		};
	}

	/**
	 * Creates the user's team in their current league.
	 *
	 * @param {string} teamName
	 * @returns {Promise<string | null>}
	 */
	async createTeam(teamName) {
		const myLeague = await this.base.getMyLeague();
		if (!myLeague) {
			throw new Error('You are not in a league!');
		}
		if (await this.base.getMyTeam()) {
			throw new Error('You already have a team!');
		}

		if (!teamName || teamName.length < 4 || teamName.length > 24) {
			throw new Error('Team name must be inbetween 4 and 24 characters.');
		}
		if (!/^[\w']+$/.test(teamName)) {
			throw new Error('Team name must only include letters, numbers, and underscores.');
		}

		await this.base.verifyQuery(
			this.supabase.from('teams').insert({
				league_id: myLeague,
				team_owner: this.userId,
				team_name: teamName,
			}),
		);

		// Reset request memo so getMyTeam() fetches the newly inserted team ID.
		this.base.invalidateRequestCache();
		return await this.base.getMyTeam();
	}

	/**
	 * Drafts a player onto the user's team and advances the snake draft turn.
	 *
	 * @param {string} playerName
	 * @returns {Promise<boolean>}
	 */
	async pickPlayer(playerName) {
		const myLeague = await this.base.getMyLeague();
		const myTeam = await this.base.getMyTeam();

		if (!myLeague) {
			throw new Error('You are not in a league!');
		}
		if (!myTeam) {
			throw new Error('You do not have a team!');
		}

		const leagueRows = await this.base.verifyQuery(
			this.supabase
				.from('leagues')
				.select('draft_order, pick_turn, pick_direction, locked, draft_complete')
				.eq('league_id', myLeague),
		);

		const league = leagueRows[0];
		if (!league.locked) {
			throw new Error("The draft hasn't begun yet!");
		}
		if (league.draft_complete) {
			throw new Error('The draft is over!');
		}
		if (league.pick_turn !== this.userId) {
			throw new Error("It's not your turn to pick a player!");
		}

		const playerCheck = await this.base.verifyQuery(
			this.supabase.from('players').select('name').eq('name', playerName),
		);

		if (!playerCheck || playerCheck.length === 0) {
			throw new Error('Entered player is not in the player pool!');
		}

		/** @type {{ player_name: string, team_id: string, left_at: string | null }[]} */
		const takenPlayers = await this.base.verifyQuery(
			this.supabase
				.from('team_players')
				.select('player_name, team_id, left_at')
				.eq('league_id', myLeague),
		);

		const teamPlayerCount = takenPlayers.filter(
			(row) => row.team_id === myTeam && row.left_at === null,
		).length;

		if (teamPlayerCount === 5) {
			throw new Error('This team is full!');
		}
		if (takenPlayers.some((row) => row.player_name === playerName)) {
			throw new Error('This player has already been picked!');
		}

		// snake draft logic
		/** @type {string[]} */
		const draftOrder = league.draft_order;
		/** @type {number} */
		let direction = league.pick_direction;
		const current = league.pick_turn;

		const idx = draftOrder.indexOf(current);
		let nextIdx = idx + direction;

		if (nextIdx >= draftOrder.length || nextIdx < 0) {
			direction *= -1;
			nextIdx = idx;

			if (direction === -1 && teamPlayerCount === 4) {
				await this.base.verifyQuery(
					this.supabase.from('leagues').update({ draft_complete: true }).eq('league_id', myLeague),
				);
			}
		}

		const nextPick = draftOrder[nextIdx];

		await this.base.verifyQuery(
			this.supabase
				.from('leagues')
				.update({
					pick_turn: nextPick,
					pick_direction: direction,
				})
				.eq('league_id', myLeague),
		);

		await this.base.verifyQuery(
			this.supabase.from('team_players').insert({
				league_id: myLeague,
				team_id: myTeam,
				player_name: playerName,
			}),
		);

		return true;
	}
}
