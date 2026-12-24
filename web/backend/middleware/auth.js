import { getSupabaseClient } from '../db/supabaseClient.js';
import { BaseService } from '../services/baseService.js';

const AUTH_CACHE_TTL_MS = 60 * 1000; // 60 seconds: avoids asking Supabase Auth on every parallel request/click
const JWT_EXPIRY_BUFFER_MS = 20 * 1000; // Refresh/re-verify cleanly before the 1-hour JWT boundary
const MAX_AUTH_CACHE_ENTRIES = 500;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Extracts an optional requested league UUID from query, body, or `x-league-id` header.
 *
 * @param {import('express').Request} req
 * @returns {string | null}
 */
function extractRequestedLeagueId(req) {
	const raw =
		(typeof req.query?.league_id === 'string' && req.query.league_id) ||
		(typeof req.body?.league_id === 'string' && req.body.league_id) ||
		(typeof req.headers['x-league-id'] === 'string' && req.headers['x-league-id']) ||
		'';
	const trimmed = raw.trim();
	return UUID_REGEX.test(trimmed) ? trimmed : null;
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

export function clearAuthCache() {
	verifiedTokenCache.clear();
}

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
		const supabase = getSupabaseClient(accessToken);
		const requestedLeagueId = extractRequestedLeagueId(req);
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
