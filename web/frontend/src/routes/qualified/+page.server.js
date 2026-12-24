import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/qualified` loader providing:
 * - `data.players`: full pro player list (`PlayerRow[]`, filtered by `p.qualified` in UI)
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').PlayerRow[]} */
	let players = [];
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			const res = await api.getPlayers(session.access_token, session.refresh_token);
			players = res.players || [];
		} catch (err) {
			const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
			if (status === 401) {
				clearSessionCookies(cookies);
				throw redirect(302, '/login');
			}
			players = [];
			loadError = err instanceof Error ? err.message : 'Failed to load qualified players.';
		}
	}

	return { players, loadError };
}
