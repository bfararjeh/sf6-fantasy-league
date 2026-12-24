import * as api from '$lib/server/api.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').StandingEntry[]} */
	let standings = [];
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			const res = await api.getLeaderboards(session.access_token, session.refresh_token);
			standings = res.standings || [];
		} catch (err) {
			standings = [];
			loadError = err instanceof Error ? err.message : 'Failed to load leaderboards.';
		}
	}

	return { standings, loadError };
}
