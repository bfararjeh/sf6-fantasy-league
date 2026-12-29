import { redirect } from '@sveltejs/kit';
import * as api from '$lib/server/api.js';
import { clearSessionCookies } from '$lib/server/session.js';

/**
 * `/events` loader providing:
 * - `data.events`: CPT season events with `image_url` (`EventRow[]`)
 * - `data.selectedSeason`: resolved displayed season number
 * - `data.availableSeasons`: descending list of seasons with schedule data
 * - `data.loadError`: error string or `null`
 *
 * @type {import('./$types').PageServerLoad}
 */
export async function load({ locals, cookies, parent, url }) {
	const { systemState } = await parent();
	const session = locals.session;
	const currentSeason = Number(systemState?.season) || 14;
	const rawSeason = Number(url.searchParams.get('season'));
	const requestedSeason = Number.isInteger(rawSeason) && rawSeason > 0 ? rawSeason : currentSeason;

	/** @type {import('$lib/types.js').EventRow[]} */
	let events = [];
	let selectedSeason = requestedSeason;
	let availableSeasons = systemState?.available_seasons || [currentSeason];
	/** @type {string | null} */
	let loadError = null;

	try {
		const res = await api.getEvents(
			session?.access_token ?? null,
			session?.refresh_token ?? null,
			requestedSeason,
		);
		events = res.events || [];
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
		events = [];
		loadError = err instanceof Error ? err.message : 'Failed to load events.';
	}

	return { events, selectedSeason, availableSeasons, loadError };
}
