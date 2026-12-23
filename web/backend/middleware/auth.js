import { getSupabaseClient } from "../db/supabaseClient.js";
import { BaseService } from "../services/baseService.js";

const AUTH_CACHE_TTL_MS = 60 * 1000; // 60 seconds: avoids asking Supabase Auth on every parallel request/click
const MAX_AUTH_CACHE_ENTRIES = 500;

// Maps verified accessToken -> { userId, expiresAt }
const verifiedTokenCache = new Map();

export function clearAuthCache() {
	verifiedTokenCache.clear();
}

/**
 * Safely reads the `exp` timestamp (in ms) from a JWT payload without calling the network.
 * We ONLY use this to know when a previously-verified token will expire — never to skip initial verification!
 */
function getTokenExpiryMs(jwt) {
	try {
		const parts = String(jwt).split(".");
		if (parts.length !== 3) return null;
		const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
		return typeof payload.exp === "number" ? payload.exp * 1000 : null;
	} catch {
		return null;
	}
}

/**
 * Validates Bearer access token and attaches a per-request BaseService to req.
 */
export async function requireAuth(req, res, next) {
	try {
		const authHeader = req.headers.authorization || "";
		if (!authHeader.startsWith("Bearer ")) {
			return res.status(401).json({ error: "Unauthorized" });
		}

		const accessToken = authHeader.slice(7).trim();
		const refreshToken = req.headers["x-refresh-token"] || null;
		if (!accessToken) {
			return res.status(401).json({ error: "Unauthorized" });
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
			const { data, error } = await verifyClient.auth.getUser(accessToken);

			if (error || !data?.user) {
				return res.status(401).json({ error: "Unauthorized" });
			}

			userId = data.user.id;

			// Cache for 60s, or until the JWT's own expiry time (whichever comes first).
			const jwtExpMs = getTokenExpiryMs(accessToken);
			const cacheUntil = jwtExpMs ? Math.min(now + AUTH_CACHE_TTL_MS, jwtExpMs) : now + AUTH_CACHE_TTL_MS;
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
		req.baseService = new BaseService(
			supabase,
			userId,
			accessToken,
			refreshToken
		);
		next();
	} catch (err) {
		return res.status(401).json({ error: err.message || "Unauthorized" });
	}
}
