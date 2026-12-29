import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies, setActiveLeagueCookie } from '$lib/server/session.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `/league/leaderboards/[leagueId]` loader providing:
 * - `data.leagueId`: league UUID from route params
 * - `data.standings`: league teams + active/former player breakdowns (`StandingEntry[]`)
 * - `data.analytics`: season race lines, event MVPs, team MVPs, and completed trades (`LeagueAnalyticsPayload | null`)
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies, params, parent, url }) {
	const session = locals.session;
	const leagueId = params.leagueId;
	const { leagues, activeLeagueId } = await parent();

	/** @type {import('$lib/types.js').StandingEntry[]} */
	let standings = [];
	/** @type {import('$lib/types.js').LeagueAnalyticsPayload | null} */
	let analytics = null;
	/** @type {string | null} */
	let loadError = null;

	if (!UUID_REGEX.test(leagueId)) {
		loadError = 'Invalid league ID.';
	} else if (leagues.length > 0 && !leagues.some((l) => l.league_id === leagueId)) {
		loadError = 'League not found or you are not a member of this league.';
	} else if (session?.access_token) {
		if (leagueId !== activeLeagueId && leagues.some((l) => l.league_id === leagueId)) {
			setActiveLeagueCookie(cookies, leagueId, url.protocol === 'https:');
		}

		try {
			const res = await api.getLeagueStats(session.access_token, session.refresh_token, leagueId);
			const resolvedAnalytics = res.analytics ?? null;
			if (resolvedAnalytics?.league_id && resolvedAnalytics.league_id !== leagueId) {
				loadError = 'League not found or you are not a member of this league.';
			} else {
				standings = res.standings || [];
				analytics = resolvedAnalytics;
			}
		} catch (err) {
			const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
			if (status === 401) {
				clearSessionCookies(cookies, url.protocol === 'https:');
				throw redirect(302, '/login?session_expired=1');
			}
			loadError = err instanceof Error ? err.message : 'Failed to load leaderboards.';
		}
	}

	return { leagueId, standings, analytics, loadError };
}
