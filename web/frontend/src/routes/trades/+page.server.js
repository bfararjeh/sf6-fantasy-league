import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/trades` loader providing:
 * - `data.in_league` / `data.draft_complete`: booleans gating trade UI
 * - `data.standings`: league teams & rosters (`StandingEntry[]`)
 * - `data.windows`: scheduled trade windows (`{ id, start_date, end_date }[]`)
 * - `data.history`: completed league trades (`TradeRow[]`)
 * - `data.requests`: open incoming/outgoing U2U trade offers (`TradeRequest[]`)
 * - `data.pool_players`: unclaimed free agents (`PlayerRow[]`)
 * - `data.leagueId`: resolved active league UUID
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies, parent, url }) {
	const session = locals.session;
	const { activeLeagueId: leagueId } = await parent();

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
			const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
			if (status === 401) {
				clearSessionCookies(cookies, url.protocol === 'https:');
				throw redirect(302, '/login?session_expired=1');
			}
			loadError = err instanceof Error ? err.message : 'Failed to load trades data.';
		}
	}

	return {
		...bundle,
		leagueId,
		loadError,
	};
}
