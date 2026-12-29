import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import {
	clearActiveLeagueCookie,
	clearSessionCookies,
	readActiveLeagueCookie,
	setActiveLeagueCookie,
} from '$lib/server/session.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Root layout loader providing:
 * - `data.session`: `{ user_id, username, access_token } | null`
 * - `data.systemState`: `{ banner_message, season, updated_at }`
 * - `data.leagues`: `{ league_id, league_name, league_owner, locked, draft_complete }[]`
 * - `data.activeLeagueId`: resolved league UUID cookie (`string | null`)
 *
 * @type {import('./$types').LayoutServerLoad}
 */
export async function load({ locals, cookies, url }) {
	const session = locals.session;

	/** @type {import('$lib/types.js').SystemState} */
	let systemState = {
		banner_message: null,
		season: 14,
		phase: 'active',
		season_end_at: null,
		next_season_at: null,
		available_seasons: [14],
		updated_at: null,
	};
	/** @type {import('$lib/types.js').LeagueSummary[]} */
	let leagues = [];
	/** @type {string | null} */
	let activeLeagueId = null;

	const statePromise = api.getSystemState(
		session?.access_token ?? null,
		session?.refresh_token ?? null,
	);
	const leaguesPromise = session?.access_token
		? api.getMyLeagues(session.access_token, session.refresh_token)
		: Promise.resolve(null);

	const [stateRes, leaguesRes] = await Promise.allSettled([statePromise, leaguesPromise]);
	if (stateRes.status === 'fulfilled') {
		systemState = stateRes.value;
	}
	if (leaguesRes.status === 'fulfilled' && leaguesRes.value) {
		leagues = leaguesRes.value.leagues || [];
		const rawUrlLid = url.searchParams.get('league_id')?.trim() || '';
		const validUrlLid =
			UUID_REGEX.test(rawUrlLid) && leagues.some((l) => l.league_id === rawUrlLid)
				? rawUrlLid
				: null;
		const cookieLid = readActiveLeagueCookie(cookies);
		const validCookieLid =
			cookieLid && leagues.some((l) => l.league_id === cookieLid) ? cookieLid : null;

		activeLeagueId = validUrlLid || validCookieLid || leagues[0]?.league_id || null;
		if (activeLeagueId && activeLeagueId !== cookieLid) {
			setActiveLeagueCookie(cookies, activeLeagueId, url.protocol === 'https:');
		} else if (!activeLeagueId && cookieLid) {
			clearActiveLeagueCookie(cookies);
		}
	} else if (leaguesRes.status === 'rejected') {
		const err = leaguesRes.reason;
		const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
		if (status === 401) {
			clearSessionCookies(cookies, url.protocol === 'https:');
			throw redirect(302, '/login?session_expired=1');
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
