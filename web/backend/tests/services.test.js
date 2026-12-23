import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';

import { SignupService } from '../services/signupService.js';
import { BaseService } from '../services/baseService.js';
import { TtlCache } from '../services/ttlCache.js';
import { LeagueService } from '../services/leagueService.js';
import { TeamService } from '../services/teamService.js';
import { getSupabaseClient } from '../db/supabaseClient.js';
import { createApp } from '../server.js';

/**
 * Builds an in-memory mock BaseService + PostgREST query builder for unit tests.
 *
 * @param {Object} [opts]
 * @param {string} [opts.userId]
 * @param {string | null} [opts.leagueId]
 * @param {string | null} [opts.teamId]
 * @param {Record<string, Record<string, unknown>[]>} [opts.tables]
 * @returns {BaseService & { _updates: { table: string, payload: unknown }[], _inserts: { table: string, payload: unknown }[], _getUploadedAvatar: () => { fileName: string, buf: Buffer, opts: unknown } | null }}
 */
function makeMockBase({ userId = 'u1', leagueId = 'l1', teamId = 't1', tables = {} } = {}) {
	/** @type {{ table: string, payload: unknown }[]} */
	const updates = [];
	/** @type {{ table: string, payload: unknown }[]} */
	const inserts = [];

	/**
	 * @param {string} tableName
	 */
	function makeBuilder(tableName) {
		/** @type {((row: Record<string, unknown>) => boolean)[]} */
		const filters = [];
		let singleMode = false;
		/** @type {unknown} */
		let pendingInsert = null;
		/** @type {unknown} */
		let pendingUpdate = null;

		const api = {
			select: () => api,
			/** @param {string} col @param {unknown} val */
			eq: (col, val) => {
				filters.push((row) => row[col] === val);
				return api;
			},
			/** @param {string} col @param {unknown} val */
			is: (col, val) => {
				filters.push((row) => row[col] === val);
				return api;
			},
			/** @param {string} col @param {unknown[]} vals */
			in: (col, vals) => {
				filters.push((row) => vals.includes(row[col]));
				return api;
			},
			order: () => api,
			limit: () => api,
			single: () => {
				singleMode = true;
				return api;
			},
			/** @param {unknown} payload */
			insert: (payload) => {
				pendingInsert = payload;
				inserts.push({ table: tableName, payload });
				return api;
			},
			/** @param {unknown} payload */
			update: (payload) => {
				pendingUpdate = payload;
				updates.push({ table: tableName, payload });
				return api;
			},
			delete: () => api,
			/**
			 * @param {(value: { data: unknown, error: null }) => unknown} resolve
			 * @param {(reason?: unknown) => unknown} [reject]
			 */
			then: (resolve, reject) => {
				try {
					if (pendingInsert) {
						return resolve({ data: [pendingInsert], error: null });
					}
					if (pendingUpdate) {
						return resolve({ data: [pendingUpdate], error: null });
					}
					const rows = (tables[tableName] || []).filter((r) => filters.every((f) => f(r)));
					return resolve({
						data: singleMode ? rows[0] || null : rows,
						error: null,
					});
				} catch (err) {
					return reject ? reject(err) : Promise.reject(err);
				}
			},
		};
		return api;
	}

	/** @type {{ fileName: string, buf: Buffer, opts: unknown } | null} */
	let uploadedAvatar = null;
	const supabase = {
		/** @param {string} name */
		from: (name) => makeBuilder(name),
		storage: {
			from: () => ({
				/** @param {string} fileName @param {Buffer} buf @param {unknown} opts */
				upload: async (fileName, buf, opts) => {
					uploadedAvatar = { fileName, buf, opts };
					return { error: null };
				},
			}),
		},
	};

	const base =
		/** @type {BaseService & { _updates: { table: string, payload: unknown }[], _inserts: { table: string, payload: unknown }[], _getUploadedAvatar: () => { fileName: string, buf: Buffer, opts: unknown } | null }} */ (
			new BaseService(
				/** @type {import('../types.js').SupabaseClient} */ (/** @type {unknown} */ (supabase)),
				userId,
				'tok',
				'ref',
			)
		);
	base.getMyLeague = async () => leagueId;
	base.getMyTeam = async () => teamId;
	base._updates = updates;
	base._inserts = inserts;
	base._getUploadedAvatar = () => uploadedAvatar;
	return base;
}

test('SignupService validation rejects invalid inputs', async () => {
	const signup = new SignupService();
	await assert.rejects(() => signup.signup('a@b.com', 'short', 'validUser'), /at least 8/);
	await assert.rejects(() => signup.signup('a@b.com', 'password123', 'a'), /between 2 and 16/);
	await assert.rejects(() => signup.signup('a@b.com', 'password123', 'bad user!'), /only include/);
});

test('LeagueService validation enforces league name, forfeit, and chat rules', async () => {
	const base = makeMockBase({
		leagueId: null,
		teamId: null,
	});
	const ls = new LeagueService(base);

	await assert.rejects(() => ls.createThenJoinLeague('abc'), /between 4 and 24/);
	await assert.rejects(() => ls.createThenJoinLeague('bad name'), /only include/);

	const baseInLeague = makeMockBase({
		userId: 'u1',
		leagueId: 'l1',
		tables: {
			leagues: [{ league_id: 'l1', league_owner: 'u1', locked: false }],
		},
	});
	const lsIn = new LeagueService(baseInLeague);
	await assert.rejects(() => lsIn.setForfeit('abc'), /between 4 and 64/);
	await assert.rejects(() => lsIn.setForfeit('bad@forfeit'), /only include/);
	assert.equal(await lsIn.setForfeit('Buy everyone lunch'), true);

	await assert.rejects(() => lsIn.sendChatMessage('hello <script>', 'u1'), /illegal characters/);
	assert.equal(await lsIn.sendChatMessage('Good luck everyone!', 'Alice'), true);
	await assert.rejects(() => lsIn.sendChatMessage('Second fast msg', 'Alice'), /Please wait/);
});

test('TeamService snake draft logic advances turns, bounces, and completes draft', async () => {
	// 3 managers: u1 -> u2 -> u3 -> u3 -> ...
	const baseBounce = makeMockBase({
		userId: 'u3',
		leagueId: 'l1',
		teamId: 't3',
		tables: {
			leagues: [
				{
					league_id: 'l1',
					draft_order: ['u1', 'u2', 'u3'],
					pick_turn: 'u3',
					pick_direction: 1,
					locked: true,
					draft_complete: false,
				},
			],
			players: [{ name: 'MenaRD' }],
			team_players: [],
		},
	});
	const tsBounce = new TeamService(baseBounce);
	await tsBounce.pickPlayer('MenaRD');
	assert.deepEqual(baseBounce._updates[0].payload, {
		pick_turn: 'u3',
		pick_direction: -1,
	});

	// Final pick of round 5 (teamPlayerCount === 4, direction bounces to -1) marks draft_complete
	const baseComplete = makeMockBase({
		userId: 'u3',
		leagueId: 'l1',
		teamId: 't3',
		tables: {
			leagues: [
				{
					league_id: 'l1',
					draft_order: ['u1', 'u2', 'u3'],
					pick_turn: 'u3',
					pick_direction: 1,
					locked: true,
					draft_complete: false,
				},
			],
			players: [{ name: 'Punk' }],
			team_players: [
				{ league_id: 'l1', team_id: 't3', player_name: 'P1', left_at: null },
				{ league_id: 'l1', team_id: 't3', player_name: 'P2', left_at: null },
				{ league_id: 'l1', team_id: 't3', player_name: 'P3', left_at: null },
				{ league_id: 'l1', team_id: 't3', player_name: 'P4', left_at: null },
			],
		},
	});
	const tsComplete = new TeamService(baseComplete);
	await tsComplete.pickPlayer('Punk');
	assert.equal(
		baseComplete._updates.some(
			(u) => /** @type {{ draft_complete?: boolean }} */ (u.payload).draft_complete === true,
		),
		true,
	);
});

test('BaseService.assignAvatar rejects non-square images and compresses square images to WebP <= 200KB', async () => {
	const base = makeMockBase({ userId: 'user-123' });

	const rectPng = await sharp({
		create: { width: 200, height: 100, channels: 3, background: { r: 255, g: 0, b: 0 } },
	})
		.png()
		.toBuffer();

	await assert.rejects(() => base.assignAvatar(rectPng), /1:1 aspect ratio/);

	const squarePng = await sharp({
		create: { width: 256, height: 256, channels: 3, background: { r: 16, g: 25, b: 77 } },
	})
		.png()
		.toBuffer();

	await base.assignAvatar(squarePng);
	const uploaded = base._getUploadedAvatar();
	assert.ok(uploaded);
	assert.equal(uploaded.fileName, 'user-123.webp');
	assert.ok(uploaded.buf.length <= 200 * 1024);
});

test('Express app health endpoint and auth guard work correctly', async () => {
	const app = createApp();
	const server = app.listen(0);
	const address = server.address();
	const port = typeof address === 'object' && address ? address.port : 0;

	try {
		const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
		assert.equal(healthRes.status, 200);
		const healthBody = /** @type {{ ok: boolean }} */ (await healthRes.json());
		assert.equal(healthBody.ok, true);

		const leagueRes = await fetch(`http://127.0.0.1:${port}/api/league`);
		assert.equal(leagueRes.status, 401);
		const leagueBody = /** @type {{ error: string }} */ (await leagueRes.json());
		assert.equal(leagueBody.error, 'Unauthorized');
	} finally {
		server.close();
	}
});

test('getSupabaseClient exposes Supabase JS v2 .from() query builder', () => {
	const client = getSupabaseClient();
	assert.equal(typeof client.from, 'function');
	assert.equal(
		/** @type {{ table?: unknown }} */ (/** @type {unknown} */ (client)).table,
		undefined,
	);
});

test('TtlCache caches fresh values, skips duplicate fetches, and expires old entries', async () => {
	const cache = new TtlCache();
	let fetchCount = 0;

	const first = await cache.getOrFetch('players', 1000, async () => {
		fetchCount += 1;
		return ['Tokido', 'MenaRD'];
	});
	const second = await cache.getOrFetch('players', 1000, async () => {
		fetchCount += 1;
		return ['Different'];
	});

	assert.deepEqual(first, ['Tokido', 'MenaRD']);
	assert.deepEqual(second, ['Tokido', 'MenaRD']);
	assert.equal(fetchCount, 1);

	// Setting TTL to 0ms expires immediately on the next get
	cache.set('expired', 'old', 0);
	assert.equal(cache.get('expired'), null);
});

test('BaseService.getMyLeague memoizes duplicate lookups per request until invalidated', async () => {
	let queryCount = 0;
	let currentLeague = 'league-1';

	const mockSupabase = {
		from: () => ({
			select: () => ({
				eq: async () => {
					queryCount += 1;
					return { data: [{ league_id: currentLeague }], error: null };
				},
			}),
		}),
	};

	const base = new BaseService(
		/** @type {import('../types.js').SupabaseClient} */ (/** @type {unknown} */ (mockSupabase)),
		'user-1',
		'tok',
	);
	assert.equal(await base.getMyLeague(), 'league-1');
	assert.equal(await base.getMyLeague(), 'league-1');
	assert.equal(queryCount, 1);

	// After invalidating request cache, a new DB lookup runs
	currentLeague = 'league-2';
	base.invalidateRequestCache();
	assert.equal(await base.getMyLeague(), 'league-2');
	assert.equal(queryCount, 2);
});
