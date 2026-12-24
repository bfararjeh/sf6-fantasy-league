import * as api from '$lib/server/api.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').PlayerRow[]} */
	let players = [];
	/** @type {Record<string, string>} */
	let owners = {};
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			const res = await api.getPlayers(session.access_token, session.refresh_token);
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
