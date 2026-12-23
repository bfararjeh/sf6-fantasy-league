import * as api from '$lib/server/api.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').PlayerRow[]} */
	let players = [];
	/** @type {Record<string, string>} */
	let owners = {};

	if (session?.access_token) {
		try {
			const res = await api.getPlayers(session.access_token, session.refresh_token);
			players = res.players || [];
			owners = res.owners || {};
		} catch {
			players = [];
			owners = {};
		}
	}

	return { players, owners };
}
