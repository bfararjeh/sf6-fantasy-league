import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/leaderboards` loader providing:
 * - `data.standings`: active league teams + active/former player breakdowns (`StandingEntry[]`)
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies, parent }) {
	const session = locals.session;
	const { activeLeagueId: leagueId } = await parent();
	/** @type {import('$lib/types.js').StandingEntry[]} */
	let standings = [];
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			const res = await api.getLeaderboards(session.access_token, session.refresh_token, leagueId);
			standings = res.standings || [];
		} catch (err) {
			const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
			if (status === 401) {
				clearSessionCookies(cookies);
				throw redirect(302, '/login');
			}
			standings = [];
			loadError = err instanceof Error ? err.message : 'Failed to load leaderboards.';
		}
	}

	return { standings, loadError };
}
