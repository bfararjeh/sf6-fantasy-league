import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/events` loader providing:
 * - `data.events`: CPT season events with `image_url` (`EventRow[]`)
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').EventRow[]} */
	let events = [];
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			const res = await api.getEvents(session.access_token, session.refresh_token);
			events = res.events || [];
		} catch (err) {
			const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
			if (status === 401) {
				clearSessionCookies(cookies);
				throw redirect(302, '/login');
			}
			events = [];
			loadError = err instanceof Error ? err.message : 'Failed to load events.';
		}
	}

	return { events, loadError };
}
