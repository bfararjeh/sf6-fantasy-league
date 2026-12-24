import { buildEventTimestamps } from './eventHandler.js';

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

	const { data: regionRow, error: regionErr } = await client
		.from('regions')
		.select('region_name')
		.eq('region_name', trimmedRegion)
		.maybeSingle();

	if (regionErr) throw new Error(regionErr.message);
	if (!regionRow) {
		throw new Error(`Region "${trimmedRegion}" does not exist.`);
	}

	const escapedName = trimmedName.replace(/[\\%_]/g, '\\$&');
	const { data: existing, error: existErr } = await client
		.from('players')
		.select('name')
		.ilike('name', escapedName)
		.limit(1);

	if (existErr) throw new Error(existErr.message);
	if ((existing ?? []).length > 0) {
		throw new Error(`Player "${existing?.[0]?.name || trimmedName}" already exists.`);
	}

	const { data, error } = await client
		.from('players')
		.insert({
			name: trimmedName,
			region: trimmedRegion,
			cum_points: 0,
			qualified: Boolean(qualified),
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
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<{ banner_message: string | null, season: number, updated_at: string } | null>}
 */
export async function getLatestSystemState(client) {
	const { data, error } = await client
		.from('system_state')
		.select('banner_message, season, updated_at')
		.order('updated_at', { ascending: false })
		.limit(1)
		.maybeSingle();

	if (error) throw new Error(error.message);
	return data;
}

/**
 * Appends a new `system_state` row updating the global top banner and/or active season.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ bannerMessage?: string | null, season?: number | string }} params
 * @returns {Promise<{ banner_message: string | null, season: number, updated_at: string }>}
 */
export async function publishSystemState(client, { bannerMessage, season }) {
	const numericSeason = Number(season);
	if (!Number.isInteger(numericSeason) || numericSeason <= 0) {
		throw new Error('Season must be a positive integer.');
	}
	const trimmedBanner = String(bannerMessage ?? '').trim() || null;

	const { data, error } = await client
		.from('system_state')
		.insert({
			banner_message: trimmedBanner,
			season: numericSeason,
			version: '2.0.0',
			min_version: '2.0.0',
		})
		.select('banner_message, season, updated_at')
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
 * Archives the #1 global champion into `hall_of_fame`, clears completed season leagues/scores,
 * resets events and player points, and increments `system_state.season`.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ confirmation?: string }} [params]
 * @returns {Promise<{ archived_season: number, new_season: number, champion: Record<string, unknown> | null }>}
 */
export async function startNewSeason(client, { confirmation } = {}) {
	if (String(confirmation ?? '').trim() !== 'NEW SEASON') {
		throw new Error('Confirmation text must match "NEW SEASON" exactly.');
	}

	const { data, error } = await client.rpc('start_new_season');
	if (error) throw new Error(`start_new_season failed: ${error.message}`);
	return /** @type {{ archived_season: number, new_season: number, champion: Record<string, unknown> | null }} */ (
		data
	);
}
