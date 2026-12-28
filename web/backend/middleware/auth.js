import { getSupabaseClient } from '../db/supabaseClient.js';
import { BaseService } from '../services/baseService.js';

const AUTH_CACHE_TTL_MS = 60 * 1000; // 60 seconds: avoids asking Supabase Auth on every parallel request/click
const JWT_EXPIRY_BUFFER_MS = 20 * 1000; // Refresh/re-verify cleanly before the 1-hour JWT boundary
const MAX_AUTH_CACHE_ENTRIES = 500;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Extracts an optional requested league UUID from query or `x-league-id` header.
 * Distinguishes "not supplied" from "supplied with malformed syntax".
 *
 * @param {import('express').Request} req
 * @returns {{ leagueId: string | null, invalid: boolean }}
 */
export function extractRequestedLeagueId(req) {
	const rawQuery = typeof req.query?.league_id === 'string' ? req.query.league_id.trim() : '';
	const rawHeader =
		typeof req.headers['x-league-id'] === 'string' ? req.headers['x-league-id'].trim() : '';
	const raw = rawQuery || rawHeader;
	if (!raw) {
		return { leagueId: null, invalid: false };
	}
	if (!UUID_REGEX.test(raw)) {
		return { leagueId: null, invalid: true };
	}
	return { leagueId: raw, invalid: false };
}

/**
 * Returns true when an auth failure looks like a temporary network/upstream outage
 * rather than an invalid or expired user token.
 *
 * @param {unknown} err
 * @returns {boolean}
 */
function isTransientAuthError(err) {
	if (!err) return false;
	const anyErr = /** @type {{ status?: number, message?: string }} */ (err);
	if (typeof anyErr.status === 'number' && (anyErr.status >= 500 || anyErr.status === 0)) {
		return true;
	}
	const msg = String(anyErr.message || err);
	return /fetch failed|econnrefused|enotfound|etimedout|timeout|network|socket|aborted/i.test(msg);
}

/**
 * Maps verified accessToken -> { userId, expiresAt }
 * @type {Map<string, { userId: string, expiresAt: number }>}
 */
const verifiedTokenCache = new Map();

/**
 * Removes a single access token from the short-lived auth verification cache (e.g. on logout).
 *
 * @param {string} accessToken
 */
export function evictAuthToken(accessToken) {
	if (accessToken) {
		verifiedTokenCache.delete(accessToken);
	}
}

/**
 * Removes all cached tokens belonging to a user (e.g. global logout or password change).
 *
 * @param {string | null | undefined} userId
 */
export function evictUserTokens(userId) {
	if (!userId) return;
	for (const [token, entry] of verifiedTokenCache) {
		if (entry.userId === userId) {
			verifiedTokenCache.delete(token);
		}
	}
}

/**
 * Returns the cached `userId` for an already-verified token if present, without extending TTL.
 *
 * @param {string} accessToken
 * @returns {string | null}
 */
export function getCachedTokenUserId(accessToken) {
	if (!accessToken) return null;
	return verifiedTokenCache.get(accessToken)?.userId ?? null;
}

/**
 * Safely reads the `exp` timestamp (in ms) from a JWT payload without calling the network.
 * We ONLY use this to know when a previously-verified token will expire — never to skip initial verification!
 *
 * @param {string} jwt
 * @returns {number | null}
 */
function getTokenExpiryMs(jwt) {
	try {
		const parts = String(jwt).split('.');
		if (parts.length !== 3) return null;
		/** @type {{ exp?: number }} */
		const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
		return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
	} catch {
		return null;
	}
}

/**
 * Retrieves the authenticated `BaseService` attached by `requireAuth`.
 * Throws 401 if a route accidentally invokes this without `requireAuth`.
 *
 * @param {import('../types.js').AuthedRequest} req
 * @returns {BaseService}
 */
export function getBaseService(req) {
	if (!req.baseService) {
		/** @type {import('../types.js').HttpError} */
		const err = new Error('Unauthorized');
		err.status = 401;
		throw err;
	}
	return req.baseService;
}

/**
 * Validates Bearer access token and attaches a per-request BaseService to req.
 *
 * @param {import('../types.js').AuthedRequest} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void | import('express').Response>}
 */
export async function requireAuth(req, res, next) {
	try {
		const authHeader = req.headers.authorization || '';
		if (!authHeader.startsWith('Bearer ')) {
			return res.status(401).json({ error: 'Unauthorized' });
		}

		const accessToken = authHeader.slice(7).trim();
		const rawRefresh = req.headers['x-refresh-token'];
		const refreshToken = typeof rawRefresh === 'string' ? rawRefresh : null;
		if (!accessToken) {
			return res.status(401).json({ error: 'Unauthorized' });
		}

		const now = Date.now();
		const cached = verifiedTokenCache.get(accessToken);

		// Fast path: if we already verified this exact JWT within the last 60s (and it hasn't expired), skip the Supabase Auth call.
		let userId = null;
		if (cached && now < cached.expiresAt) {
			userId = cached.userId;
		} else {
			if (cached) {
				verifiedTokenCache.delete(accessToken);
			}

			const verifyClient = getSupabaseClient(accessToken);
			/** @type {{ user: { id: string } | null } | null} */
			let data = null;
			/** @type {unknown} */
			let error = null;
			try {
				const resAuth = await verifyClient.auth.getUser(accessToken);
				data = resAuth.data;
				error = resAuth.error;
			} catch (upstreamErr) {
				if (isTransientAuthError(upstreamErr)) {
					return res
						.status(503)
						.json({ error: 'Authentication service temporarily unavailable. Please try again.' });
				}
				throw upstreamErr;
			}

			if (error && isTransientAuthError(error)) {
				return res
					.status(503)
					.json({ error: 'Authentication service temporarily unavailable. Please try again.' });
			}

			if (error || !data?.user) {
				return res.status(401).json({ error: 'Unauthorized' });
			}

			userId = data.user.id;

			// Cache for 60s, or until 20s before the JWT's own expiry time (whichever comes first).
			const jwtExpMs = getTokenExpiryMs(accessToken);
			const cacheUntil = jwtExpMs
				? Math.min(now + AUTH_CACHE_TTL_MS, jwtExpMs - JWT_EXPIRY_BUFFER_MS)
				: now + AUTH_CACHE_TTL_MS;
			if (cacheUntil > now) {
				if (verifiedTokenCache.size >= MAX_AUTH_CACHE_ENTRIES) {
					const oldestKey = verifiedTokenCache.keys().next().value;
					if (oldestKey !== undefined) verifiedTokenCache.delete(oldestKey);
				}
				verifiedTokenCache.set(accessToken, { userId, expiresAt: cacheUntil });
			}
		}

		// Still create a fresh per-request Supabase client so Postgres RLS always runs under this user's real JWT.
		const { leagueId: requestedLeagueId, invalid } = extractRequestedLeagueId(req);
		if (invalid) {
			return res.status(400).json({ error: 'Invalid league_id format.' });
		}
		const supabase = getSupabaseClient(accessToken);
		req.baseService = new BaseService(
			supabase,
			userId,
			accessToken,
			refreshToken,
			requestedLeagueId,
		);
		next();
	} catch (err) {
		if (isTransientAuthError(err)) {
			return res
				.status(503)
				.json({ error: 'Authentication service temporarily unavailable. Please try again.' });
		}
		const message = err instanceof Error ? err.message : 'Unauthorized';
		return res.status(401).json({ error: message || 'Unauthorized' });
	}
}

/**
 * Attaches an authenticated BaseService when an Authorization header is present,
 * or falls back to an anonymous BaseService for public guest endpoints.
 *
 * @param {import('../types.js').AuthedRequest} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void | import('express').Response>}
 */
export async function optionalAuth(req, res, next) {
	const authHeader = req.headers.authorization || '';
	if (authHeader) {
		return requireAuth(req, res, next);
	}
	req.baseService = new BaseService(getSupabaseClient(), null, null, null, null);
	next();
}
