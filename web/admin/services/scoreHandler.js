import { computeRankPoints, matchPlayers, parsePlayerInput } from '../lib/fuzzyMatcher.js';

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<import('../lib/fuzzyMatcher.js').DbPlayerInput[]>}
 */
export async function listPlayers(client) {
	const { data, error } = await client
		.from('players')
		.select('name, region, cum_points, qualified')
		.order('name', { ascending: true });

	if (error) throw new Error(error.message);
	return data ?? [];
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {number | string | undefined} eventId
 * @returns {Promise<{ event: { id: number, name: string, tier: number, complete: boolean }, alreadyScored: boolean, tierDist: Record<string, number> }>}
 */
async function getEventAndDistribution(client, eventId) {
	const id = Number(eventId);
	if (!Number.isInteger(id) || id <= 0) {
		throw new Error('Valid eventId is required.');
	}

	const { data: eventRow, error: eventErr } = await client
		.from('events')
		.select('id, name, tier, complete')
		.eq('id', id)
		.maybeSingle();

	if (eventErr) throw new Error(eventErr.message);
	if (!eventRow) {
		throw new Error(`Event ${id} not found.`);
	}

	const { data: existingScores, error: histErr } = await client
		.from('score_history')
		.select('id')
		.eq('event', id)
		.limit(1);

	if (histErr) throw new Error(histErr.message);
	const alreadyScored = (existingScores ?? []).length > 0;

	const { data: distRow, error: distErr } = await client
		.from('distributions')
		.select('dist')
		.eq('tier', eventRow.tier)
		.maybeSingle();

	if (distErr) throw new Error(distErr.message);
	if (!distRow) {
		throw new Error(`Distribution for tier ${eventRow.tier} not found.`);
	}

	return {
		event: eventRow,
		alreadyScored,
		tierDist: distRow.dist,
	};
}

/**
 * Parses pasted player lines and returns 1-for-1 fuzzy matches with tier points previewed.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ eventId?: number | string, rawText?: string }} params
 * @returns {Promise<{ event: { id: number, name: string, tier: number, complete: boolean }, alreadyScored: boolean, totalInput: number, matches: import('../lib/fuzzyMatcher.js').PlayerMatchRow[] }>}
 */
export async function previewScores(client, { eventId, rawText }) {
	const parsedNames = parsePlayerInput(rawText);
	if (parsedNames.length === 0) {
		throw new Error('Paste at least one player name (one per line).');
	}

	const { event, alreadyScored, tierDist } = await getEventAndDistribution(client, eventId);
	const dbPlayers = await listPlayers(client);
	const matches = matchPlayers(parsedNames, dbPlayers, tierDist);

	return {
		event,
		alreadyScored,
		totalInput: parsedNames.length,
		matches,
	};
}

/**
 * Inserts confirmed event scores into score_history, triggers master_update(), and marks the event complete.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ eventId?: number | string, entries?: { player?: string, placement?: number }[] }} params
 * @returns {Promise<{ eventId: number, eventName: string, insertedCount: number, rows: { player: string, event: number, rank: number, points: number }[] }>}
 */
export async function submitScores(client, { eventId, entries }) {
	if (!Array.isArray(entries) || entries.length === 0) {
		throw new Error('No player entries to submit.');
	}

	const { event, alreadyScored, tierDist } = await getEventAndDistribution(client, eventId);
	if (alreadyScored) {
		throw new Error(
			`Event "${event.name}" (id ${event.id}) already has rows in score_history. Aborting to prevent duplicates.`,
		);
	}

	const cleanedEntries = entries.map((entry, idx) => {
		const player = String(entry?.player ?? '').trim();
		const placement = Number(entry?.placement ?? idx + 1);
		if (!player) {
			throw new Error(`Row #${idx + 1} has an empty player name.`);
		}
		if (!Number.isInteger(placement) || placement <= 0) {
			throw new Error(`Row #${idx + 1} has an invalid placement.`);
		}
		return { player, placement };
	});

	// Guard against duplicate confirmed player names in the same event submission
	const seen = new Set();
	for (const item of cleanedEntries) {
		const key = item.player.toLowerCase();
		if (seen.has(key)) {
			throw new Error(`Duplicate player "${item.player}" in submission list.`);
		}
		seen.add(key);
	}

	const rowsToInsert = cleanedEntries.map(({ player, placement }) => {
		const { applicableRank, points } = computeRankPoints(placement, tierDist);
		return {
			player,
			event: event.id,
			rank: applicableRank,
			points,
		};
	});

	const { error: insertErr } = await client.from('score_history').insert(rowsToInsert);
	if (insertErr) throw new Error(`score_history insert failed: ${insertErr.message}`);

	const { error: rpcErr } = await client.rpc('master_update');
	if (rpcErr) throw new Error(`master_update RPC failed: ${rpcErr.message}`);

	const { error: updateErr } = await client
		.from('events')
		.update({ complete: true })
		.eq('id', event.id);

	if (updateErr) throw new Error(`Failed marking event complete: ${updateErr.message}`);

	return {
		eventId: event.id,
		eventName: event.name,
		insertedCount: rowsToInsert.length,
		rows: rowsToInsert,
	};
}
