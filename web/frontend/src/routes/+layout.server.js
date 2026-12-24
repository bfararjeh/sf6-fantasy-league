import * as api from '$lib/server/api.js';
import { readActiveLeagueCookie, setActiveLeagueCookie } from '$lib/server/session.js';

/** @type {import('./$types').LayoutServerLoad} */
export async function load({ locals, cookies, url }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').SystemState} */
	let systemState = {
		banner_message: null,
		season: 13,
		updated_at: null,
	};
	/** @type {import('$lib/types.js').LeagueSummary[]} */
	let leagues = [];
	/** @type {string | null} */
	let activeLeagueId = null;

	if (session?.access_token) {
		const [stateRes, leaguesRes] = await Promise.allSettled([
			api.getSystemState(session.access_token, session.refresh_token),
			api.getMyLeagues(session.access_token, session.refresh_token),
		]);
		if (stateRes.status === 'fulfilled') {
			systemState = stateRes.value;
		}
		if (leaguesRes.status === 'fulfilled') {
			leagues = leaguesRes.value.leagues || [];
			const urlLid = url.searchParams.get('league_id')?.trim() || null;
			const validUrlLid = urlLid && leagues.some((l) => l.league_id === urlLid) ? urlLid : null;
			if (validUrlLid) {
				setActiveLeagueCookie(cookies, validUrlLid);
			}
			const cookieLid = readActiveLeagueCookie(cookies);
			activeLeagueId =
				validUrlLid ||
				(cookieLid && leagues.some((l) => l.league_id === cookieLid) ? cookieLid : null) ||
				leagues[0]?.league_id ||
				null;
		}
	}

	return {
		session: session
			? {
					user_id: session.user_id,
					username: session.username,
					access_token: session.access_token,
				}
			: null,
		systemState,
		leagues,
		activeLeagueId,
	};
}
