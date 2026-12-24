import * as api from '$lib/server/api.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const session = locals.session;
	/** @type {{ league: import('$lib/types.js').LeagueInfo | null, team: import('$lib/types.js').TeamInfo | null, history: import('$lib/types.js').FeedEntry[], chat: import('$lib/types.js').FeedEntry[], taken_players: string[] }} */
	let leagueBundle = { league: null, team: null, history: [], chat: [], taken_players: [] };
	/** @type {import('$lib/types.js').PlayerRow[]} */
	let players = [];
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			const [lRes, pRes] = await Promise.all([
				api.getLeagueBundle(session.access_token, session.refresh_token),
				api.getPlayers(session.access_token, session.refresh_token),
			]);
			leagueBundle = lRes;
			players = pRes.players || [];
		} catch (err) {
			loadError = err instanceof Error ? err.message : 'Failed to load league data.';
		}
	}

	return {
		...leagueBundle,
		players,
		loadError,
	};
}
