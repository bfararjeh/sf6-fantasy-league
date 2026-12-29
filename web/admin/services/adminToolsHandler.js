import { buildEventTimestamps } from './eventHandler.js';
import { listPlayers } from './scoreHandler.js';

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<string[]>}
 */
export async function listRegions(client) {
	const { data, error } = await client
		.from('regions')
		.select('region_name')
		.order('region_name', { ascending: true });

	if (error) throw new Error(error.message);
	return (data ?? []).map((r) => r.region_name);
}

/**
 * Adds a new pro player to the global pool after validating their region and uniqueness.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ name?: string, region?: string, qualified?: boolean }} params
 * @returns {Promise<{ name: string, region: string, cum_points: number, qualified: boolean }>}
 */
export async function createPlayer(client, { name, region, qualified = false }) {
	const trimmedName = String(name ?? '').trim();
	const trimmedRegion = String(region ?? '').trim();
	if (!trimmedName) {
		throw new Error('Player name is required.');
	}
	if (!trimmedRegion) {
		throw new Error('Region is required.');
	}
	if (typeof qualified !== 'boolean') {
		throw new Error('Qualified must be a boolean.');
	}

	const { data: regionRow, error: regionErr } = await client
		.from('regions')
		.select('region_name')
		.eq('region_name', trimmedRegion)
		.maybeSingle();

	if (regionErr) throw new Error(regionErr.message);
	if (!regionRow) {
		throw new Error(`Region "${trimmedRegion}" does not exist.`);
	}

	const existingPlayers = await listPlayers(client);
	const duplicate = existingPlayers.find((p) => p.name.toLowerCase() === trimmedName.toLowerCase());
	if (duplicate) {
		throw new Error(`Player "${duplicate.name}" already exists.`);
	}

	const { data, error } = await client
		.from('players')
		.insert({
			name: trimmedName,
			region: trimmedRegion,
			cum_points: 0,
			qualified,
		})
		.select('name, region, cum_points, qualified')
		.single();

	if (error) throw new Error(error.message);
	return data;
}

/**
 * Toggles a player's Capcom Cup qualification badge.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ name?: string, qualified?: boolean }} params
 * @returns {Promise<{ name: string, region: string, cum_points: number, qualified: boolean }>}
 */
export async function setPlayerQualified(client, { name, qualified }) {
	const trimmedName = String(name ?? '').trim();
	if (!trimmedName) {
		throw new Error('Player name is required.');
	}
	if (typeof qualified !== 'boolean') {
		throw new Error('Qualified must be a boolean.');
	}

	const { data, error } = await client
		.from('players')
		.update({ qualified })
		.eq('name', trimmedName)
		.select('name, region, cum_points, qualified')
		.maybeSingle();

	if (error) throw new Error(error.message);
	if (!data) {
		throw new Error(`Player "${trimmedName}" not found.`);
	}
	return data;
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<{ id: number, start_date: string, end_date: string }[]>}
 */
export async function listTradeWindows(client) {
	const { data, error } = await client
		.from('trade_windows')
		.select('id, start_date, end_date')
		.order('start_date', { ascending: true });

	if (error) throw new Error(error.message);
	return data ?? [];
}

/**
 * Creates a new scheduled trade window using explicit start/end dates and UTC offset.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ startDate?: string, endDate?: string, utcOffset?: string }} params
 * @returns {Promise<{ id: number, start_date: string, end_date: string }>}
 */
export async function createTradeWindow(client, { startDate, endDate, utcOffset }) {
	const { startWeekend, endDate: parsedEndDate } = buildEventTimestamps(
		startDate || '',
		endDate || '',
		utcOffset,
	);

	const { data, error } = await client
		.from('trade_windows')
		.insert({
			start_date: startWeekend,
			end_date: parsedEndDate,
		})
		.select('id, start_date, end_date')
		.single();

	if (error) throw new Error(error.message);
	return data;
}

/**
 * Deletes an unreferenced trade window by ID.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {number | string} windowId
 * @returns {Promise<{ id: number }>}
 */
export async function deleteTradeWindow(client, windowId) {
	const id = Number(windowId);
	if (!Number.isInteger(id) || id <= 0) {
		throw new Error('Valid trade window ID is required.');
	}

	const { data, error } = await client
		.from('trade_windows')
		.delete()
		.eq('id', id)
		.select('id')
		.maybeSingle();

	if (error) throw new Error(error.message);
	if (!data) {
		throw new Error(`Trade window #${id} not found.`);
	}
	return data;
}

/**
 * Parses an optional ISO/datetime-local string into a canonical UTC ISO timestamp or `null`.
 *
 * @param {string | null | undefined} raw
 * @param {string} fieldLabel
 * @returns {string | null}
 */
function parseOptionalUtcTimestamp(raw, fieldLabel) {
	const trimmed = String(raw ?? '').trim();
	if (!trimmed) return null;
	// Interpret bare HTML datetime-local values ("YYYY-MM-DDTHH:mm" or "...:ss") as UTC.
	const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)
		? `${trimmed}Z`
		: trimmed;
	const ms = Date.parse(normalized);
	if (Number.isNaN(ms)) {
		throw new Error(`${fieldLabel} must be a valid ISO timestamp.`);
	}
	return new Date(ms).toISOString();
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<{ banner_message: string | null, season: number, phase: string, season_end_at: string | null, next_season_at: string | null, updated_at: string } | null>}
 */
export async function getLatestSystemState(client) {
	const { data, error } = await client
		.from('system_state')
		.select('banner_message, season, phase, season_end_at, next_season_at, updated_at')
		.order('updated_at', { ascending: false })
		.limit(1)
		.maybeSingle();

	if (error) throw new Error(error.message);
	return data;
}

/**
 * Appends a new `system_state` row updating the global top banner, season, phase, and target dates.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ bannerMessage?: string | null, season?: number | string, phase?: string, seasonEndAt?: string | null, nextSeasonAt?: string | null }} params
 * @returns {Promise<{ banner_message: string | null, season: number, phase: string, season_end_at: string | null, next_season_at: string | null, updated_at: string }>}
 */
export async function publishSystemState(
	client,
	{ bannerMessage, season, phase, seasonEndAt, nextSeasonAt },
) {
	const numericSeason = Number(season);
	if (!Number.isInteger(numericSeason) || numericSeason <= 0) {
		throw new Error('Season must be a positive integer.');
	}
	const trimmedBanner = String(bannerMessage ?? '').trim() || null;

	const current = await getLatestSystemState(client);
	const resolvedPhase =
		phase !== undefined ? String(phase).trim() : String(current?.phase || 'active');
	if (resolvedPhase !== 'active' && resolvedPhase !== 'post_season') {
		throw new Error('Phase must be "active" or "post_season".');
	}

	const resolvedSeasonEndAt =
		seasonEndAt !== undefined
			? parseOptionalUtcTimestamp(seasonEndAt, 'Season End')
			: (current?.season_end_at ?? null);
	const resolvedNextSeasonAt =
		nextSeasonAt !== undefined
			? parseOptionalUtcTimestamp(nextSeasonAt, 'Next Season')
			: (current?.next_season_at ?? null);

	const { data, error } = await client
		.from('system_state')
		.insert({
			banner_message: trimmedBanner,
			season: numericSeason,
			phase: resolvedPhase,
			season_end_at: resolvedSeasonEndAt,
			next_season_at: resolvedNextSeasonAt,
		})
		.select('banner_message, season, phase, season_end_at, next_season_at, updated_at')
		.single();

	if (error) throw new Error(error.message);
	return data;
}

/**
 * Recalculates cumulative player points and roster tenure points across all leagues.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<void>}
 */
export async function runMasterUpdate(client) {
	const { error } = await client.rpc('master_update');
	if (error) throw new Error(`master_update failed: ${error.message}`);
}

/**
 * Recomputes the public `global_stats` snapshot row immediately.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<void>}
 */
export async function runComputeGlobalStats(client) {
	const { error } = await client.rpc('compute_global_stats');
	if (error) throw new Error(`compute_global_stats failed: ${error.message}`);
}

/**
 * Transitions the active season to `post_season`, deletes unfinished leagues,
 * archives the #1 champion into `hall_of_fame`, and sets an optional countdown to next season.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ confirmation?: string, nextSeasonAt?: string | null, bannerMessage?: string | null }} [params]
 * @returns {Promise<{ season: number, phase: string, deleted_incomplete_leagues: number, champion: Record<string, unknown> | null, next_season_at: string | null }>}
 */
export async function enterPostSeason(client, { confirmation, nextSeasonAt, bannerMessage } = {}) {
	if (String(confirmation ?? '').trim() !== 'POST SEASON') {
		throw new Error('Confirmation text must match "POST SEASON" exactly.');
	}

	const parsedNext = parseOptionalUtcTimestamp(nextSeasonAt, 'Next Season');
	const trimmedBanner = String(bannerMessage ?? '').trim() || null;

	const { data, error } = await client.rpc('enter_post_season', {
		p_next_season_at: parsedNext,
		p_banner_message: trimmedBanner,
	});
	if (error) throw new Error(`enter_post_season failed: ${error.message}`);
	return /** @type {{ season: number, phase: string, deleted_incomplete_leagues: number, champion: Record<string, unknown> | null, next_season_at: string | null }} */ (
		data
	);
}

/**
 * Archives the #1 global champion into `hall_of_fame`, clears completed season leagues and trades
 * while preserving `events` and `score_history`, resets player points/qualifications,
 * and increments `system_state.season`.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ confirmation?: string, seasonEndAt?: string | null }} [params]
 * @returns {Promise<{ archived_season: number, new_season: number, champion: Record<string, unknown> | null, season_end_at: string | null }>}
 */
export async function startNewSeason(client, { confirmation, seasonEndAt } = {}) {
	if (String(confirmation ?? '').trim() !== 'NEW SEASON') {
		throw new Error('Confirmation text must match "NEW SEASON" exactly.');
	}

	const parsedEnd = parseOptionalUtcTimestamp(seasonEndAt, 'Season End');
	const { data, error } = await client.rpc('start_new_season', {
		p_season_end_at: parsedEnd,
	});
	if (error) throw new Error(`start_new_season failed: ${error.message}`);
	return /** @type {{ archived_season: number, new_season: number, champion: Record<string, unknown> | null, season_end_at: string | null }} */ (
		data
	);
}
