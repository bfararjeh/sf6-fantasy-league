import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/players` loader providing:
 * - `data.players`: full pro player pool (`{ name, region, cum_points, qualified }[]`)
 * - `data.owners`: active league ownership map (`Record<player_name, manager_name>`)
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies, parent, url }) {
	const session = locals.session;
	const { activeLeagueId: leagueId } = await parent();
	/** @type {import('$lib/types.js').PlayerRow[]} */
	let players = [];
	/** @type {Record<string, string>} */
	let owners = {};
	/** @type {string | null} */
	let loadError = null;

	try {
		const res = await api.getPlayers(
			session?.access_token ?? null,
			session?.refresh_token ?? null,
			leagueId,
		);
		players = res.players || [];
		owners = res.owners || {};
	} catch (err) {
		const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
		if (status === 401 && session?.access_token) {
			clearSessionCookies(cookies, url.protocol === 'https:');
			throw redirect(302, '/login?session_expired=1');
		}
		players = [];
		owners = {};
		loadError = err instanceof Error ? err.message : 'Failed to load players.';
	}

	return { players, owners, loadError };
}
