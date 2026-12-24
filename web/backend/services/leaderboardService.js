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

	/**
	 * Fetches the live global top-N team rankings and the signed-in user's rank across all teams.
	 *
	 * @param {number} [limit]
	 * @returns {Promise<import('../types.js').GlobalLeaderboardPayload>}
	 */
	async getGlobalLeaderboard(limit = 50) {
		const { data, error } = await this.supabase.rpc('get_global_leaderboard', {
			p_limit: limit,
		});
		if (error) {
			throw new Error(error.message);
		}
		return /** @type {import('../types.js').GlobalLeaderboardPayload} */ (
			data || { total_teams: 0, top_teams: [], my_ranks: [] }
		);
	}

	/**
	 * Fetches archived `#1` global champions from previous seasons.
	 *
	 * @returns {Promise<import('../types.js').HallOfFameEntry[]>}
	 */
	async getHallOfFame() {
		return await globalCache.getOrFetch('hall_of_fame', GLOBAL_STATS_TTL_MS, async () => {
			const rows = await this.base.verifyQuery(
				this.supabase.from('hall_of_fame').select('*').order('season', { ascending: false }),
			);
			return /** @type {import('../types.js').HallOfFameEntry[]} */ (rows || []);
		});
	}

	/**
	 * Computes detailed league race, tournament MVPs, team MVPs, and trade history metrics
	 * for the active league using completed season events and tenure windows.
	 *
	 * @returns {Promise<import('../types.js').LeagueAnalyticsPayload>}
	 */
	async getLeagueAnalytics() {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error("You're not in a league!");
		}

		/** @typedef {{ id: string, name: string, start_weekend: string, tier: number, complete: boolean }} AnalyticsEventRow */
		/** @typedef {{ team_id: string, team_name: string, owner?: { user_id?: string, manager_name?: string } | null, roster?: { player_name: string, points: number | null, joined_at: string, left_at: string | null }[] }} AnalyticsTeamRow */
		/** @typedef {{ event: string, player: string, points: number }} AnalyticsScoreRow */
		/** @typedef {{ trade_id: string, completed_at: string, initiator_id: string, receiver_id: string | null, initiator_player: string, receiver_player: string | null, note?: string | null }} AnalyticsTradeRow */

		const [eventsRaw, teamsRaw, tradesRaw] = await Promise.all([
			this.base.verifyQuery(
				this.supabase
					.from('events')
					.select('id, name, start_weekend, tier, complete')
					.eq('complete', true)
					.order('start_weekend', { ascending: true }),
			),
			this.base.verifyQuery(
				this.supabase
					.from('teams')
					.select(
						`
						team_id,
						team_name,
						owner:managers!teams_team_owner_fkey(user_id, manager_name),
						roster:team_players(player_name, points, joined_at, left_at)
					`,
					)
					.eq('league_id', leagueId),
			),
			this.base.verifyQuery(
				this.supabase
					.from('trades')
					.select(
						'trade_id, completed_at, initiator_id, receiver_id, initiator_player, receiver_player, note',
					)
					.eq('league_id', leagueId)
					.order('completed_at', { ascending: false }),
			),
		]);

		const events = /** @type {AnalyticsEventRow[]} */ (eventsRaw || []);
		const teams = /** @type {AnalyticsTeamRow[]} */ (/** @type {unknown} */ (teamsRaw || []));
		teams.sort((a, b) => String(a.team_id).localeCompare(String(b.team_id)));
		const trades = /** @type {AnalyticsTradeRow[]} */ (tradesRaw || []);

		const eventIds = events.map((e) => e.id);
		const rosterPlayerNames = [
			...new Set(teams.flatMap((t) => (t.roster || []).map((r) => r.player_name))),
		];
		/** @type {AnalyticsScoreRow[]} */
		let scoreRows = [];
		if (eventIds.length > 0 && rosterPlayerNames.length > 0) {
			scoreRows =
				/** @type {AnalyticsScoreRow[]} */ (
					await this.base.verifyQuery(
						this.supabase
							.from('score_history')
							.select('event, player, points')
							.in('event', eventIds)
							.in('player', rosterPlayerNames),
					)
				) || [];
		}

		/** @type {Map<string, Map<string, number>>} */
		const eventPlayerPoints = new Map();
		for (const row of scoreRows) {
			let playerMap = eventPlayerPoints.get(row.event);
			if (!playerMap) {
				playerMap = new Map();
				eventPlayerPoints.set(row.event, playerMap);
			}
			playerMap.set(row.player, Number(row.points || 0));
		}

		/** @type {Map<string, string>} */
		const nameByUserId = new Map();
		for (const team of teams) {
			if (team.owner?.user_id) {
				nameByUserId.set(team.owner.user_id, team.owner.manager_name || 'Unknown');
			}
		}

		/** @type {Map<string, number>} */
		const runningByTeam = new Map(teams.map((t) => [t.team_id, 0]));
		/** @type {Map<string, number[]>} */
		const seriesByTeam = new Map(teams.map((t) => [t.team_id, []]));
		/** @type {import('../types.js').LeagueAnalyticsPayload['event_mvps']} */
		const eventMvps = [];

		for (const ev of events) {
			const evMs = new Date(ev.start_weekend).getTime();
			const scoresMap = eventPlayerPoints.get(ev.id) || new Map();
			/** @type {string[]} */
			let bestUserIds = [];
			/** @type {string[]} */
			let bestNames = [];
			let bestPts = 0;

			for (const team of teams) {
				let teamEventPts = 0;
				for (const r of team.roster || []) {
					const joinedMs = new Date(r.joined_at).getTime();
					const leftMs = r.left_at ? new Date(r.left_at).getTime() : null;
					if (joinedMs < evMs && (leftMs === null || evMs <= leftMs)) {
						teamEventPts += scoresMap.get(r.player_name) || 0;
					}
				}
				const nextTotal = (runningByTeam.get(team.team_id) || 0) + teamEventPts;
				runningByTeam.set(team.team_id, nextTotal);
				seriesByTeam.get(team.team_id)?.push(nextTotal);

				if (teamEventPts > 0 && team.owner?.user_id) {
					const mgrName = team.owner.manager_name || 'Unknown';
					if (teamEventPts > bestPts) {
						bestPts = teamEventPts;
						bestUserIds = [team.owner.user_id];
						bestNames = [mgrName];
					} else if (teamEventPts === bestPts) {
						bestUserIds.push(team.owner.user_id);
						bestNames.push(mgrName);
					}
				}
			}

			eventMvps.push({
				event_id: ev.id,
				event_name: ev.name,
				start_weekend: ev.start_weekend,
				tier: ev.tier,
				mvp_user_id: bestPts > 0 ? bestUserIds[0] : null,
				mvp_manager_name: bestPts > 0 ? bestNames.join(', ') : null,
				mvp_user_ids: bestPts > 0 ? bestUserIds : [],
				mvp_manager_names: bestPts > 0 ? bestNames : [],
				points: bestPts,
			});
		}

		const teamMvps = teams.map((team) => {
			/** @type {Map<string, number>} */
			const pointsByPlayer = new Map();
			let totalPts = 0;
			for (const r of team.roster || []) {
				const pts = Number(r.points || 0);
				totalPts += pts;
				pointsByPlayer.set(r.player_name, (pointsByPlayer.get(r.player_name) || 0) + pts);
			}
			let topPlayer = /** @type {string | null} */ (null);
			let topPts = 0;
			for (const [playerName, pts] of pointsByPlayer) {
				if (pts > topPts) {
					topPts = pts;
					topPlayer = playerName;
				}
			}
			return {
				user_id: team.owner?.user_id || '',
				manager_name: team.owner?.manager_name || 'Unknown',
				team_name: team.team_name,
				mvp_player: topPts > 0 ? topPlayer : null,
				mvp_points: topPts,
				total_points: totalPts,
			};
		});

		const tradeValue = trades.map((t) => ({
			trade_id: t.trade_id,
			completed_at: t.completed_at,
			initiator_id: t.initiator_id,
			initiator_name: nameByUserId.get(t.initiator_id) || 'Unknown',
			initiator_player: t.initiator_player,
			receiver_id: t.receiver_id,
			receiver_name: t.receiver_id ? nameByUserId.get(t.receiver_id) || 'Unknown' : 'Pool',
			receiver_player: t.receiver_player,
			note: t.note ?? null,
		}));

		return {
			league_id: leagueId,
			league_race: {
				events: events.map((e) => ({
					id: e.id,
					name: e.name,
					start_weekend: e.start_weekend,
					tier: e.tier,
				})),
				teams: teams.map((t) => ({
					user_id: t.owner?.user_id || '',
					manager_name: t.owner?.manager_name || 'Unknown',
					team_name: t.team_name,
					series: seriesByTeam.get(t.team_id) || [],
				})),
			},
			event_mvps: eventMvps,
			team_mvps: teamMvps,
			trade_value: tradeValue,
		};
	}
}
