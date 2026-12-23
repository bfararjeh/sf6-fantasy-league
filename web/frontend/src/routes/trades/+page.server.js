import * as api from '$lib/server/api.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const session = locals.session;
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

	if (session?.access_token) {
		try {
			bundle = await api.getTradesBundle(session.access_token, session.refresh_token);
		} catch {
			// handled by UI
		}
	}

	return bundle;
}
