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
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<{ user_id: string, username: string, league_id: string | null, team_id: string | null }>}
 */
export async function getMe(accessToken, refreshToken) {
	return backendJson('/api/auth/me', { accessToken, refreshToken });
}

/**
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<import('$lib/types.js').SystemState>}
 */
export async function getSystemState(accessToken, refreshToken) {
	return backendJson('/api/system/state', { accessToken, refreshToken });
}

/**
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<{ leagues: import('$lib/types.js').LeagueSummary[], active_league_id: string | null }>}
 */
export async function getMyLeagues(accessToken, refreshToken) {
	return backendJson('/api/league/list', { accessToken, refreshToken });
}

/**
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @param {string | null} [leagueId]
 * @returns {Promise<{ league: import('$lib/types.js').LeagueInfo | null, team: import('$lib/types.js').TeamInfo | null, history: import('$lib/types.js').FeedEntry[], chat: import('$lib/types.js').FeedEntry[], taken_players: string[], draft_board?: import('$lib/types.js').DraftBoardEntry[], leagues?: import('$lib/types.js').LeagueSummary[] }>}
 */
export async function getLeagueBundle(accessToken, refreshToken, leagueId = null) {
	return backendJson('/api/league', { accessToken, refreshToken, leagueId });
}

/**
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @param {string | null} [leagueId]
 * @returns {Promise<{ standings: import('$lib/types.js').StandingEntry[] }>}
 */
export async function getLeaderboards(accessToken, refreshToken, leagueId = null) {
	return backendJson('/api/leaderboard', { accessToken, refreshToken, leagueId });
}

/**
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @param {string | null} [leagueId]
 * @returns {Promise<{ players: import('$lib/types.js').PlayerRow[], owners?: Record<string, string> }>}
 */
export async function getPlayers(accessToken, refreshToken, leagueId = null) {
	return backendJson('/api/leaderboard/players', { accessToken, refreshToken, leagueId });
}

/**
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<{ global_stats: import('$lib/types.js').GlobalStats[], leaderboard?: import('$lib/types.js').GlobalLeaderboardPayload, hall_of_fame?: import('$lib/types.js').HallOfFameEntry[] }>}
 */
export async function getGlobalStats(accessToken, refreshToken) {
	return backendJson('/api/leaderboard/global', { accessToken, refreshToken });
}

/**
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @returns {Promise<{ events: import('$lib/types.js').EventRow[] }>}
 */
export async function getEvents(accessToken, refreshToken) {
	return backendJson('/api/events', { accessToken, refreshToken });
}

/**
 * @param {string} accessToken
 * @param {string | null} [refreshToken]
 * @param {string | null} [leagueId]
 * @returns {Promise<{ in_league: boolean, draft_complete: boolean, standings: import('$lib/types.js').StandingEntry[], windows: import('$lib/types.js').TradeWindow[], history: import('$lib/types.js').TradeRow[], requests: import('$lib/types.js').TradeRequest[], pool_players: import('$lib/types.js').PlayerRow[] }>}
 */
export async function getTradesBundle(accessToken, refreshToken, leagueId = null) {
	return backendJson('/api/trades', { accessToken, refreshToken, leagueId });
}
