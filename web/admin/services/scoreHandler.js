import {
	computeRankPoints,
	inferMaxPlacement,
	matchPlayers,
	parsePlayerInput,
	TIER_MAX_PLACEMENT,
} from '../lib/fuzzyMatcher.js';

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
 * @returns {Promise<{ event: { id: number, name: string, tier: number, complete: boolean }, alreadyScored: boolean, totalInput: number, tierDist: Record<string, number>, maxPlacement: number | null, matches: import('../lib/fuzzyMatcher.js').PlayerMatchRow[] }>}
 */
export async function previewScores(client, { eventId, rawText }) {
	const parsedNames = parsePlayerInput(rawText);
	if (parsedNames.length === 0) {
		throw new Error('Paste at least one player name (one per line).');
	}

	const { event, alreadyScored, tierDist } = await getEventAndDistribution(client, eventId);
	const maxPlacement = TIER_MAX_PLACEMENT[event.tier] ?? inferMaxPlacement(tierDist, event.tier);
	const dbPlayers = await listPlayers(client);
	const matches = matchPlayers(parsedNames, dbPlayers, tierDist, 0.65, maxPlacement);

	return {
		event,
		alreadyScored,
		totalInput: parsedNames.length,
		tierDist,
		maxPlacement,
		matches,
	};
}

/**
 * Atomically submits confirmed event scores via submit_event_scores RPC (and optionally publishes a live banner).
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ eventId?: number | string, entries?: { player?: string, placement?: number }[], publishBanner?: boolean }} params
 * @returns {Promise<{ eventId: number, eventName: string, insertedCount: number, skippedOutOfCutCount: number, bannerPublished: boolean, rows: { player: string, event: number, rank: number, points: number }[] }>}
 */
export async function submitScores(client, { eventId, entries, publishBanner = false }) {
	if (!Array.isArray(entries) || entries.length === 0) {
		throw new Error('No player entries to submit.');
	}

	const { event, alreadyScored, tierDist } = await getEventAndDistribution(client, eventId);
	if (alreadyScored) {
		throw new Error(
			`Event "${event.name}" (id ${event.id}) already has rows in score_history. Aborting to prevent duplicates.`,
		);
	}

	const dbPlayers = await listPlayers(client);
	const canonicalMap = new Map(dbPlayers.map((p) => [p.name.toLowerCase(), p.name]));

	const cleanedEntries = entries.map((entry, idx) => {
		const rawPlayer = String(entry?.player ?? '').trim();
		const placement = Number(entry?.placement ?? idx + 1);
		if (!rawPlayer) {
			throw new Error(`Row #${idx + 1} has an empty player name.`);
		}
		if (!Number.isInteger(placement) || placement <= 0) {
			throw new Error(`Row #${idx + 1} has an invalid placement.`);
		}
		// Canonicalize case against players.name so score_history always matches teams/players FKs & joins.
		const player = canonicalMap.get(rawPlayer.toLowerCase()) || rawPlayer;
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

	const maxPlacement = TIER_MAX_PLACEMENT[event.tier] ?? inferMaxPlacement(tierDist, event.tier);
	const computedRows = cleanedEntries.map(({ player, placement }) => {
		const { applicableRank, points } = computeRankPoints(placement, tierDist, maxPlacement);
		return {
			player,
			event: event.id,
			rank: applicableRank,
			points,
		};
	});

	const rowsToInsert = computedRows.filter((row) => row.points > 0);
	const skippedOutOfCutCount = computedRows.length - rowsToInsert.length;
	if (rowsToInsert.length === 0) {
		throw new Error('No scoring rows remain within this tier cutoff.');
	}

	const rpcRows = rowsToInsert.map(({ player, rank, points }) => ({ player, rank, points }));
	const { error: rpcErr } = await client.rpc('submit_event_scores', {
		p_event_id: event.id,
		p_rows: rpcRows,
	});
	if (rpcErr) throw new Error(`submit_event_scores RPC failed: ${rpcErr.message}`);

	let bannerPublished = false;
	if (publishBanner) {
		const { data: latestState } = await client
			.from('system_state')
			.select('season')
			.order('updated_at', { ascending: false })
			.limit(1)
			.maybeSingle();

		const { error: bannerErr } = await client.from('system_state').insert({
			banner_message: `Scores are now live for ${event.name}!`,
			season: typeof latestState?.season === 'number' ? latestState.season : 13,
			version: '2.0.0',
			min_version: '2.0.0',
		});
		if (bannerErr) {
			throw new Error(`Scores saved, but banner publish failed: ${bannerErr.message}`);
		}
		bannerPublished = true;
	}

	return {
		eventId: event.id,
		eventName: event.name,
		insertedCount: rowsToInsert.length,
		skippedOutOfCutCount,
		bannerPublished,
		rows: rowsToInsert,
	};
}
