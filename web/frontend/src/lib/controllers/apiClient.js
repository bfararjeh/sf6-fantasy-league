import { sessionStore } from '$lib/controllers/session.svelte.js';

/**
 * Performs a same-origin browser request against the SvelteKit API proxy (`/api/*`).
 *
 * @template {Record<string, any>} [T=Record<string, any>]
 * @param {string} path
 * @param {Object} [opts]
 * @param {string} [opts.method]
 * @param {unknown} [opts.body]
 * @param {boolean} [opts.isFormData]
 * @returns {Promise<T>}
 */
export async function apiRequest(
	path,
	{ method = 'GET', body = undefined, isFormData = false } = {},
) {
	/** @type {Record<string, string>} */
	const headers = {};
	if (body !== undefined && !isFormData) {
		headers['Content-Type'] = 'application/json';
	}

	const res = await fetch(path, {
		method,
		headers,
		body:
			body === undefined
				? undefined
				: isFormData
					? /** @type {BodyInit} */ (body)
					: JSON.stringify(body),
	});

	const refreshedToken = res.headers.get('x-refreshed-access-token');
	if (refreshedToken) {
		sessionStore.accessToken = refreshedToken;
	}

	const data = /** @type {T & { error?: string }} */ (await res.json().catch(() => ({})));
	if (!res.ok) {
		if (
			res.status === 401 &&
			sessionStore.userId &&
			typeof window !== 'undefined' &&
			window.location.pathname !== '/login' &&
			window.location.pathname !== '/signup' &&
			window.location.pathname !== '/reset-password'
		) {
			sessionStore.clear();
			window.location.assign('/login?session_expired=1');
		}
		throw new Error(data.error || `Request failed (${res.status})`);
	}
	return data;
}
