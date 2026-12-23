import * as api from '$lib/server/api.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').StandingEntry[]} */
	let standings = [];

	if (session?.access_token) {
		try {
			const res = await api.getLeaderboards(session.access_token, session.refresh_token);
			standings = res.standings || [];
		} catch {
			standings = [];
		}
	}

	return { standings };
}
