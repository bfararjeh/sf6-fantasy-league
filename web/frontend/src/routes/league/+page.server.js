import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/league` loader providing:
 * - `data.league`: active league info + `draft_order_user_ids` + `leaguemates` (`null` if not in a league)
 * - `data.team`: user's team + active/inactive players + total points (`null` if no team yet)
 * - `data.history` / `data.chat`: feed entries (`{ created_at, message, sender? }[]`)
 * - `data.taken_players`: drafted player names (`string[]`)
 * - `data.draft_board`: per-manager live draft picks (`DraftBoardEntry[]`)
 * - `data.standings`: league standings (`StandingEntry[]`)
 * - `data.players`: full pro player pool during live draft (`PlayerRow[]`)
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies, parent, url }) {
	const session = locals.session;
	const { activeLeagueId: leagueId } = await parent();

	/** @type {{ league: import('$lib/types.js').LeagueInfo | null, team: import('$lib/types.js').TeamInfo | null, history: import('$lib/types.js').FeedEntry[], chat: import('$lib/types.js').FeedEntry[], taken_players: string[], draft_board?: import('$lib/types.js').DraftBoardEntry[], standings?: import('$lib/types.js').StandingEntry[], leagues?: import('$lib/types.js').LeagueSummary[], players?: import('$lib/types.js').PlayerRow[] }} */
	let leagueBundle = {
		league: null,
		team: null,
		history: [],
		chat: [],
		taken_players: [],
		draft_board: [],
		standings: [],
		players: [],
	};
	/** @type {import('$lib/types.js').PlayerRow[]} */
	let players = [];
	/** @type {string | null} */
	let loadError = null;

	if (session?.access_token) {
		try {
			leagueBundle = await api.getLeagueBundle(
				session.access_token,
				session.refresh_token,
				leagueId,
			);
			players = leagueBundle.players || [];
		} catch (err) {
			const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
			if (status === 401) {
				clearSessionCookies(cookies, url.protocol === 'https:');
				throw redirect(302, '/login?session_expired=1');
			}
			loadError = err instanceof Error ? err.message : 'Failed to load league data.';
		}
	}

	return {
		...leagueBundle,
		players,
		loadError,
	};
}
