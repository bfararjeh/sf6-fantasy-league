import * as api from '$lib/server/api.js';
import { readActiveLeagueCookie } from '$lib/server/session.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, cookies, url }) {
	const session = locals.session;
	const leagueId = url.searchParams.get('league_id') || readActiveLeagueCookie(cookies);
	/** @type {{ in_league: boolean, draft_complete: boolean, standings: import('$lib/types.js').StandingEntry[], windows: import('$lib/types.js').TradeWindow[], history: import('$lib/types.js').TradeRow[], requests: import('$lib/types.js').TradeRequest[], pool_players: import('$lib/types.js').PlayerRow[] }} */
	let bundle = {
		in_league: false,
		draft_complete: false,
		standings: [],
		windows: [],
		history: [],
		requests: [],
		pool_players: [],
	};
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			bundle = await api.getTradesBundle(session.access_token, session.refresh_token, leagueId);
		} catch (err) {
			loadError = err instanceof Error ? err.message : 'Failed to load trades data.';
		}
	}

	return {
		...bundle,
		loadError,
	};
}
