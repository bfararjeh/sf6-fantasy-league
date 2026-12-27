import * as api from './api.js';

/**
 * Builds cookie serialization options, enabling `Secure` in production or over HTTPS.
 *
 * @param {boolean} [isHttps]
 * @returns {import('cookie').CookieSerializeOptions & { path: string }}
 */
function buildCookieOpts(isHttps = false) {
	return {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production' || isHttps,
		maxAge: 60 * 60 * 24 * 30,
	};
}

/** @type {Map<string, Promise<import('$lib/types.js').Session & { refresh_token: string }>>} */
const inFlightRefreshes = new Map();
/** @type {Map<string, { session: import('$lib/types.js').Session & { refresh_token: string }, expiresAt: number }>} */
const recentRefreshes = new Map();
const RECENT_REFRESH_TTL_MS = 10 * 1000;

/**
 * Deduplicates concurrent session refreshes sharing the same rotated refresh token so parallel
 * SSR/asset requests never trip Supabase's refresh-token reuse detection.
 *
 * @param {string} refreshToken
 * @returns {Promise<import('$lib/types.js').Session & { refresh_token: string }>}
 */
export async function refreshSessionSingleFlight(refreshToken) {
	const now = Date.now();
	const recent = recentRefreshes.get(refreshToken);
	if (recent && recent.expiresAt > now) {
		return recent.session;
	}
	if (recent) {
		recentRefreshes.delete(refreshToken);
	}

	const existing = inFlightRefreshes.get(refreshToken);
	if (existing) {
		return await existing;
	}

	const promise = api
		.refreshSession(refreshToken)
		.then((session) => {
			if (recentRefreshes.size >= 500) {
				const oldestKey = recentRefreshes.keys().next().value;
				if (oldestKey !== undefined) recentRefreshes.delete(oldestKey);
			}
			recentRefreshes.set(refreshToken, {
				session,
				expiresAt: Date.now() + RECENT_REFRESH_TTL_MS,
			});
			return session;
		})
		.finally(() => {
			inFlightRefreshes.delete(refreshToken);
		});

	inFlightRefreshes.set(refreshToken, promise);
	return await promise;
}

/**
 * Reads `httpOnly` session cookies from SvelteKit's `Cookies` helper.
 *
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @returns {{ access_token: string | null, refresh_token: string | null, user_id: string | null, username: string | null } | null}
 */
export function readSessionCookies(cookies) {
	const access_token = cookies.get('sf6_access_token') || null;
	const refresh_token = cookies.get('sf6_refresh_token') || null;
	const user_id = cookies.get('sf6_user_id') || null;
	const username = cookies.get('sf6_username') || null;
	if (!access_token && !refresh_token) return null;
	return { access_token, refresh_token, user_id, username };
}

/**
 * Stores tokens and verified user identity inside `httpOnly` session cookies.
 *
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {import('$lib/types.js').Session & { refresh_token?: string }} session
 */
export function setSessionCookies(cookies, session, isHttps = false) {
	const opts = buildCookieOpts(isHttps);
	cookies.set('sf6_access_token', session.access_token, opts);
	if (session.refresh_token) {
		cookies.set('sf6_refresh_token', session.refresh_token, opts);
	}
	cookies.set('sf6_user_id', session.user_id, opts);
	cookies.set('sf6_username', session.username, opts);
}

const ACTIVE_LEAGUE_COOKIE = 'sf6_active_league';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reads the persisted active league UUID cookie, if valid.
 *
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @returns {string | null}
 */
export function readActiveLeagueCookie(cookies) {
	const val = cookies.get(ACTIVE_LEAGUE_COOKIE) || '';
	return UUID_REGEX.test(val) ? val : null;
}

/**
 * Persists the user's selected active league UUID in a cookie.
 *
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {string} leagueId
 */
export function setActiveLeagueCookie(cookies, leagueId, isHttps = false) {
	if (UUID_REGEX.test(String(leagueId || ''))) {
		cookies.set(ACTIVE_LEAGUE_COOKIE, String(leagueId), buildCookieOpts(isHttps));
	}
}

/**
 * Clears the persisted active league cookie.
 *
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {boolean} [isHttps]
 */
export function clearActiveLeagueCookie(cookies, isHttps = false) {
	try {
		cookies.delete(ACTIVE_LEAGUE_COOKIE, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production' || isHttps,
		});
	} catch {
		// ignore if response headers were already sent
	}
}

/**
 * Clears all auth cookies on logout or invalid refresh.
 *
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {boolean} [isHttps]
 */
export function clearSessionCookies(cookies, isHttps = false) {
	/** @type {import('cookie').CookieSerializeOptions & { path: string }} */
	const opts = {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production' || isHttps,
	};
	try {
		cookies.delete('sf6_access_token', opts);
		cookies.delete('sf6_refresh_token', opts);
		cookies.delete('sf6_user_id', opts);
		cookies.delete('sf6_username', opts);
		clearActiveLeagueCookie(cookies, isHttps);
	} catch {
		// ignore if response headers were already sent
	}
}

/**
 * Checks locally if a JWT access token still has time left before expiring.
 * This lets us avoid calling `/api/auth/me` on every single page click —
 * cookies are `httpOnly`, and backend endpoints still verify the real JWT against Supabase.
 *
 * @param {string} accessToken
 * @param {number} [bufferSeconds]
 * @returns {boolean}
 */
function isTokenFresh(accessToken, bufferSeconds = 30) {
	try {
		const parts = String(accessToken).split('.');
		if (parts.length !== 3) return false;
		/** @type {{ exp?: number }} */
		const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
		if (typeof payload.exp !== 'number') return false;
		const nowSeconds = Math.floor(Date.now() / 1000);
		return payload.exp - bufferSeconds > nowSeconds;
	} catch {
		return false;
	}
}

/**
 * Resolves the active session from cookies, refreshing only when expired.
 *
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {boolean} [isHttps]
 * @returns {Promise<import('$lib/types.js').Session | null>}
 */
export async function resolveServerSession(cookies, isHttps = false) {
	const raw = readSessionCookies(cookies);
	if (!raw) return null;

	if (raw.access_token && isTokenFresh(raw.access_token)) {
		// Fast path: all session cookies are present and the access token hasn't expired (0ms).
		if (raw.user_id && raw.username) {
			return {
				access_token: raw.access_token,
				refresh_token: raw.refresh_token || undefined,
				user_id: raw.user_id,
				username: raw.username,
			};
		}

		// Fallback if identity cookies were somehow missing: look them up once via /api/auth/me.
		try {
			const me = await api.getMe(raw.access_token, raw.refresh_token);
			const recovered = {
				access_token: raw.access_token,
				refresh_token: raw.refresh_token || undefined,
				user_id: me.user_id,
				username: me.username,
			};
			setSessionCookies(cookies, recovered, isHttps);
			return recovered;
		} catch {
			// try refreshing below
		}
	}

	if (raw.refresh_token) {
		try {
			const refreshed = await refreshSessionSingleFlight(raw.refresh_token);
			setSessionCookies(cookies, refreshed, isHttps);
			return refreshed;
		} catch (err) {
			const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
			if (status === 400 || status === 401 || status === 403) {
				clearSessionCookies(cookies, isHttps);
				return null;
			}
			// Keep session cookies intact on transient 5xx/network hiccups so the next load recovers.
			if (raw.access_token && raw.user_id && raw.username) {
				return {
					access_token: raw.access_token,
					refresh_token: raw.refresh_token || undefined,
					user_id: raw.user_id,
					username: raw.username,
				};
			}
			return null;
		}
	}

	clearSessionCookies(cookies, isHttps);
	return null;
}
