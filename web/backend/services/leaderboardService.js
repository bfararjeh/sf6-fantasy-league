import { EventService } from './eventService.js';
import { globalCache } from './ttlCache.js';

const PLAYERS_TTL_MS = 5 * 60 * 1000; // 5 minutes: pro player roster rarely changes mid-day
const GLOBAL_STATS_TTL_MS = 15 * 60 * 1000; // 15 minutes: DB job only recalculates global stats once every 24h

/** @typedef {{ team_id: string, player_name: string, points: number | null, joined_at: string, left_at: string | null }} TeamRosterRow */
/** @typedef {{ team_id: string, team_name: string, league?: { league_name?: string } | null, owner?: { manager_name?: string, user_id?: string } | null, roster?: TeamRosterRow[] }} TeamStandingQueryRow */

/**
 * Formats joined team + roster rows into chronological StandingEntry items.
 *
 * @param {TeamStandingQueryRow[]} data
 * @returns {import('../types.js').StandingEntry[]}
 */
function formatStandingsFromTeams(data) {
	const leagueName = data.length > 0 ? (data[0].league?.league_name ?? null) : null;
	return data.map((team) => {
		const mapped = (team.roster || []).map((row) => ({
			player_name: row.player_name,
			points: row.points,
			active: row.left_at === null,
			joined_at: row.joined_at,
			left_at: row.left_at,
		}));
		return {
			league_name: leagueName,
			team_name: team.team_name,
			user_name: team.owner?.manager_name ?? null,
			user_id: team.owner?.user_id ?? null,
			players: mapped
				.filter((p) => p.active)
				.sort((a, b) => new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime())
				.map((p) => ({
					player_name: p.player_name,
					points: p.points,
					joined_at: p.joined_at,
				})),
			former_players: mapped
				.filter((p) => !p.active)
				.sort((a, b) => new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime())
				.map((p) => ({
					player_name: p.player_name,
					points: p.points,
					joined_at: p.joined_at,
					left_at: p.left_at,
				})),
			total_points: mapped.reduce((sum, p) => sum + (p.points || 0), 0),
		};
	});
}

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
		const data = /** @type {TeamStandingQueryRow[]} */ (/** @type {unknown} */ (rawData || []));
		return formatStandingsFromTeams(data);
	}

	/**
	 * Returns pro players with their points for the requested season (defaults to current season).
	 *
	 * @param {number | null} [season]
	 * @returns {Promise<import('../types.js').PlayerRow[]>}
	 */
	async getPlayers(season = null) {
		const state = await this.base.getSystemState().catch(() => null);
		const parsedCurrent = Number(state?.season);
		const currentSeason = Number.isInteger(parsedCurrent) && parsedCurrent > 0 ? parsedCurrent : 14;
		const parsedReq = Number(season);
		const targetSeason = Number.isInteger(parsedReq) && parsedReq > 0 ? parsedReq : currentSeason;

		if (targetSeason === currentSeason) {
			// Cache in globalCache because every user sees the exact same live season roster.
			return globalCache.getOrFetch('players', PLAYERS_TTL_MS, async () => {
				const players = await this.base.verifyQuery(this.supabase.from('players').select('*'));
				return players || [];
			});
		}

		return globalCache.getOrFetch(`players:s${targetSeason}`, PLAYERS_TTL_MS, async () => {
			const [basePlayersRaw, seasonEventsRaw] = await Promise.all([
				this.base.verifyQuery(this.supabase.from('players').select('name, region')),
				this.base.verifyQuery(this.supabase.from('events').select('id').eq('season', targetSeason)),
			]);
			const basePlayers = /** @type {{ name: string, region: string }[]} */ (basePlayersRaw || []);
			const seasonEvents = /** @type {{ id: string | number }[]} */ (seasonEventsRaw || []);
			const eventIds = seasonEvents.map((e) => e.id);

			/** @type {Map<string, number>} */
			const totals = new Map();
			// Chunk event IDs so each PostgREST query stays well under the 1,000-row cap.
			for (let i = 0; i < eventIds.length; i += 10) {
				const chunk = eventIds.slice(i, i + 10);
				const scoreRows =
					/** @type {{ player: string, points: number }[]} */ (
						await this.base.verifyQuery(
							this.supabase.from('score_history').select('player, points').in('event', chunk),
						)
					) || [];
				for (const row of scoreRows) {
					totals.set(row.player, (totals.get(row.player) || 0) + Number(row.points || 0));
				}
			}

			/** @type {import('../types.js').PlayerRow[]} */
			const result = basePlayers.map((p) => ({
				name: p.name,
				region: p.region,
				cum_points: totals.get(p.name) || 0,
				qualified: false,
			}));

			const seen = new Set(basePlayers.map((p) => p.name));
			for (const [playerName, pts] of totals.entries()) {
				if (!seen.has(playerName)) {
					result.push({
						name: playerName,
						region: 'Unknown',
						cum_points: pts,
						qualified: false,
					});
				}
			}

			return result;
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
		const data = await this.base.verifyQuery(
			this.supabase.rpc('get_global_leaderboard', {
				p_limit: limit,
			}),
		);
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
	 * Returns both formatted league standings and detailed league analytics in one pass.
	 *
	 * @returns {Promise<{ standings: import('../types.js').StandingEntry[], analytics: import('../types.js').LeagueAnalyticsPayload }>}
	 */
	async getLeagueLeaderboardBundle() {
		const leagueId = await this.base.getMyLeague();
		if (!leagueId) {
			throw new Error("You're not in a league!");
		}

		/** @typedef {{ id: string | number, name: string, start_weekend: string, tier: number, complete: boolean }} AnalyticsEventRow */
		/** @typedef {{ trade_id: string, completed_at: string, initiator_id: string, receiver_id: string | null, initiator_player: string, receiver_player: string | null, note?: string | null }} AnalyticsTradeRow */

		const [allEvents, teamsRaw, tradesRaw] = await Promise.all([
			new EventService(this.base).getEvents(),
			this.base.verifyQuery(
				this.supabase
					.from('teams')
					.select(
						`
						team_id,
						team_name,
						league:leagues!teams_league_id_fkey(league_name),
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

		const events = /** @type {AnalyticsEventRow[]} */ (allEvents || []).filter((e) => e.complete);
		const teamsRawList = /** @type {TeamStandingQueryRow[]} */ (
			/** @type {unknown} */ (teamsRaw || [])
		);
		const standings = formatStandingsFromTeams(teamsRawList);
		const trades = /** @type {AnalyticsTradeRow[]} */ (tradesRaw || []);
		const analytics = await this._buildLeagueAnalytics(leagueId, events, teamsRawList, trades);

		return { standings, analytics };
	}

	/**
	 * Computes detailed league race, tournament MVPs, team MVPs, and trade history metrics
	 * for the active league using completed season events and tenure windows.
	 *
	 * @returns {Promise<import('../types.js').LeagueAnalyticsPayload>}
	 */
	async getLeagueAnalytics() {
		const { analytics } = await this.getLeagueLeaderboardBundle();
		return analytics;
	}

	/**
	 * @param {string} leagueId
	 * @param {{ id: string | number, name: string, start_weekend: string, tier: number, complete: boolean }[]} events
	 * @param {TeamStandingQueryRow[]} rawTeams
	 * @param {{ trade_id: string, completed_at: string, initiator_id: string, receiver_id: string | null, initiator_player: string, receiver_player: string | null, note?: string | null }[]} trades
	 * @returns {Promise<import('../types.js').LeagueAnalyticsPayload>}
	 */
	async _buildLeagueAnalytics(leagueId, events, rawTeams, trades) {
		/** @typedef {{ event: string | number, player: string, points: number }} AnalyticsScoreRow */
		const teams = [...rawTeams].sort((a, b) => String(a.team_id).localeCompare(String(b.team_id)));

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
			const evKey = String(row.event);
			let playerMap = eventPlayerPoints.get(evKey);
			if (!playerMap) {
				playerMap = new Map();
				eventPlayerPoints.set(evKey, playerMap);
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
			const scoresMap = eventPlayerPoints.get(String(ev.id)) || new Map();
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
				event_id: String(ev.id),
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
				if (
					pts > topPts ||
					(pts === topPts &&
						topPts > 0 &&
						topPlayer !== null &&
						playerName.localeCompare(topPlayer) < 0)
				) {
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
					id: String(e.id),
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
