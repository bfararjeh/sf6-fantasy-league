// @ts-nocheck
import * as api from "$lib/server/api.js";

export async function load({ locals }) {
	const session = locals.session;
	let leagueBundle = { league: null, team: null, history: [], chat: [] };
	let players = [];

	if (session?.access_token) {
		try {
			const [lRes, pRes] = await Promise.all([
				api.getLeagueBundle(session.access_token, session.refresh_token),
				api.getPlayers(session.access_token, session.refresh_token),
			]);
			leagueBundle = lRes;
			players = pRes.players || [];
		} catch {
			// handled by UI
		}
	}

	return {
		...leagueBundle,
		players,
	};
}
