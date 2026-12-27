import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/home` dashboard loader providing:
 * - `data.leagues`: all user leagues with team name, active players, and rank (`LeagueOverviewEntry[]`)
 * - `data.active_league_id`: active league UUID or `null`
 * - `data.event_status`: `'live' | 'upcoming' | 'season_over'`
 * - `data.next_event`: current/next `EventRow` or `null`
 * - `data.last_event`: latest completed `EventRow` + Top 16 standings or `null`
 * - `data.trade_window_status`: `'active' | 'upcoming' | 'none'`
 * - `data.active_trade_window`: active `TradeWindow` or `null`
 * - `data.next_trade_window`: upcoming `TradeWindow` or `null`
 * - `data.top_worldwide`: top 3 global leaderboard payload (`GlobalLeaderboardPayload`)
 * - `data.notifications`: live pending action items (`HomeNotification[]`)
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies, parent, url }) {
	await parent();
	const session = locals.session;
	/** @type {import('$lib/types.js').HomeBundlePayload} */
	const fallback = {
		leagues: [],
		active_league_id: null,
		event_status: 'season_over',
		next_event: null,
		last_event: null,
		trade_window_status: 'none',
		active_trade_window: null,
		next_trade_window: null,
		top_worldwide: { total_teams: 0, top_teams: [], my_ranks: [] },
		notifications: [],
	};

	if (!session?.access_token) {
		return { ...fallback, loadError: null };
	}

	try {
		const res = await api.getHomeBundle(session.access_token, session.refresh_token);
		return {
			leagues: res.leagues || [],
			active_league_id: res.active_league_id ?? null,
			event_status: res.event_status || 'season_over',
			next_event: res.next_event ?? null,
			last_event: res.last_event ?? null,
			trade_window_status: res.trade_window_status || 'none',
			active_trade_window: res.active_trade_window ?? null,
			next_trade_window: res.next_trade_window ?? null,
			top_worldwide: res.top_worldwide || { total_teams: 0, top_teams: [], my_ranks: [] },
			notifications: res.notifications || [],
			loadError: null,
		};
	} catch (err) {
		const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
		if (status === 401) {
			clearSessionCookies(cookies, url.protocol === 'https:');
			throw redirect(302, '/login?session_expired=1');
		}
		return {
			...fallback,
			loadError: err instanceof Error ? err.message : 'Failed to load home dashboard.',
		};
	}
}
