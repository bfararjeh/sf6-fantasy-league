import { globalCache } from "./ttlCache.js";

const PLAYERS_TTL_MS = 5 * 60 * 1000; // 5 minutes: pro player roster rarely changes mid-day
const GLOBAL_STATS_TTL_MS = 15 * 60 * 1000; // 15 minutes: DB job only recalculates global stats once every 24h

export class LeaderboardService {
	constructor(base) {
		this.base = base;
		this.supabase = base.supabase;
		this.userId = base.userId;
	}

	async getLeaguemateStandings() {
		const myLeague = await this.base.getMyLeague();
		if (!myLeague) {
			throw new Error("You're not in a league!");
		}

		const data = await this.base.verifyQuery(
			this.supabase
				.from("teams")
				.select(`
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
				`)
				.eq("league_id", myLeague)
		);

		const leagueName = data && data.length > 0 ? data[0].league?.league_name : null;
		const teamNameMap = Object.fromEntries(data.map((t) => [t.team_id, t.team_name]));
		const ownerMap = Object.fromEntries(
			data.map((t) => [
				t.team_id,
				{
					username: t.owner ? t.owner.manager_name : null,
					user_id: t.owner ? t.owner.user_id : null,
				},
			])
		);

		const rosters = data.flatMap((t) => t.roster || []);
		const standings = {};

		for (const row of rosters) {
			const teamId = row.team_id;
			if (!standings[teamId]) {
				standings[teamId] = {
					team_name: teamNameMap[teamId],
					owner_username: ownerMap[teamId],
					user_id: ownerMap[teamId]?.user_id,
					players: [],
				};
			}

			standings[teamId].players.push({
				player_name: row.player_name,
				points: row.points,
				active: row.left_at === null,
				joined_at: row.joined_at,
				left_at: row.left_at,
			});
		}

		return Object.values(standings).map((entry) => ({
			league_name: leagueName,
			team_name: entry.team_name,
			user_name: entry.owner_username?.username,
			user_id: entry.user_id,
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

	async getPlayers() {
		// Cache in globalCache because every user sees the exact same list of pro players.
		return await globalCache.getOrFetch("players", PLAYERS_TTL_MS, async () => {
			const players = await this.base.verifyQuery(
				this.supabase.from("players").select("*")
			);
			return players || [];
		});
	}

	async getGlobalStats() {
		// Cache in globalCache because global_stats is public aggregate data updated once a day.
		return await globalCache.getOrFetch("global_stats", GLOBAL_STATS_TTL_MS, async () => {
			const globalStats = await this.base.verifyQuery(
				this.supabase
					.from("global_stats")
					.select("*")
					.order("run_at", { ascending: false })
					.limit(1)
			);
			return globalStats || [];
		});
	}
}
