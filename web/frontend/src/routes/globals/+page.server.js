import * as api from '$lib/server/api.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').GlobalStats[]} */
	let globalStats = [];

	if (session?.access_token) {
		try {
			const res = await api.getGlobalStats(session.access_token, session.refresh_token);
			globalStats = res.global_stats || [];
		} catch {
			globalStats = [];
		}
	}

	return { globalStats };
}
