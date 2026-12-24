import * as api from '$lib/server/api.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').GlobalStats[]} */
	let globalStats = [];
	/** @type {import('$lib/types.js').GlobalLeaderboardPayload} */
	let leaderboard = { total_teams: 0, top_teams: [], my_ranks: [] };
	/** @type {import('$lib/types.js').HallOfFameEntry[]} */
	let hallOfFame = [];
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			const res = await api.getGlobalStats(session.access_token, session.refresh_token);
			globalStats = res.global_stats || [];
			leaderboard = res.leaderboard || { total_teams: 0, top_teams: [], my_ranks: [] };
			hallOfFame = res.hall_of_fame || [];
		} catch (err) {
			globalStats = [];
			leaderboard = { total_teams: 0, top_teams: [], my_ranks: [] };
			hallOfFame = [];
			loadError = err instanceof Error ? err.message : 'Failed to load global stats.';
		}
	}

	return { globalStats, leaderboard, hallOfFame, loadError };
}
