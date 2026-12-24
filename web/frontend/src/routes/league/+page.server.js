import * as api from '$lib/server/api.js';
import { readActiveLeagueCookie } from '$lib/server/session.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, cookies, url }) {
	const session = locals.session;
	const leagueId = url.searchParams.get('league_id') || readActiveLeagueCookie(cookies);
	/** @type {{ league: import('$lib/types.js').LeagueInfo | null, team: import('$lib/types.js').TeamInfo | null, history: import('$lib/types.js').FeedEntry[], chat: import('$lib/types.js').FeedEntry[], taken_players: string[], draft_board?: import('$lib/types.js').DraftBoardEntry[], leagues?: import('$lib/types.js').LeagueSummary[] }} */
	let leagueBundle = {
		league: null,
		team: null,
		history: [],
		chat: [],
		taken_players: [],
		draft_board: [],
	};
	/** @type {import('$lib/types.js').PlayerRow[]} */
	let players = [];
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			const [lRes, pRes] = await Promise.all([
				api.getLeagueBundle(session.access_token, session.refresh_token, leagueId),
				api.getPlayers(session.access_token, session.refresh_token, leagueId),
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
