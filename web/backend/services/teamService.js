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

		const active = rows
			.filter((r) => r.left_at === null)
			.sort((a, b) => new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime());
		const inactive = rows
			.filter((r) => r.left_at !== null)
			.sort((a, b) => new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime());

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
			total_points: rows.reduce((sum, r) => sum + (r.points || 0), 0),
		};
	}

	/**
	 * Creates the user's team in their active league via atomic RPC.
	 *
	 * @param {string} teamName
	 * @returns {Promise<string | null>}
	 */
	async createTeam(teamName) {
		const trimmed = validateTeamName(teamName);
		const leagueId = await this.base.requireMyLeague();

		const { data, error } = await this.supabase.rpc('create_team', {
			p_league_id: leagueId,
			p_team_name: trimmed,
		});

		if (error) {
			throw this.base.toRpcError(error);
		}

		// Reset request memo so getMyTeam() fetches the newly inserted team ID.
		this.base.invalidateRequestCache();
		return /** @type {string | null} */ (data ?? null);
	}

	/**
	 * Renames the user's team anytime before the league draft completes.
	 *
	 * @param {string} teamName
	 * @returns {Promise<boolean>}
	 */
	async renameTeam(teamName) {
		const trimmed = validateTeamName(teamName);
		const leagueId = await this.base.requireMyLeague();

		const { error } = await this.supabase.rpc('rename_team', {
			p_league_id: leagueId,
			p_team_name: trimmed,
		});

		if (error) {
			throw this.base.toRpcError(error);
		}

		return true;
	}

	/**
	 * Drafts a player onto the user's team and advances the snake draft turn via atomic RPC.
	 *
	 * @param {string} playerName
	 * @returns {Promise<boolean>}
	 */
	async pickPlayer(playerName) {
		const cleanName = typeof playerName === 'string' ? playerName.trim() : '';
		if (!cleanName) {
			throw new Error('Player name must be provided.');
		}
		const leagueId = await this.base.requireMyLeague();

		const { error } = await this.supabase.rpc('pick_player', {
			p_league_id: leagueId,
			p_player_name: cleanName,
		});

		if (error) {
			throw this.base.toRpcError(error);
		}

		return true;
	}
}

/**
 * Validates and trims a team name against league rules.
 *
 * @param {string} teamName
 * @returns {string}
 */
function validateTeamName(teamName) {
	const trimmed = typeof teamName === 'string' ? teamName.trim() : '';
	if (!trimmed || trimmed.length < 4 || trimmed.length > 24) {
		throw new Error('Team name must be between 4 and 24 characters.');
	}
	if (!/^[\w' -]+$/.test(trimmed)) {
		throw new Error(
			'Team name must only include letters, numbers, spaces, hyphens, underscores, and apostrophes.',
		);
	}
	return trimmed;
}
