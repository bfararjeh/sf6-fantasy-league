// @ts-nocheck
import * as api from "$lib/server/api.js";

export async function load({ locals }) {
	const session = locals.session;
	let bundle = {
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
