import assert from 'node:assert/strict';
import test from 'node:test';
import {
	computeRankPoints,
	matchPlayers,
	parsePlayerInput,
	stripSponsorPrefix,
} from '../lib/fuzzyMatcher.js';
import { buildEventTimestamps } from '../services/eventHandler.js';
import {
	createPlayer,
	createTradeWindow,
	publishSystemState,
} from '../services/adminToolsHandler.js';
import { submitScores } from '../services/scoreHandler.js';
import { createAdminApp, isAllowedLocalHost, isAllowedOrigin } from '../server.js';

test('stripSponsorPrefix removes common FGC team tags', () => {
	assert.equal(stripSponsorPrefix('REJECT | AngryBird'), 'AngryBird');
	assert.equal(stripSponsorPrefix('DFM/Itabashi Zangief'), 'Itabashi Zangief');
	assert.equal(stripSponsorPrefix('[ZETA] Tokido'), 'Tokido');
	assert.equal(stripSponsorPrefix('MenaRD'), 'MenaRD');
});

test('parsePlayerInput parses lines and strips leading placement numbers', () => {
	const parsed = parsePlayerInput('1. REJECT | AngryBird\n2) MenaRD\n\n3 - Punk\n4. 801 Strider');
	assert.deepEqual(parsed, ['REJECT | AngryBird', 'MenaRD', 'Punk', '801 Strider']);
});

test('computeRankPoints maps placement to nearest lower/equal tier cutoff', () => {
	/** @type {Record<string, number>} */
	const dist = { 1: 1000, 2: 700, 3: 500, 5: 350, 9: 200 };
	assert.deepEqual(computeRankPoints(1, dist), { applicableRank: 1, points: 1000 });
	assert.deepEqual(computeRankPoints(4, dist), { applicableRank: 3, points: 500 });
	assert.deepEqual(computeRankPoints(7, dist), { applicableRank: 5, points: 350 });
	assert.deepEqual(computeRankPoints(12, dist, 16), { applicableRank: 9, points: 200 });
	assert.deepEqual(computeRankPoints(17, dist, 16), { applicableRank: 17, points: 0 });
});

test('matchPlayers distinguishes exact, fuzzy, and new players', () => {
	const dbPlayers = [
		{ name: 'AngryBird', region: 'EMEA', cum_points: 1000 },
		{ name: 'MenaRD', region: 'NA', cum_points: 900 },
		{ name: 'XiaoHai', region: 'APAC', cum_points: 850 },
	];
	/** @type {Record<string, number>} */
	const dist = { 1: 400, 2: 250, 3: 150, 5: 80 };

	const results = matchPlayers(['REJECT | AngryBird', 'Xiao Hai', 'BrandNewKid'], dbPlayers, dist);
	assert.equal(results[0].status, 'exact');
	assert.equal(results[0].matchedName, 'AngryBird');
	assert.equal(results[0].points, 400);

	assert.equal(results[1].status, 'fuzzy');
	assert.equal(results[1].matchedName, 'XiaoHai');
	assert.equal(results[1].points, 250);

	assert.equal(results[2].status, 'new');
	assert.equal(results[2].matchedName, 'BrandNewKid');
	assert.equal(results[2].points, 150);
});

test('buildEventTimestamps supports DD-MM-YYYY and YYYY-MM-DD with offset', () => {
	const res = buildEventTimestamps('15-05-2026', '17-05-2026', '+09:00');
	assert.deepEqual(res, {
		startWeekend: '2026-05-15T00:00:00+09:00',
		endDate: '2026-05-17T23:59:59+09:00',
	});
	assert.throws(() => buildEventTimestamps('2026-05-18', '2026-05-16', '+00:00'));
});

test('localhost and origin security helpers reject non-local hosts and origins', async () => {
	assert.equal(isAllowedLocalHost('127.0.0.1:3002'), true);
	assert.equal(isAllowedLocalHost('localhost:3002'), true);
	assert.equal(isAllowedLocalHost('evil.example:3002'), false);

	assert.equal(isAllowedOrigin('http://127.0.0.1:3002'), true);
	assert.equal(isAllowedOrigin('http://localhost:3002'), true);
	assert.equal(isAllowedOrigin('https://evil.example'), false);

	const unconfiguredApp = createAdminApp(() => {
		throw new Error('stub missing key');
	});
	const unconfiguredServer = unconfiguredApp.listen(0, '127.0.0.1');
	await new Promise((resolve) => unconfiguredServer.once('listening', resolve));
	const unconfiguredAddress = unconfiguredServer.address();
	const unconfiguredPort =
		typeof unconfiguredAddress === 'object' && unconfiguredAddress ? unconfiguredAddress.port : 0;

	try {
		const healthRes = await fetch(`http://127.0.0.1:${unconfiguredPort}/api/health`);
		assert.equal(healthRes.status, 503);

		const uiRes = await fetch(`http://127.0.0.1:${unconfiguredPort}/`);
		assert.equal(uiRes.status, 503);

		const badOriginRes = await fetch(`http://127.0.0.1:${unconfiguredPort}/api/scores/preview`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Origin: 'https://evil.example',
			},
			body: JSON.stringify({ eventId: 1, rawText: 'Tokido' }),
		});
		assert.equal(badOriginRes.status, 403);
	} finally {
		unconfiguredServer.close();
	}

	const configuredApp = createAdminApp(
		() =>
			/** @type {import('@supabase/supabase-js').SupabaseClient} */ (/** @type {unknown} */ ({})),
	);
	const configuredServer = configuredApp.listen(0, '127.0.0.1');
	await new Promise((resolve) => configuredServer.once('listening', resolve));
	const configuredAddress = configuredServer.address();
	const configuredPort =
		typeof configuredAddress === 'object' && configuredAddress ? configuredAddress.port : 0;

	try {
		const okRes = await fetch(`http://127.0.0.1:${configuredPort}/api/health`);
		assert.equal(okRes.status, 200);
	} finally {
		configuredServer.close();
	}
});

test('adminToolsHandler validates inputs before touching Supabase', async () => {
	const dummyClient = /** @type {import('@supabase/supabase-js').SupabaseClient} */ (
		/** @type {unknown} */ ({})
	);

	await assert.rejects(
		() => createPlayer(dummyClient, { name: '', region: 'Japan' }),
		/Player name/,
	);
	await assert.rejects(
		() => createTradeWindow(dummyClient, { startDate: '2026-06-10', endDate: '2026-06-08' }),
		/End date/,
	);
	await assert.rejects(() => publishSystemState(dummyClient, { season: 0 }), /Season/);
});

test('submitScores delegates atomically to submit_event_scores RPC', async () => {
	const eventUuid = '55555555-5555-5555-5555-555555555555';
	/** @type {{ name: string, params: unknown }[]} */
	const rpcCalls = [];
	const mockClient = /** @type {import('@supabase/supabase-js').SupabaseClient} */ (
		/** @type {unknown} */ ({
			/** @param {string} table */
			from: (table) => {
				const chain = {
					select: () => chain,
					eq: () => chain,
					limit: () => chain,
					order: async () =>
						table === 'players'
							? { data: [{ name: 'Tokido' }, { name: 'Punk' }], error: null }
							: { data: [], error: null },
					maybeSingle: async () => {
						if (table === 'events') {
							return {
								data: { id: eventUuid, name: 'EVO 2026', tier: 1, complete: false },
								error: null,
							};
						}
						if (table === 'distributions') {
							return { data: { dist: { 1: 1000, 2: 700 } }, error: null };
						}
						return { data: null, error: null };
					},
					/** @param {(v: { data: unknown[], error: null }) => void} resolve */
					then: (resolve) => resolve({ data: [], error: null }),
				};
				return chain;
			},
			/** @param {string} name @param {unknown} params */
			rpc: async (name, params) => {
				rpcCalls.push({ name, params });
				return { data: 2, error: null };
			},
		})
	);

	const res = await submitScores(mockClient, {
		eventId: eventUuid,
		entries: [
			{ player: 'Tokido', placement: 1 },
			{ player: 'Punk', placement: 2 },
		],
	});

	assert.equal(res.insertedCount, 2);
	assert.deepEqual(rpcCalls, [
		{
			name: 'submit_event_scores',
			params: {
				p_event_id: eventUuid,
				p_rows: [
					{ player: 'Tokido', rank: 1, points: 1000 },
					{ player: 'Punk', rank: 2, points: 700 },
				],
				p_publish_banner: false,
			},
		},
	]);
});
