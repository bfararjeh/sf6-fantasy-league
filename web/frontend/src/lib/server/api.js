const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:3001';

/**
 * Low-level server-side fetch to the Express backend with optional Bearer and refresh headers.
 *
 * @param {string} path
 * @param {Object} [opts]
 * @param {string} [opts.method]
 * @param {unknown} [opts.body]
 * @param {string | null} [opts.accessToken]
 * @param {string | null} [opts.refreshToken]
 * @param {string | null} [opts.clientIp]
 * @param {string | null} [opts.leagueId]
 * @param {boolean} [opts.isFormData]
 * @returns {Promise<Response>}
 */
export async function backendFetch(
	path,
	{
		method = 'GET',
		body = undefined,
		accessToken = null,
		refreshToken = null,
		clientIp = null,
		leagueId = null,
		isFormData = false,
	} = {},
) {
	/** @type {Record<string, string>} */
	const headers = {};
	if (accessToken) {
		headers['Authorization'] = `Bearer ${accessToken}`;
	}
	if (refreshToken) {
		headers['x-refresh-token'] = refreshToken;
	}
	if (clientIp) {
		headers['x-forwarded-for'] = clientIp;
	}
	if (leagueId) {
		headers['x-league-id'] = leagueId;
	}
	if (body !== undefined && !isFormData) {
		headers['Content-Type'] = 'application/json';
	}

	const res = await fetch(`${BACKEND_URL}${path}`, {
		method,
		headers,
		body:
			body === undefined
				? undefined
				: isFormData
					? /** @type {BodyInit} */ (body)
					: JSON.stringify(body),
	});

	return res;
}

/**
 * Parses JSON from `backendFetch`, throwing an Error with the backend HTTP status on non-2xx responses.
 *
 * @template T
 * @param {string} path
 * @param {Object} [opts]
 * @param {string} [opts.method]
 * @param {unknown} [opts.body]
 * @param {string | null} [opts.accessToken]
 * @param {string | null} [opts.refreshToken]
 * @param {string | null} [opts.clientIp]
 * @param {string | null} [opts.leagueId]
 * @param {boolean} [opts.isFormData]
 * @returns {Promise<T>}
 */
export async function backendJson(path, opts = {}) {
	const res = await backendFetch(path, opts);
	const data = /** @type {T & { error?: string }} */ (await res.json().catch(() => ({})));
	if (!res.ok) {
		/** @type {Error & { status?: number }} */
		const err = new Error(data.error || `Request failed (${res.status})`);
		err.status = res.status;
		throw err;
	}
	return data;
}

/**
 * @param {string} email
 * @param {string} password
 * @returns {Promise<import('$lib/types.js').Session & { refresh_token: string }>}
 */
export async function login(email, password) {
	return backendJson('/api/auth/login', {
		method: 'POST',
		body: { email, password },
	});
}

/**
 * @param {string} email
 * @param {string} password
 * @param {string} manager_name
 * @returns {Promise<{ success: boolean }>}
 */
export async function signup(email, password, manager_name) {
	return backendJson('/api/auth/signup', {
		method: 'POST',
		body: { email, password, manager_name },
	});
}

/**
 * @param {string} refresh_token
 * @returns {Promise<import('$lib/types.js').Session & { refresh_token: string }>}
 */
export async function refreshSession(refresh_token) {
	return backendJson('/api/auth/refresh', {
		method: 'POST',
		body: { refresh_token },
	});
}

/**
 * `GET /api/auth/me`
 * Fetches the current user's profile and active league/team pointers.
 *
 * Returns:
 * - `user_id`: manager UUID
 * - `username`: display name
 * - `leagues`: `{ league_id, league_name, league_owner, locked, draft_complete }[]`
 * - `league_id`: active league UUID or `null`
 * - `team_id`: team UUID in the active league or `null`
 * - `trade_email_opt_in`: boolean preference for trade email notifications
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<{ user_id: string, username: string, leagues?: import('$lib/types.js').LeagueSummary[], league_id: string | null, team_id: string | null, trade_email_opt_in?: boolean }>}
 */
export async function getMe(accessToken, refreshToken) {
	return backendJson('/api/auth/me', { accessToken, refreshToken });
}

/**
 * `GET /api/system/state`
 * Fetches global announcement banner and current CPT fantasy season metadata.
 *
 * Returns:
 * - `banner_message`: global notice string or `null` (turns amber when starting with `"Scores"`)
 * - `season`: numeric SF6 / CPT season number (e.g. `13`)
 * - `updated_at`: ISO timestamp string or `null`
 * - `version` / `min_version`: optional client version strings
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<import('$lib/types.js').SystemState>}
 */
export async function getSystemState(accessToken, refreshToken) {
	return backendJson('/api/system/state', { accessToken, refreshToken });
}

/**
 * `GET /api/league/list`
 * Lists every league the signed-in user belongs to plus the resolved active league.
 *
 * Returns:
 * - `leagues`: `{ league_id, league_name, league_owner, locked, draft_complete }[]`
 * - `active_league_id`: resolved active league UUID or `null`
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<{ leagues: import('$lib/types.js').LeagueSummary[], active_league_id: string | null }>}
 */
export async function getMyLeagues(accessToken, refreshToken) {
	return backendJson('/api/league/list', { accessToken, refreshToken });
}

/**
 * `GET /api/league/overview`
 * Lists every league the signed-in user belongs to along with their team name, active roster,
 * total points, member count, and competition rank in each league.
 *
 * Returns:
 * - `leagues`: `LeagueOverviewEntry[]`
 * - `active_league_id`: resolved active league UUID or `null`
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<{ leagues: import('$lib/types.js').LeagueOverviewEntry[], active_league_id: string | null }>}
 */
export async function getMyLeaguesOverview(accessToken, refreshToken) {
	return backendJson('/api/league/overview', { accessToken, refreshToken });
}

/**
 * `GET /api/home`
 * Fetches the Home dashboard payload in one round-trip:
 * - `leagues`: user's leagues with team name, active players, points, and rank (`LeagueOverviewEntry[]`)
 * - `active_league_id`: resolved active league UUID or `null`
 * - `event_status`: `'live' | 'upcoming' | 'season_over'`
 * - `next_event`: live or next upcoming `EventRow` or `null`
 * - `trade_window_status`: `'active' | 'upcoming' | 'none'`
 * - `active_trade_window`: currently open `TradeWindow` or `null`
 * - `next_trade_window`: next upcoming `TradeWindow` or `null`
 * - `top_worldwide`: `{ total_teams, top_teams, my_ranks }` (top 3 teams globally)
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<import('$lib/types.js').HomeBundlePayload>}
 */
export async function getHomeBundle(accessToken, refreshToken) {
	return backendJson('/api/home', { accessToken, refreshToken });
}

/**
 * `GET /api/league`
 * Fetches the full active league hub payload (lobby, team, feed, draft board, and league switcher list).
 *
 * Returns:
 * - `league`: `{ league_id, league_name, forfeit, league_owner, leaguemates, locked, draft_order, draft_order_user_ids, next_pick, next_pick_user_id, pick_direction, draft_complete } | null`
 * - `team`: `{ team_name, team_id, players: [{ id, points, region, joined_at, left_at }], inactive_players, total_points } | null`
 * - `history`: `{ created_at, message }[]` (reverse chronological league history events)
 * - `chat`: `{ created_at, message, sender }[]` (reverse chronological chat messages)
 * - `taken_players`: `string[]` (names of drafted players already off the board)
 * - `draft_board`: `{ user_id, manager_name, team_name, picks: { player_name, joined_at }[] }[]`
 * - `leagues`: `{ league_id, league_name, league_owner, locked, draft_complete }[]`
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @param {string | null} [leagueId]
 * @returns {Promise<{ league: import('$lib/types.js').LeagueInfo | null, team: import('$lib/types.js').TeamInfo | null, history: import('$lib/types.js').FeedEntry[], chat: import('$lib/types.js').FeedEntry[], taken_players: string[], draft_board?: import('$lib/types.js').DraftBoardEntry[], leagues?: import('$lib/types.js').LeagueSummary[] }>}
 */
export async function getLeagueBundle(accessToken, refreshToken, leagueId = null) {
	return backendJson('/api/league', { accessToken, refreshToken, leagueId });
}

/**
 * `GET /api/leaderboard`
 * Fetches all teams and active/former player breakdowns in the active league for standings & PNG export.
 *
 * Returns:
 * - `standings`: `{ league_name, team_name, user_name, user_id, total_points, players: { player_name, points, joined_at }[], inactive_players: { player_name, points, joined_at, left_at }[] }[]`
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @param {string | null} [leagueId]
 * @returns {Promise<{ standings: import('$lib/types.js').StandingEntry[] }>}
 */
export async function getLeaderboards(accessToken, refreshToken, leagueId = null) {
	return backendJson('/api/leaderboard', { accessToken, refreshToken, leagueId });
}

/**
 * `GET /api/leaderboard/stats`
 * Fetches computed analytics for the active league (race lines, event MVPs, team MVPs, and trade history).
 *
 * Returns:
 * - `analytics`: `null` if not in a league, otherwise:
 *   - `league_id`: league UUID
 *   - `league_race`: `{ events: { id, name, start_weekend, tier }[], teams: { user_id, manager_name, team_name, series: number[] }[] }`
 *   - `event_mvps`: `{ event_id, event_name, start_weekend, tier, mvp_user_id, mvp_manager_name, mvp_user_ids, mvp_manager_names, points }[]`
 *   - `team_mvps`: `{ user_id, manager_name, team_name, mvp_player, mvp_points, total_points }[]`
 *   - `trade_value`: `{ trade_id, completed_at, initiator_id, initiator_name, initiator_player, receiver_id, receiver_name, receiver_player, note }[]`
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @param {string | null} [leagueId]
 * @returns {Promise<{ analytics: import('$lib/types.js').LeagueAnalyticsPayload | null }>}
 */
export async function getLeagueStats(accessToken, refreshToken, leagueId = null) {
	return backendJson('/api/leaderboard/stats', { accessToken, refreshToken, leagueId });
}

/**
 * `GET /api/leaderboard/players`
 * Fetches the global pro player pool and a map of which manager owns each drafted player in the active league.
 *
 * Returns:
 * - `players`: `{ name, region, cum_points, qualified }[]`
 * - `owners`: `Record<string, string>` mapping `player_name -> manager_name` in the active league
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @param {string | null} [leagueId]
 * @returns {Promise<{ players: import('$lib/types.js').PlayerRow[], owners?: Record<string, string> }>}
 */
export async function getPlayers(accessToken, refreshToken, leagueId = null) {
	return backendJson('/api/leaderboard/players', { accessToken, refreshToken, leagueId });
}

/**
 * `GET /api/leaderboard/global`
 * Fetches the 24h global stats snapshot, live top-50 global team rankings + caller ranks, and past-season Hall of Fame.
 *
 * Returns:
 * - `global_stats`: `{ managers_count, leagues_count, trades_count, unique_players_picked, best_scoring_team, players_by_region, most_picked_players, least_picked_players }[]`
 * - `leaderboard`: `{ total_teams, top_teams: { rank, team_id, league_name, user_id, username, teamname, total_points }[], my_ranks: { rank, total_teams, team_id, league_id, league_name, teamname, total_points }[] }`
 * - `hall_of_fame`: `{ id, season, user_id, username, teamname, league_name, total_points, roster_snapshot: { player_name, points, active }[], archived_at }[]`
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<{ global_stats: import('$lib/types.js').GlobalStats[], leaderboard?: import('$lib/types.js').GlobalLeaderboardPayload, hall_of_fame?: import('$lib/types.js').HallOfFameEntry[] }>}
 */
export async function getGlobalStats(accessToken, refreshToken) {
	return backendJson('/api/leaderboard/global', { accessToken, refreshToken });
}

/**
 * `GET /api/events`
 * Fetches the full CPT season tournament schedule with resolved CDN logo URLs.
 *
 * Returns:
 * - `events`: `{ id, name, start_weekend, end_date, tier, complete, image_url }[]`
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<{ events: import('$lib/types.js').EventRow[] }>}
 */
export async function getEvents(accessToken, refreshToken) {
	return backendJson('/api/events', { accessToken, refreshToken });
}

/**
 * `GET /api/trades`
 * Fetches everything needed for U2P pool trades, U2U manager offers, trade windows, and trade history.
 *
 * Returns:
 * - `in_league`: `boolean`
 * - `draft_complete`: `boolean`
 * - `standings`: `{ team_name, user_name, user_id, total_points, players, inactive_players }[]`
 * - `windows`: `{ id, start_date, end_date }[]`
 * - `history`: `{ trade_id, initiator_id, receiver_id, initiator_player, receiver_player, trade_window_id, completed_at, note }[]`
 * - `requests`: `{ request_id, initiator_id, receiver_id, league_id, initiator_player, receiver_player, trade_window_id, created_at, note }[]`
 * - `pool_players`: `{ name, region, cum_points, qualified }[]` (unclaimed players available in the active league)
 *
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @param {string | null} [leagueId]
 * @returns {Promise<{ in_league: boolean, draft_complete: boolean, standings: import('$lib/types.js').StandingEntry[], windows: import('$lib/types.js').TradeWindow[], history: import('$lib/types.js').TradeRow[], requests: import('$lib/types.js').TradeRequest[], pool_players: import('$lib/types.js').PlayerRow[] }>}
 */
export async function getTradesBundle(accessToken, refreshToken, leagueId = null) {
	return backendJson('/api/trades', { accessToken, refreshToken, leagueId });
}
