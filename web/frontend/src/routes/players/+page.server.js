import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/players` loader providing:
 * - `data.players`: pro player pool (`{ name, region, cum_points, qualified }[]`)
 * - `data.owners`: active league ownership map (`Record<player_name, manager_name>`)
 * - `data.selectedSeason`: resolved displayed season number
 * - `data.availableSeasons`: descending list of seasons available to view
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies, parent, url }) {
	const session = locals.session;
	const { activeLeagueId: leagueId, systemState } = await parent();
	const currentSeason = Number(systemState?.season) || 14;
	const rawSeason = Number(url.searchParams.get('season'));
	const requestedSeason = Number.isInteger(rawSeason) && rawSeason > 0 ? rawSeason : currentSeason;

	/** @type {import('$lib/types.js').PlayerRow[]} */
	let players = [];
	/** @type {Record<string, string>} */
	let owners = {};
	let selectedSeason = requestedSeason;
	let availableSeasons = systemState?.available_seasons || [currentSeason];
	/** @type {string | null} */
	let loadError = null;

	try {
		const res = await api.getPlayers(
			session?.access_token ?? null,
			session?.refresh_token ?? null,
			leagueId,
			requestedSeason,
		);
		players = res.players || [];
		owners = res.owners || {};
		if (typeof res.season === 'number') selectedSeason = res.season;
		if (Array.isArray(res.available_seasons) && res.available_seasons.length > 0) {
			availableSeasons = res.available_seasons;
		}
	} catch (err) {
		const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 0;
		if (status === 401 && session?.access_token) {
			clearSessionCookies(cookies, url.protocol === 'https:');
			throw redirect(302, '/login?session_expired=1');
		}
		players = [];
		owners = {};
		loadError = err instanceof Error ? err.message : 'Failed to load players.';
	}

	return { players, owners, selectedSeason, availableSeasons, loadError };
}
