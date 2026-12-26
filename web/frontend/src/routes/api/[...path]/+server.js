import { json } from '@sveltejs/kit';
import { backendFetch } from '$lib/server/api.js';
import {
	clearActiveLeagueCookie,
	clearSessionCookies,
	readActiveLeagueCookie,
	readSessionCookies,
	refreshSessionSingleFlight,
	setActiveLeagueCookie,
	setSessionCookies,
} from '$lib/server/session.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_SEGMENT_PREFIXES = [
	'active-league',
	'auth',
	'system',
	'home',
	'league',
	'team',
	'leaderboard',
	'events',
	'trades',
	'images',
	'health',
];

const NO_REFRESH_PATHS = new Set([
	'auth/login',
	'auth/signup',
	'auth/refresh',
	'auth/logout',
	'auth/forgot-password',
	'auth/reset-password',
]);

/**
 * Checks that the requested `/api/*` path stays within allowed route segments and avoids traversal.
 *
 * @param {string} rawPath
 * @returns {boolean}
 */
function isAllowedApiPath(rawPath) {
	if (
		!rawPath ||
		rawPath.includes('..') ||
		rawPath.includes('\\') ||
		rawPath.includes('//') ||
		/%2e/i.test(rawPath) ||
		/%2f/i.test(rawPath) ||
		/%5c/i.test(rawPath) ||
		// eslint-disable-next-line no-control-regex
		/[\x00-\x1f\x7f]/.test(rawPath)
	) {
		return false;
	}
	const lower = rawPath.replace(/\/+$/, '').toLowerCase();
	if (!lower) return false;
	return ALLOWED_SEGMENT_PREFIXES.some(
		(prefix) => lower === prefix || lower.startsWith(`${prefix}/`),
	);
}

/**
 * @returns {Response}
 */
function backendUnreachableResponse() {
	return json(
		{ error: 'Backend server is unreachable. Make sure the backend is running on port 3001.' },
		{ status: 503 },
	);
}

/**
 * Same-origin SvelteKit proxy forwarding browser `/api/*` requests to the private Express backend
 * while attaching `httpOnly` auth cookies and refreshing expired tokens transparently.
 *
 * @type {import('@sveltejs/kit').RequestHandler}
 */
async function handleProxy(event) {
	const rawSubpath = event.url.pathname.startsWith('/api/')
		? event.url.pathname.slice('/api/'.length)
		: event.params.path || '';
	const normalizedSubpath = rawSubpath.replace(/\/+$/, '').toLowerCase();
	if (
		!isAllowedApiPath(rawSubpath) ||
		normalizedSubpath === 'auth/refresh' ||
		normalizedSubpath.startsWith('auth/refresh/')
	) {
		return json({ error: 'Not found' }, { status: 404 });
	}

	const isHttps = event.url.protocol === 'https:';
	const method = event.request.method;
	if (method === 'POST' || method === 'PATCH' || method === 'DELETE') {
		const origin = event.request.headers.get('origin');
		const secFetchSite = event.request.headers.get('sec-fetch-site');
		const referer = event.request.headers.get('referer');
		let sameOrigin = false;
		if (origin) {
			sameOrigin = origin === event.url.origin;
		} else if (secFetchSite) {
			sameOrigin = secFetchSite === 'same-origin';
		} else if (referer) {
			try {
				sameOrigin = new URL(referer).origin === event.url.origin;
			} catch {
				sameOrigin = false;
			}
		}
		if (!sameOrigin) {
			return json({ error: 'Invalid origin' }, { status: 403 });
		}
	}

	if (normalizedSubpath === 'active-league' && method === 'POST') {
		const session = readSessionCookies(event.cookies);
		if (!session?.access_token && !event.locals.session?.access_token) {
			return json({ error: 'Unauthorized' }, { status: 401 });
		}
		const payload = /** @type {{ league_id?: string | null }} */ (
			await event.request.json().catch(() => ({}))
		);
		const lid = payload?.league_id ? String(payload.league_id).trim() : null;
		if (lid && !UUID_REGEX.test(lid)) {
			return json({ error: 'Invalid league_id' }, { status: 400 });
		}
		if (lid) {
			setActiveLeagueCookie(event.cookies, lid, isHttps);
		} else {
			clearActiveLeagueCookie(event.cookies);
		}
		return json({ active_league_id: lid });
	}

	const canonicalSubpath = rawSubpath.replace(/\/+$/, '');
	const path = `/api/${canonicalSubpath}${event.url.search}`;
	let clientIp = null;
	try {
		clientIp = event.getClientAddress();
	} catch {
		clientIp = null;
	}

	// local logout clears httpOnly cookies, evicts cached JWT, and revokes Supabase session
	if (normalizedSubpath === 'auth/logout' && method === 'POST') {
		const session = readSessionCookies(event.cookies);
		if (session?.access_token) {
			await backendFetch('/api/auth/logout', {
				method: 'POST',
				accessToken: session.access_token,
			}).catch(() => {});
		}
		clearSessionCookies(event.cookies);
		return json({ success: true });
	}

	// login sets httpOnly cookies
	if (normalizedSubpath === 'auth/login' && method === 'POST') {
		const body = await event.request.json().catch(() => ({}));
		/** @type {Response} */
		let res;
		try {
			res = await backendFetch('/api/auth/login', {
				method: 'POST',
				body,
				clientIp,
			});
		} catch {
			return backendUnreachableResponse();
		}
		const data =
			/** @type {import('$lib/types.js').Session & { refresh_token?: string, error?: string }} */ (
				await res.json().catch(() => ({}))
			);
		if (!res.ok) {
			return json({ error: data.error || 'Login failed' }, { status: res.status });
		}
		setSessionCookies(event.cookies, data, isHttps);
		return json({
			user_id: data.user_id,
			username: data.username,
			access_token: data.access_token,
		});
	}

	const session = readSessionCookies(event.cookies);
	let accessToken = session?.access_token || null;
	let refreshToken = session?.refresh_token || null;
	const activeLeagueId = readActiveLeagueCookie(event.cookies);

	const contentType = event.request.headers.get('content-type') || '';
	const isFormData = contentType.includes('multipart/form-data');

	/** @type {unknown} */
	let body = undefined;
	if (method !== 'GET' && method !== 'HEAD') {
		if (isFormData) {
			body = await event.request.formData();
		} else {
			const text = await event.request.text();
			if (text) {
				try {
					body = JSON.parse(text);
				} catch {
					return json({ error: 'Invalid JSON body' }, { status: 400 });
				}
			}
		}
	}

	/** @type {Response} */
	let res;
	/** @type {string | null} */
	let refreshedAccessToken = null;
	try {
		res = await backendFetch(path, {
			method,
			body,
			accessToken,
			refreshToken,
			clientIp,
			leagueId: activeLeagueId,
			isFormData,
		});

		// attempt transparent token refresh once on 401
		if (res.status === 401 && refreshToken && !NO_REFRESH_PATHS.has(normalizedSubpath)) {
			try {
				const refreshed = await refreshSessionSingleFlight(refreshToken);
				setSessionCookies(event.cookies, refreshed, isHttps);
				accessToken = refreshed.access_token;
				refreshToken = refreshed.refresh_token;
				refreshedAccessToken = refreshed.access_token;
				res = await backendFetch(path, {
					method,
					body,
					accessToken,
					refreshToken,
					clientIp,
					leagueId: activeLeagueId,
					isFormData,
				});
			} catch (refreshErr) {
				const refreshStatus =
					refreshErr && typeof refreshErr === 'object' && 'status' in refreshErr
						? Number(refreshErr.status)
						: 0;
				if (refreshStatus === 400 || refreshStatus === 401 || refreshStatus === 403) {
					clearSessionCookies(event.cookies);
				} else {
					return backendUnreachableResponse();
				}
			}
		}
	} catch {
		return backendUnreachableResponse();
	}

	// binary streaming for proxied images (never expose refreshed JWT headers or public-cache Set-Cookie responses)
	if (normalizedSubpath.startsWith('images/')) {
		const buf = await res.arrayBuffer();
		/** @type {Record<string, string>} */
		const headers = {
			'Content-Type': res.headers.get('content-type') || 'application/octet-stream',
			'Cache-Control':
				res.ok && !refreshedAccessToken
					? res.headers.get('cache-control') || 'public, max-age=300'
					: 'private, no-store',
		};
		const nosniff = res.headers.get('x-content-type-options');
		if (nosniff) headers['X-Content-Type-Options'] = nosniff;
		const csp = res.headers.get('content-security-policy');
		if (csp) headers['Content-Security-Policy'] = csp;
		return new Response(buf, {
			status: res.status,
			headers,
		});
	}

	const data = /** @type {Record<string, unknown>} */ (await res.json().catch(() => ({})));
	if (data && typeof data === 'object' && 'refresh_token' in data) {
		delete data.refresh_token;
	}
	if (res.ok && method === 'POST') {
		if (normalizedSubpath === 'league/create' && typeof data?.league_id === 'string') {
			setActiveLeagueCookie(event.cookies, data.league_id, isHttps);
		} else if (
			normalizedSubpath === 'league/join' &&
			body &&
			typeof body === 'object' &&
			'league_id' in body &&
			typeof body.league_id === 'string'
		) {
			setActiveLeagueCookie(event.cookies, body.league_id.trim(), isHttps);
		} else if (normalizedSubpath === 'league/leave') {
			clearActiveLeagueCookie(event.cookies);
		} else if (normalizedSubpath === 'auth/reset-password') {
			clearSessionCookies(event.cookies);
		}
	}
	return json(data, {
		status: res.status,
		headers: refreshedAccessToken
			? { 'x-refreshed-access-token': refreshedAccessToken }
			: undefined,
	});
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
