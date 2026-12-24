import * as api from '$lib/server/api.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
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
			events = [];
			loadError = err instanceof Error ? err.message : 'Failed to load events.';
		}
	}

	return { events, loadError };
}
