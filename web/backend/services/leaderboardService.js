import { globalCache } from './ttlCache.js';

const PLAYERS_TTL_MS = 5 * 60 * 1000; // 5 minutes: pro player roster rarely changes mid-day
const GLOBAL_STATS_TTL_MS = 15 * 60 * 1000; // 15 minutes: DB job only recalculates global stats once every 24h

export class LeaderboardService {
	/**
	 * @param {import('./baseService.js').BaseService} base
	 */
	constructor(base) {
		this.base = base;
		this.supabase = base.supabase;
		this.userId = base.userId;
	}

	/**
	 * Returns league team standings including active players, former players, and total points.
	 *
	 * @returns {Promise<import('../types.js').StandingEntry[]>}
	 */
	async getLeaguemateStandings() {
		const myLeague = await this.base.getMyLeague();
		if (!myLeague) {
			throw new Error("You're not in a league!");
		}

		/** @typedef {{ team_id: string, player_name: string, points: number | null, joined_at: string, left_at: string | null }} TeamRosterRow */
		/** @typedef {{ team_id: string, team_name: string, league?: { league_name?: string } | null, owner?: { manager_name?: string, user_id?: string } | null, roster?: TeamRosterRow[] }} TeamStandingQueryRow */
		const rawData = await this.base.verifyQuery(
			this.supabase
				.from('teams')
				.select(
					`
					team_id,
					team_name,
					league:leagues!teams_league_id_fkey(
						league_name
					),
					owner:managers!teams_team_owner_fkey(
						manager_name,
						user_id
					),
					roster:team_players(
						team_id,
						player_name,
						points,
						joined_at,
						left_at
					)
				`,
				)
				.eq('league_id', myLeague),
		);
		// Many-to-one PostgREST FK joins (`league`, `owner`) return objects at runtime.
		const data = /** @type {TeamStandingQueryRow[]} */ (/** @type {unknown} */ (rawData));

		const leagueName = data && data.length > 0 ? (data[0].league?.league_name ?? null) : null;
		const teamNameMap = Object.fromEntries(data.map((t) => [t.team_id, t.team_name]));
		/** @type {Record<string, { username: string | null, user_id: string | null }>} */
		const ownerMap = Object.fromEntries(
			data.map((t) => [
				t.team_id,
				{
					username: t.owner?.manager_name ?? null,
					user_id: t.owner?.user_id ?? null,
				},
			]),
		);

		/** @type {Record<string, { team_name: string, owner_username: { username: string | null, user_id: string | null } | undefined, user_id: string | null | undefined, players: { player_name: string, points: number | null, active: boolean, joined_at: string, left_at: string | null }[] }>} */
		const standings = {};

		// Initialize every team first so 0-pick teams still appear in standings and trade partner lists.
		for (const team of data) {
			const teamId = team.team_id;
			standings[teamId] = {
				team_name: teamNameMap[teamId],
				owner_username: ownerMap[teamId],
				user_id: ownerMap[teamId]?.user_id,
				players: (team.roster || []).map((row) => ({
					player_name: row.player_name,
					points: row.points,
					active: row.left_at === null,
					joined_at: row.joined_at,
					left_at: row.left_at,
				})),
			};
		}

		return Object.values(standings).map((entry) => ({
			league_name: leagueName,
			team_name: entry.team_name,
			user_name: entry.owner_username?.username ?? null,
			user_id: entry.user_id ?? null,
			players: entry.players
				.filter((p) => p.active)
				.map((p) => ({
					player_name: p.player_name,
					points: p.points,
					joined_at: p.joined_at,
				})),
			former_players: entry.players
				.filter((p) => !p.active)
				.map((p) => ({
					player_name: p.player_name,
					points: p.points,
					joined_at: p.joined_at,
					left_at: p.left_at,
				})),
			total_points: entry.players.reduce((sum, p) => sum + (p.points || 0), 0),
		}));
	}

	/**
	 * @returns {Promise<import('../types.js').PlayerRow[]>}
	 */
	async getPlayers() {
		// Cache in globalCache because every user sees the exact same list of pro players.
		return globalCache.getOrFetch('players', PLAYERS_TTL_MS, async () => {
			const players = await this.base.verifyQuery(this.supabase.from('players').select('*'));
			return players || [];
		});
	}

	/**
	 * Maps currently claimed pro player names in the caller's league to their manager's name.
	 *
	 * @returns {Promise<Record<string, string>>}
	 */
	async getLeaguePlayerOwners() {
		const myLeague = await this.base.getMyLeague();
		if (!myLeague) {
			return {};
		}

		const rawRows = await this.base.verifyQuery(
			this.supabase
				.from('team_players')
				.select(
					`
					player_name,
					team:teams!team_players_team_id_fkey(
						owner:managers!teams_team_owner_fkey(
							manager_name
						)
					)
				`,
				)
				.eq('league_id', myLeague)
				.is('left_at', null),
		);
		const rows =
			/** @type {{ player_name: string, team?: { owner?: { manager_name?: string | null } | null } | null }[]} */ (
				/** @type {unknown} */ (rawRows)
			);

		/** @type {Record<string, string>} */
		const owners = {};
		for (const row of rows || []) {
			const managerName = row.team?.owner?.manager_name;
			if (row.player_name && managerName) {
				owners[row.player_name] = managerName;
			}
		}
		return owners;
	}

	/**
	 * @returns {Promise<Record<string, unknown>[]>}
	 */
	async getGlobalStats() {
		// Cache in globalCache because global_stats is public aggregate data updated once a day.
		return await globalCache.getOrFetch('global_stats', GLOBAL_STATS_TTL_MS, async () => {
			const globalStats = await this.base.verifyQuery(
				this.supabase
					.from('global_stats')
					.select('*')
					.order('run_at', { ascending: false })
					.limit(1),
			);
			return globalStats || [];
		});
	}
}
