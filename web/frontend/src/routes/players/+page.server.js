import * as api from '$lib/server/api.js';
import { readActiveLeagueCookie } from '$lib/server/session.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, cookies, url }) {
	const session = locals.session;
	const leagueId = url.searchParams.get('league_id') || readActiveLeagueCookie(cookies);
	/** @type {import('$lib/types.js').PlayerRow[]} */
	let players = [];
	/** @type {Record<string, string>} */
	let owners = {};
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			const res = await api.getPlayers(session.access_token, session.refresh_token, leagueId);
			players = res.players || [];
			owners = res.owners || {};
		} catch (err) {
			players = [];
			owners = {};
			loadError = err instanceof Error ? err.message : 'Failed to load players.';
		}
	}

	return { players, owners, loadError };
}
