import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/globals` loader providing:
 * - `data.globalStats`: latest 24h `global_stats` snapshot array (`GlobalStats[]`)
 * - `data.leaderboard`: `{ total_teams, top_teams, my_ranks }` live rankings payload
 * - `data.hallOfFame`: past season `#1` champions (`HallOfFameEntry[]`)
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies, parent, url }) {
	await parent();
	const session = locals.session;
	/** @type {import('$lib/types.js').GlobalStats[]} */
	let globalStats = [];
	/** @type {import('$lib/types.js').GlobalLeaderboardPayload} */
	let leaderboard = { total_teams: 0, top_teams: [], my_ranks: [] };
	/** @type {import('$lib/types.js').HallOfFameEntry[]} */
	let hallOfFame = [];
	/** @type {string | null} */
	let loadError = null;

	try {
		const res = await api.getGlobalStats(
			session?.access_token ?? null,
			session?.refresh_token ?? null,
		);
		globalStats = res.global_stats || [];
		leaderboard = res.leaderboard || { total_teams: 0, top_teams: [], my_ranks: [] };
		hallOfFame = res.hall_of_fame || [];
	} catch (err) {
		const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
		if (status === 401 && session?.access_token) {
			clearSessionCookies(cookies, url.protocol === 'https:');
			throw redirect(302, '/login?session_expired=1');
		}
		globalStats = [];
		leaderboard = { total_teams: 0, top_teams: [], my_ranks: [] };
		hallOfFame = [];
		loadError = err instanceof Error ? err.message : 'Failed to load global stats.';
	}

	return { globalStats, leaderboard, hallOfFame, loadError };
}
