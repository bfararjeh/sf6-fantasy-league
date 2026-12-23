import { json } from '@sveltejs/kit';
import { backendFetch } from '$lib/server/api.js';
import { readSessionCookies, setSessionCookies, clearSessionCookies } from '$lib/server/session.js';
import * as api from '$lib/server/api.js';

const ALLOWED_PREFIXES = [
	'auth/',
	'system/',
	'league',
	'team/',
	'leaderboard',
	'events',
	'trades',
	'images/',
	'health',
];

/**
 * Checks that the requested `/api/*` path stays within allowed route prefixes and avoids traversal.
 *
 * @param {string} rawPath
 * @returns {boolean}
 */
function isAllowedApiPath(rawPath) {
	if (!rawPath || rawPath.includes('..') || rawPath.includes('\\') || rawPath.includes('//')) {
		return false;
	}
	return ALLOWED_PREFIXES.some((prefix) => rawPath === prefix || rawPath.startsWith(prefix));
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
	const rawSubpath = event.params.path || '';
	if (!isAllowedApiPath(rawSubpath)) {
		return json({ error: 'Not found' }, { status: 404 });
	}

	const method = event.request.method;
	if (method === 'POST' || method === 'DELETE') {
		const origin = event.request.headers.get('origin');
		if (origin && origin !== event.url.origin) {
			return json({ error: 'Invalid origin' }, { status: 403 });
		}
	}

	const path = `/api/${rawSubpath}${event.url.search}`;

	// local logout clears httpOnly cookies
	if (event.params.path === 'auth/logout' && method === 'POST') {
		clearSessionCookies(event.cookies);
		return json({ success: true });
	}

	// login sets httpOnly cookies
	if (event.params.path === 'auth/login' && method === 'POST') {
		const body = await event.request.json().catch(() => ({}));
		/** @type {Response} */
		let res;
		try {
			res = await backendFetch('/api/auth/login', {
				method: 'POST',
				body,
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
		setSessionCookies(event.cookies, data);
		return json({
			user_id: data.user_id,
			username: data.username,
			access_token: data.access_token,
		});
	}

	const session = readSessionCookies(event.cookies);
	let accessToken = session?.access_token || null;
	let refreshToken = session?.refresh_token || null;

	const contentType = event.request.headers.get('content-type') || '';
	const isFormData = contentType.includes('multipart/form-data');

	/** @type {unknown} */
	let body = undefined;
	if (method !== 'GET' && method !== 'HEAD') {
		if (isFormData) {
			body = await event.request.formData();
		} else {
			const text = await event.request.text();
			body = text ? JSON.parse(text) : undefined;
		}
	}

	/** @type {Response} */
	let res;
	try {
		res = await backendFetch(path, {
			method,
			body,
			accessToken,
			refreshToken,
			isFormData,
		});

		// attempt transparent token refresh once on 401
		if (res.status === 401 && refreshToken && !rawSubpath.startsWith('auth/')) {
			try {
				const refreshed = await api.refreshSession(refreshToken);
				setSessionCookies(event.cookies, refreshed);
				accessToken = refreshed.access_token;
				refreshToken = refreshed.refresh_token;
				res = await backendFetch(path, {
					method,
					body,
					accessToken,
					refreshToken,
					isFormData,
				});
			} catch {
				clearSessionCookies(event.cookies);
			}
		}
	} catch {
		return backendUnreachableResponse();
	}

	// binary streaming for proxied images
	if (rawSubpath.startsWith('images/')) {
		const buf = await res.arrayBuffer();
		return new Response(buf, {
			status: res.status,
			headers: {
				'Content-Type': res.headers.get('content-type') || 'application/octet-stream',
				'Cache-Control': res.headers.get('cache-control') || 'public, max-age=300',
			},
		});
	}

	const data = await res.json().catch(() => ({}));
	return json(data, { status: res.status });
}

export const GET = handleProxy;
export const POST = handleProxy;
export const DELETE = handleProxy;
