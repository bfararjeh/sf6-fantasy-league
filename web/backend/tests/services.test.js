import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';

import { SignupService } from '../services/signupService.js';
import { BaseService } from '../services/baseService.js';
import { TtlCache } from '../services/ttlCache.js';
import { LeagueService } from '../services/leagueService.js';
import { TeamService } from '../services/teamService.js';
import { TradeService } from '../services/tradeService.js';
import { LeaderboardService } from '../services/leaderboardService.js';
import { EventService } from '../services/eventService.js';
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
 * @returns {BaseService & { _updates: { table: string, payload: unknown }[], _inserts: { table: string, payload: unknown }[], _rpcs: { name: string, params: unknown }[], _getUploadedAvatar: () => { fileName: string, buf: Buffer, opts: unknown } | null }}
 */
function makeMockBase({ userId = 'u1', leagueId = 'l1', teamId = 't1', tables = {} } = {}) {
	/** @type {{ table: string, payload: unknown }[]} */
	const updates = [];
	/** @type {{ table: string, payload: unknown }[]} */
	const inserts = [];
	/** @type {{ name: string, params: unknown }[]} */
	const rpcs = [];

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
			/** @param {string} expr */
			or: (expr) => {
				const clauses = expr.split(',').map((c) => c.trim().split('.'));
				filters.push((row) =>
					clauses.some(([col, op, val]) => (op === 'eq' ? String(row[col]) === val : false)),
				);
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
		/** @param {string} name @param {unknown} [params] */
		rpc: async (name, params) => {
			rpcs.push({ name, params });
			return { data: null, error: null };
		},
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
		/** @type {BaseService & { _updates: { table: string, payload: unknown }[], _inserts: { table: string, payload: unknown }[], _rpcs: { name: string, params: unknown }[], _getUploadedAvatar: () => { fileName: string, buf: Buffer, opts: unknown } | null }} */ (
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
	base._rpcs = rpcs;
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
	assert.deepEqual(baseInLeague._rpcs[0], {
		name: 'set_forfeit',
		params: { p_forfeit: 'Buy everyone lunch' },
	});

	await assert.rejects(() => lsIn.sendChatMessage('hello <script>', 'u1'), /illegal characters/);
	assert.equal(await lsIn.sendChatMessage('Good luck everyone!', 'Alice'), true);
	await assert.rejects(() => lsIn.sendChatMessage('Second fast msg', 'Alice'), /Please wait/);
});

test('TeamService delegates draft picks to pick_player RPC and validates empty names', async () => {
	const base = makeMockBase({ userId: 'u3', leagueId: 'l1', teamId: 't3' });
	const ts = new TeamService(base);

	await assert.rejects(() => ts.pickPlayer(''), /must be provided/);
	assert.equal(await ts.pickPlayer('MenaRD'), true);
	assert.deepEqual(base._rpcs[0], {
		name: 'pick_player',
		params: { p_player_name: 'MenaRD' },
	});
});

test('TradeService.createPlayerRequest rejects self-trades and delegates to create_player_request RPC', async () => {
	const uidA = '11111111-1111-1111-1111-111111111111';
	const uidB = '22222222-2222-2222-2222-222222222222';
	const base = makeMockBase({ userId: uidA, leagueId: 'l1', teamId: 't1' });
	const trades = new TradeService(base);

	await assert.rejects(
		() => trades.createPlayerRequest(uidA, uidA, 'Tokido', 'Punk'),
		/trade with yourself/,
	);
	assert.equal(await trades.createPlayerRequest(uidA, uidB, 'Tokido', 'Punk'), true);
	assert.deepEqual(base._rpcs[0], {
		name: 'create_player_request',
		params: {
			p_receiver_id: uidB,
			p_initiator_player: 'Tokido',
			p_receiver_player: 'Punk',
		},
	});
});

test('LeaderboardService.getLeaguemateStandings includes 0-pick teams and sums active + former points', async () => {
	const base = makeMockBase({
		leagueId: 'l1',
		tables: {
			teams: [
				{
					league_id: 'l1',
					team_id: 't1',
					team_name: 'Alpha',
					league: { league_name: 'FGC' },
					owner: { manager_name: 'Alice', user_id: 'u1' },
					roster: [
						{
							team_id: 't1',
							player_name: 'Tokido',
							points: 50,
							joined_at: '2026-03-01',
							left_at: null,
						},
						{
							team_id: 't1',
							player_name: 'Punk',
							points: 30,
							joined_at: '2026-03-01',
							left_at: '2026-04-01',
						},
					],
				},
				{
					league_id: 'l1',
					team_id: 't2',
					team_name: 'EmptySquad',
					league: { league_name: 'FGC' },
					owner: { manager_name: 'Bob', user_id: 'u2' },
					roster: [],
				},
			],
		},
	});

	const lb = new LeaderboardService(base);
	const standings = await lb.getLeaguemateStandings();
	assert.equal(standings.length, 2);
	assert.equal(standings[0].total_points, 80);
	assert.equal(standings[1].team_name, 'EmptySquad');
	assert.equal(standings[1].total_points, 0);
	assert.deepEqual(standings[1].players, []);
});

test('TeamService.getFullTeamInfo sums both active and former player points', async () => {
	const base = makeMockBase({
		leagueId: 'l1',
		teamId: 't1',
		tables: {
			teams: [
				{
					team_id: 't1',
					team_name: 'Alpha',
					team_players: [
						{
							player_name: 'Tokido',
							points: 45,
							players: { region: 'Japan' },
							joined_at: '2026-03-01',
							left_at: null,
						},
						{
							player_name: 'Punk',
							points: 25,
							players: { region: 'United States' },
							joined_at: '2026-03-01',
							left_at: '2026-04-01',
						},
					],
				},
			],
		},
	});

	const ts = new TeamService(base);
	const info = await ts.getFullTeamInfo();
	assert.equal(info.players.length, 1);
	assert.equal(info.inactive_players.length, 1);
	assert.equal(info.total_points, 70);
});

test('TradeService.getOpenRequests returns empty when no window is active and scopes to activeWindowId', async () => {
	const base = makeMockBase({
		tables: {
			trade_requests: [
				{ request_id: 'r1', trade_window_id: 1, initiator_id: 'u1', receiver_id: 'u2' },
				{ request_id: 'r2', trade_window_id: 2, initiator_id: 'u1', receiver_id: 'u2' },
			],
		},
	});

	const trades = new TradeService(base);
	assert.deepEqual(await trades.getOpenRequests('u1', null), []);

	const scoped = await trades.getOpenRequests('u1', 2);
	assert.equal(scoped.length, 1);
	assert.equal(scoped[0].request_id, 'r2');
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

test('EventService.getEventStandings preserves ranks beyond 32 when fewer than 64 rows exist', async () => {
	const scoreHistory = Array.from({ length: 48 }, (_, i) => ({
		event: 10,
		player: `Player${i + 1}`,
		rank: i + 1,
		points: Math.max(1, 50 - i),
	}));
	const base = makeMockBase({
		tables: {
			events: [{ id: 10, complete: true }],
			score_history: scoreHistory,
		},
	});

	const es = new EventService(base);
	const standings = await es.getEventStandings(10);
	assert.equal(standings.length, 48);
	assert.equal(standings[47].rank, 48);
});

test('EventService.getUserEventScores matches Postgres update_team_points tenure bounds', async () => {
	const startWeekend = '2026-05-01T12:00:00Z';
	const base = makeMockBase({
		leagueId: 'l1',
		teamId: 't1',
		tables: {
			leagues: [{ league_id: 'l1', draft_complete: true }],
			events: [{ id: 10, complete: true, start_weekend: startWeekend }],
			team_players: [
				{
					team_id: 't1',
					player_name: 'JoinedBefore',
					joined_at: '2026-04-01T00:00:00Z',
					left_at: null,
				},
				{
					team_id: 't1',
					player_name: 'JoinedExact',
					joined_at: startWeekend,
					left_at: null,
				},
				{
					team_id: 't1',
					player_name: 'LeftExact',
					joined_at: '2026-04-01T00:00:00Z',
					left_at: startWeekend,
				},
				{
					team_id: 't1',
					player_name: 'LeftBefore',
					joined_at: '2026-04-01T00:00:00Z',
					left_at: '2026-04-15T00:00:00Z',
				},
			],
			score_history: [
				{ event: 10, player: 'JoinedBefore', rank: 1, points: 100 },
				{ event: 10, player: 'JoinedExact', rank: 2, points: 80 },
				{ event: 10, player: 'LeftExact', rank: 3, points: 60 },
				{ event: 10, player: 'LeftBefore', rank: 4, points: 40 },
			],
		},
	});

	const es = new EventService(base);
	const scores = await es.getUserEventScores('t1', 10);
	assert.ok(scores);
	assert.deepEqual(
		scores.map((s) => s.player),
		['JoinedBefore', 'LeftExact'],
	);
	assert.equal(scores[0].points, 100);
	assert.equal(scores[1].points, 60);
});
