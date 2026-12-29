import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';

import { SignupService } from '../services/signupService.js';
import { BaseService } from '../services/baseService.js';
import { ImageCacheService } from '../services/imageCacheService.js';
import { TtlCache, globalCache } from '../services/ttlCache.js';
import { LeagueService } from '../services/leagueService.js';
import { TeamService } from '../services/teamService.js';
import { TradeService } from '../services/tradeService.js';
import { LeaderboardService } from '../services/leaderboardService.js';
import { EventService } from '../services/eventService.js';
import { getSupabaseClient } from '../db/supabaseClient.js';
import { createApp } from '../server.js';
import { AuthService } from '../services/authService.js';
import {
	evictUserTokens,
	extractRequestedLeagueId,
	getCachedTokenUserId,
	optionalAuth,
} from '../middleware/auth.js';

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
		let pendingDelete = false;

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
			delete: () => {
				pendingDelete = true;
				return api;
			},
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
					if (pendingDelete) {
						return resolve({ data: rows, error: null });
					}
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
	base.requireMyLeague = async () => {
		if (!leagueId) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('You are not currently in a league.');
			err.status = 400;
			throw err;
		}
		return leagueId;
	};
	base.getMyTeam = async () => teamId;
	base._updates = updates;
	base._inserts = inserts;
	base._rpcs = rpcs;
	base._getUploadedAvatar = () => uploadedAvatar;
	return base;
}

test('SignupService validation accepts hyphens and rejects invalid inputs', async () => {
	const signup = new SignupService();
	await assert.rejects(() => signup.signup('a@b.com', 'short', 'validUser'), /at least 8/);
	await assert.rejects(() => signup.signup('a@b.com', 'password123', 'a'), /between 2 and 16/);
	await assert.rejects(() => signup.signup('a@b.com', 'password123', 'bad user!'), /only include/);

	/** @type {string | null} */
	let sentName = null;
	signup.supabase = /** @type {import('@supabase/supabase-js').SupabaseClient} */ (
		/** @type {unknown} */ ({
			auth: {
				/** @param {{ options?: { data?: { manager_name?: string } } }} opts */
				signUp: async (opts) => {
					sentName = opts.options?.data?.manager_name ?? null;
					return { data: { user: { id: 'u1' } }, error: null };
				},
			},
		})
	);
	assert.equal(await signup.signup('a@b.com', 'password123', 'aj-fgc'), true);
	assert.equal(sentName, 'aj-fgc');
});

test('LeagueService validation allows spaces/punctuation, rejects invalid chars, and supports resetDraft', async () => {
	const base = makeMockBase({
		leagueId: null,
		teamId: null,
	});
	const ls = new LeagueService(base);

	await assert.rejects(() => ls.createThenJoinLeague('abc'), /between 4 and 24/);
	await assert.rejects(() => ls.createThenJoinLeague('bad@name'), /only include/);
	await ls.createThenJoinLeague('SF6 Boys');
	assert.deepEqual(base._rpcs[0], {
		name: 'create_league',
		params: { p_league_name: 'SF6 Boys' },
	});

	const baseInLeague = makeMockBase({
		userId: 'u1',
		leagueId: 'l1',
		tables: {
			leagues: [{ league_id: 'l1', league_owner: 'u1', locked: false }],
		},
	});
	const lsIn = new LeagueService(baseInLeague);
	await assert.rejects(() => lsIn.setForfeit('abc'), /between 4 and 64/);
	await assert.rejects(() => lsIn.setForfeit('bad@forfeit'), /unsupported characters/);
	assert.equal(await lsIn.setForfeit('Loser buys $20 lunch!'), true);
	assert.deepEqual(baseInLeague._rpcs[0], {
		name: 'set_forfeit',
		params: { p_league_id: 'l1', p_forfeit: 'Loser buys $20 lunch!' },
	});

	assert.equal(await lsIn.resetDraft(), true);
	assert.deepEqual(baseInLeague._rpcs[1], {
		name: 'reset_draft',
		params: { p_league_id: 'l1' },
	});

	await assert.rejects(() => lsIn.kickMember('bad-id'), /Invalid target/);
	const targetUid = '33333333-3333-3333-3333-333333333333';
	assert.equal(await lsIn.kickMember(targetUid), true);
	assert.deepEqual(baseInLeague._rpcs[2], {
		name: 'kick_member',
		params: { p_league_id: 'l1', p_target_user_id: targetUid },
	});

	await assert.rejects(() => lsIn.sendChatMessage('   ', 'u1'), /between 1 and 128/);
	await assert.rejects(() => lsIn.sendChatMessage('hello <script>', 'u1'), /illegal characters/);
	assert.equal(await lsIn.sendChatMessage('GGs 2-0! (FT5) :)', 'Alice'), true);
	await assert.rejects(() => lsIn.sendChatMessage('Second fast msg', 'Alice'), /Please wait/);
});

test('TeamService delegates createTeam and draft picks to RPCs and validates inputs', async () => {
	const base = makeMockBase({ userId: 'u3', leagueId: 'l1', teamId: 't3' });
	const ts = new TeamService(base);

	await assert.rejects(() => ts.createTeam('ab'), /between 4 and 24/);
	await assert.rejects(() => ts.createTeam('bad@team'), /only include/);
	await ts.createTeam('Team Tokido');
	assert.deepEqual(base._rpcs[0], {
		name: 'create_team',
		params: { p_league_id: 'l1', p_team_name: 'Team Tokido' },
	});

	await assert.rejects(() => ts.renameTeam('ab'), /between 4 and 24/);
	assert.equal(await ts.renameTeam('Team Punk'), true);
	assert.deepEqual(base._rpcs[1], {
		name: 'rename_team',
		params: { p_league_id: 'l1', p_team_name: 'Team Punk' },
	});

	await assert.rejects(() => ts.pickPlayer(''), /must be provided/);
	assert.equal(await ts.pickPlayer('MenaRD'), true);
	assert.deepEqual(base._rpcs[2], {
		name: 'pick_player',
		params: { p_league_id: 'l1', p_player_name: 'MenaRD' },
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
	await assert.rejects(
		() => trades.createPlayerRequest(uidA, uidB, 'Tokido', 'Punk', 'a'.repeat(121)),
		/120 characters/,
	);
	assert.equal(await trades.createPlayerRequest(uidA, uidB, 'Tokido', 'Punk', 'Fair swap?'), true);
	assert.deepEqual(base._rpcs[0], {
		name: 'create_player_request',
		params: {
			p_league_id: 'l1',
			p_receiver_id: uidB,
			p_initiator_player: 'Tokido',
			p_receiver_player: 'Punk',
			p_note: 'Fair swap?',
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

test('TradeService.getOpenRequests returns empty when no window is active and scopes to activeWindowId and leagueId', async () => {
	const base = makeMockBase({
		leagueId: 'l1',
		tables: {
			trade_requests: [
				{
					request_id: 'r1',
					league_id: 'l1',
					trade_window_id: 1,
					initiator_id: 'u1',
					receiver_id: 'u2',
				},
				{
					request_id: 'r2',
					league_id: 'l1',
					trade_window_id: 2,
					initiator_id: 'u1',
					receiver_id: 'u2',
				},
				{
					request_id: 'r3',
					league_id: 'l2',
					trade_window_id: 2,
					initiator_id: 'u1',
					receiver_id: 'u2',
				},
			],
		},
	});

	const trades = new TradeService(base);
	assert.deepEqual(await trades.getOpenRequests('u1', null), []);

	const scoped = await trades.getOpenRequests('u1', 2);
	assert.equal(scoped.length, 1);
	assert.equal(scoped[0].request_id, 'r2');
});

test('BaseService.assignAvatar center-crops non-square images and caps size at 512x512 WebP <= 200KB', async () => {
	const base = makeMockBase({ userId: 'user-123' });

	await assert.rejects(() => base.assignAvatar(Buffer.from('not-an-image')), /Invalid image file/);

	const rectPng = await sharp({
		create: { width: 200, height: 100, channels: 3, background: { r: 255, g: 0, b: 0 } },
	})
		.png()
		.toBuffer();

	await base.assignAvatar(rectPng);
	const rectUpload = base._getUploadedAvatar();
	assert.ok(rectUpload);
	assert.equal(rectUpload.fileName, 'user-123.webp');
	assert.ok(rectUpload.buf.length <= 200 * 1024);
	const rectMeta = await sharp(rectUpload.buf).metadata();
	assert.equal(rectMeta.width, 100);
	assert.equal(rectMeta.height, 100);

	const largePng = await sharp({
		create: { width: 800, height: 600, channels: 3, background: { r: 16, g: 25, b: 77 } },
	})
		.png()
		.toBuffer();

	const largeCompressed = await base.assignAvatar(largePng);
	const largeUpload = base._getUploadedAvatar();
	assert.ok(largeUpload);
	assert.deepEqual(largeUpload.opts, {
		contentType: 'image/webp',
		cacheControl: '60',
		upsert: true,
	});
	assert.deepEqual(largeCompressed, largeUpload.buf);
	assert.ok(largeUpload.buf.length <= 200 * 1024);
	const largeMeta = await sharp(largeUpload.buf).metadata();
	assert.equal(largeMeta.width, 512);
	assert.equal(largeMeta.height, 512);

	// ImageCacheService.put() serves the new bytes directly without hitting getImage()
	ImageCacheService.put('avatars', 'user-123.webp', largeCompressed, 'image/webp');
	base.getImage = async () => {
		throw new Error('Should not hit origin CDN after cache put');
	};
	const cached = await ImageCacheService.getImageWithCache(base, 'avatars', 'user-123.webp');
	assert.deepEqual(cached?.buffer, largeCompressed);
	ImageCacheService.invalidate('avatars', 'user-123.webp');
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
				eq: () => ({
					order: async () => {
						queryCount += 1;
						return {
							data: [
								{
									league_id: currentLeague,
									joined_at: '2026-03-01T00:00:00Z',
									league: {
										league_id: currentLeague,
										league_name: 'FGC',
										league_owner: 'user-1',
										locked: false,
										draft_complete: false,
									},
								},
							],
							error: null,
						};
					},
				}),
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

test('LeaderboardService.getLeaguePlayerOwners maps claimed league players and returns {} when not in a league', async () => {
	const noLeagueLb = new LeaderboardService(makeMockBase({ leagueId: null }));
	assert.deepEqual(await noLeagueLb.getLeaguePlayerOwners(), {});

	const base = makeMockBase({
		leagueId: 'l1',
		tables: {
			team_players: [
				{
					league_id: 'l1',
					player_name: 'Tokido',
					left_at: null,
					team: { owner: { manager_name: 'Alice' } },
				},
				{
					league_id: 'l1',
					player_name: 'Punk',
					left_at: '2026-04-01T00:00:00Z',
					team: { owner: { manager_name: 'Bob' } },
				},
			],
		},
	});
	const lb = new LeaderboardService(base);
	assert.deepEqual(await lb.getLeaguePlayerOwners(), { Tokido: 'Alice' });
});

test('EventService.getPlayerPointsTimeline scopes by events.season without date cutoffs', async () => {
	globalCache.delete('system_state');
	const base = makeMockBase({
		tables: {
			system_state: [{ season: 14 }],
			score_history: [
				{
					player: 'Tokido',
					rank: 1,
					points: 100,
					events: {
						id: 'e-s13',
						name: 'Season 13 Finale',
						start_weekend: '2027-03-14T00:00:00Z',
						season: 13,
					},
				},
				{
					player: 'Tokido',
					rank: 2,
					points: 80,
					events: {
						id: 'e-s14',
						name: 'Season 14 Opener',
						start_weekend: '2027-02-20T00:00:00Z',
						season: 14,
					},
				},
			],
		},
	});

	try {
		const es = new EventService(base);
		const currentTimeline = await es.getPlayerPointsTimeline('Tokido');
		assert.equal(currentTimeline.length, 1);
		assert.equal(currentTimeline[0].event_name, 'Season 14 Opener');
		assert.equal(currentTimeline[0].points_after, 80);

		const archivedTimeline = await es.getPlayerPointsTimeline('Tokido', null, null, 13);
		assert.equal(archivedTimeline.length, 1);
		assert.equal(archivedTimeline[0].event_name, 'Season 13 Finale');
		assert.equal(archivedTimeline[0].points_after, 100);
	} finally {
		globalCache.delete('system_state');
	}
});

test('EventService.getEvents scopes by season and builds direct Supabase Storage CDN URLs for valid .webp logos', async () => {
	globalCache.delete('system_state');
	globalCache.delete('events:s13');
	globalCache.delete('events:s14');
	const base = makeMockBase({
		tables: {
			system_state: [{ season: 14 }],
			events: [
				{
					id: 'e0',
					name: 'Capcom Cup XIII',
					season: 13,
					start_weekend: '2027-03-10T00:00:00Z',
					image: 'cc13.webp',
				},
				{
					id: 'e1',
					name: 'EVO',
					season: 14,
					start_weekend: '2027-08-01T00:00:00Z',
					image: 'evo.webp',
				},
				{
					id: 'e2',
					name: 'Missing',
					season: 14,
					start_weekend: '2027-07-01T00:00:00Z',
					image: null,
				},
			],
		},
	});
	base.supabase.storage = /** @type {import('../types.js').SupabaseClient['storage']} */ (
		/** @type {unknown} */ ({
			from: () => ({
				/** @param {string} name */
				getPublicUrl: (name) => ({
					data: {
						publicUrl: `https://example.supabase.co/storage/v1/object/public/events/${name}`,
					},
				}),
			}),
		})
	);

	try {
		const es = new EventService(base);
		const events = await es.getEvents();
		assert.equal(events.length, 2);
		assert.equal(events[0].image_url, '/images/event_placeholder.png');
		assert.equal(
			events[1].image_url,
			'https://example.supabase.co/storage/v1/object/public/events/evo.webp',
		);

		const s13 = await es.getEvents(13);
		assert.equal(s13.length, 1);
		assert.equal(s13[0].name, 'Capcom Cup XIII');
	} finally {
		globalCache.delete('system_state');
		globalCache.delete('events:s13');
		globalCache.delete('events:s14');
	}
});

test('TradeService rejectRequest and deleteRequest fail cleanly when the request no longer exists', async () => {
	const base = makeMockBase({
		userId: 'u2',
		tables: {
			trade_requests: [{ request_id: 'req-1', initiator_id: 'u1', receiver_id: 'u2' }],
		},
	});
	const trades = new TradeService(base);

	assert.equal(await trades.rejectRequest('req-1'), true);
	await assert.rejects(() => trades.rejectRequest('missing-id'), /no longer exists/);
	await assert.rejects(() => trades.deleteRequest('req-1'), /no longer exists/);
});

test('BaseService.getMyTeam scopes team lookup by active league_id and supports multi-league switching', async () => {
	const base = makeMockBase({
		userId: 'u1',
		leagueId: 'league-new',
		tables: {
			league_members: [
				{
					user_id: 'u1',
					league_id: 'league-new',
					joined_at: '2026-03-02T00:00:00Z',
					league: {
						league_id: 'league-new',
						league_name: 'New League',
						league_owner: 'u1',
						locked: false,
						draft_complete: false,
					},
				},
				{
					user_id: 'u1',
					league_id: 'league-old',
					joined_at: '2026-03-01T00:00:00Z',
					league: {
						league_id: 'league-old',
						league_name: 'Old League',
						league_owner: 'u1',
						locked: false,
						draft_complete: false,
					},
				},
			],
			teams: [
				{ team_id: 'team-old', team_owner: 'u1', league_id: 'league-old' },
				{ team_id: 'team-new', team_owner: 'u1', league_id: 'league-new' },
			],
		},
	});
	// Restore real getMyLeague/getMyTeam behavior with requestedLeagueId override
	const realBase = new BaseService(base.supabase, 'u1', 'tok', null, 'league-old');
	assert.equal(await realBase.getMyLeague(), 'league-old');
	assert.equal(await realBase.getMyTeam(), 'team-old');

	// Non-member UUID falls back to first joined league
	const fallbackBase = new BaseService(base.supabase, 'u1', 'tok', null, 'league-not-mine');
	assert.equal(await fallbackBase.getMyLeague(), 'league-new');
	assert.equal(await fallbackBase.getMyTeam(), 'team-new');
});

test('LeaderboardService.getLeagueAnalytics computes league race, event MVPs, and team MVPs', async () => {
	globalCache.delete('system_state');
	globalCache.delete('events:s14');
	const base = makeMockBase({
		leagueId: 'l1',
		tables: {
			system_state: [{ season: 14 }],
			events: [
				{
					id: 'e1',
					name: 'EVO',
					season: 14,
					start_weekend: '2026-05-01T00:00:00Z',
					tier: 1,
					complete: true,
				},
				{
					id: 'e2',
					name: 'CEO',
					season: 14,
					start_weekend: '2026-06-01T00:00:00Z',
					tier: 2,
					complete: true,
				},
			],
			teams: [
				{
					league_id: 'l1',
					team_id: 't1',
					team_name: 'Alpha',
					owner: { user_id: 'u1', manager_name: 'Alice' },
					roster: [
						{
							player_name: 'Tokido',
							points: 150,
							joined_at: '2026-03-01T00:00:00Z',
							left_at: null,
						},
					],
				},
				{
					league_id: 'l1',
					team_id: 't2',
					team_name: 'Beta',
					owner: { user_id: 'u2', manager_name: 'Bob' },
					roster: [
						{ player_name: 'Punk', points: 90, joined_at: '2026-03-01T00:00:00Z', left_at: null },
					],
				},
			],
			trades: [
				{
					trade_id: 'tr1',
					league_id: 'l1',
					completed_at: '2026-05-15T00:00:00Z',
					initiator_id: 'u1',
					receiver_id: null,
					initiator_player: 'Mago',
					receiver_player: 'Tokido',
					note: null,
				},
			],
			score_history: [
				{ event: 'e1', player: 'Tokido', points: 100 },
				{ event: 'e1', player: 'Punk', points: 40 },
				{ event: 'e2', player: 'Tokido', points: 50 },
				{ event: 'e2', player: 'Punk', points: 50 },
			],
		},
	});

	try {
		const lb = new LeaderboardService(base);
		const analytics = await lb.getLeagueAnalytics();
		assert.equal(analytics.league_id, 'l1');
		assert.equal(analytics.league_race.events.length, 2);
		assert.deepEqual(
			analytics.league_race.teams.find((t) => t.user_id === 'u1')?.series,
			[100, 150],
		);
		assert.equal(analytics.event_mvps[0].mvp_manager_name, 'Alice');
		assert.deepEqual(analytics.event_mvps[1].mvp_user_ids, ['u1', 'u2']);
		assert.equal(analytics.event_mvps[1].mvp_manager_name, 'Alice, Bob');
		assert.equal(analytics.team_mvps.find((t) => t.user_id === 'u1')?.mvp_player, 'Tokido');
		assert.equal(analytics.trade_value[0].receiver_name, 'Pool');
	} finally {
		globalCache.delete('system_state');
		globalCache.delete('events:s14');
	}
});

test('BaseService.requireMyLeague enforces membership with 403 and rejects empty membership with 400', async () => {
	const base = makeMockBase({
		tables: {
			league_members: [
				{
					user_id: 'u1',
					league_id: 'league-1',
					joined_at: '2026-03-01T00:00:00Z',
					league: {
						league_id: 'league-1',
						league_name: 'FGC',
						league_owner: 'u1',
						locked: false,
						draft_complete: false,
					},
				},
			],
		},
	});

	const validBase = new BaseService(base.supabase, 'u1', 'tok', null, 'league-1');
	assert.equal(await validBase.requireMyLeague(), 'league-1');

	const staleBase = new BaseService(base.supabase, 'u1', 'tok', null, 'league-kicked');
	await assert.rejects(
		() => staleBase.requireMyLeague(),
		(/** @type {unknown} */ err) => {
			const httpErr = /** @type {Error & { status?: number }} */ (err);
			assert.equal(httpErr.status, 403);
			return true;
		},
	);

	const emptyBase = makeMockBase({
		tables: { league_members: [] },
	});
	const noLeagueBase = new BaseService(emptyBase.supabase, 'u1', 'tok', null, null);
	await assert.rejects(
		() => noLeagueBase.requireMyLeague(),
		(/** @type {unknown} */ err) => {
			const httpErr = /** @type {Error & { status?: number }} */ (err);
			assert.equal(httpErr.status, 400);
			return true;
		},
	);
});

test('LeaderboardService.getLeagueAnalytics scopes score_history to roster players and aggregates multi-stint MVPs', async () => {
	globalCache.delete('system_state');
	globalCache.delete('events:s14');
	const base = makeMockBase({
		leagueId: 'l1',
		tables: {
			system_state: [{ season: 14 }],
			events: [
				{
					id: 'e1',
					name: 'EVO',
					season: 14,
					start_weekend: '2026-05-01T00:00:00Z',
					tier: 1,
					complete: true,
				},
			],
			teams: [
				{
					league_id: 'l1',
					team_id: 't1',
					team_name: 'Alpha',
					owner: { user_id: 'u1', manager_name: 'Alice' },
					roster: [
						{
							player_name: 'MenaRD',
							points: 30,
							joined_at: '2026-03-01T00:00:00Z',
							left_at: '2026-04-01T00:00:00Z',
						},
						{
							player_name: 'MenaRD',
							points: 40,
							joined_at: '2026-06-01T00:00:00Z',
							left_at: null,
						},
						{
							player_name: 'Daigo',
							points: 60,
							joined_at: '2026-03-01T00:00:00Z',
							left_at: null,
						},
					],
				},
				{
					league_id: 'l1',
					team_id: 't2',
					team_name: 'Zeroed',
					owner: { user_id: 'u2', manager_name: 'Bob' },
					roster: [
						{
							player_name: 'Nobody',
							points: 0,
							joined_at: '2026-03-01T00:00:00Z',
							left_at: null,
						},
					],
				},
			],
			trades: [],
			score_history: [
				{ event: 'e1', player: 'Daigo', points: 60 },
				{ event: 'e1', player: 'UnpickedPlayer', points: 999 },
			],
		},
	});

	try {
		const lb = new LeaderboardService(base);
		const analytics = await lb.getLeagueAnalytics();
		const alphaMvp = analytics.team_mvps.find((t) => t.user_id === 'u1');
		const zeroedMvp = analytics.team_mvps.find((t) => t.user_id === 'u2');
		assert.equal(alphaMvp?.mvp_player, 'MenaRD');
		assert.equal(alphaMvp?.mvp_points, 70);
		assert.equal(zeroedMvp?.mvp_player, null);
		assert.equal(zeroedMvp?.mvp_points, 0);
		assert.equal(analytics.event_mvps[0].mvp_manager_name, 'Alice');
	} finally {
		globalCache.delete('system_state');
		globalCache.delete('events:s14');
	}
});

test('red-team regression guards: strict image filenames, non-string passwords, malformed league_id, and global 401 propagation', async () => {
	const app = createApp();
	const server = app.listen(0);
	const address = server.address();
	const port = typeof address === 'object' && address ? address.port : 0;

	try {
		const queryInjectRes = await fetch(`http://127.0.0.1:${port}/api/images/events/evo.webp%3F1`);
		assert.equal(queryInjectRes.status, 400);
		const fragInjectRes = await fetch(`http://127.0.0.1:${port}/api/images/events/evo.webp%23x`);
		assert.equal(fragInjectRes.status, 400);
		const svgRes = await fetch(`http://127.0.0.1:${port}/api/images/events/evo.svg`);
		assert.equal(svgRes.status, 400);
	} finally {
		server.close();
	}

	await assert.rejects(
		() =>
			AuthService.updatePasswordWithToken(
				'tok',
				/** @type {string} */ (/** @type {unknown} */ ({})),
			),
		/at least 8 characters/,
	);
	await assert.rejects(
		() =>
			AuthService.completePasswordReset({
				tokenHash: 'hash',
				newPassword: /** @type {string} */ (/** @type {unknown} */ ({})),
			}),
		/at least 8 characters/,
	);

	assert.deepEqual(
		extractRequestedLeagueId(
			/** @type {import('express').Request} */ (
				/** @type {unknown} */ ({
					query: {},
					headers: { 'x-league-id': 'not-a-uuid' },
				})
			),
		),
		{ leagueId: null, invalid: true },
	);
	assert.deepEqual(
		extractRequestedLeagueId(
			/** @type {import('express').Request} */ (
				/** @type {unknown} */ ({
					query: { league_id: 'bad' },
					headers: { 'x-league-id': '11111111-1111-1111-1111-111111111111' },
				})
			),
		),
		{ leagueId: null, invalid: true },
	);
	assert.deepEqual(
		extractRequestedLeagueId(
			/** @type {import('express').Request} */ (
				/** @type {unknown} */ ({
					query: {},
					headers: { 'x-league-id': '11111111-1111-1111-1111-111111111111' },
				})
			),
		),
		{ leagueId: '11111111-1111-1111-1111-111111111111', invalid: false },
	);

	evictUserTokens('u1');
	assert.equal(getCachedTokenUserId('nonexistent'), null);

	const expiredBase = makeMockBase();
	expiredBase.supabase.rpc = /** @type {import('../types.js').SupabaseClient['rpc']} */ (
		/** @type {unknown} */ (
			async () => ({
				data: null,
				error: { message: 'JWT expired', code: 'PGRST301' },
			})
		)
	);
	const lb = new LeaderboardService(expiredBase);
	await assert.rejects(
		() => lb.getGlobalLeaderboard(50),
		(/** @type {unknown} */ err) => {
			const httpErr = /** @type {Error & { status?: number }} */ (err);
			assert.equal(httpErr.status, 401);
			return true;
		},
	);
});

test('LeagueService.getMyLeaguesOverview summarizes multi-league rosters, totals, tie ranks, and pre-draft leagues', async () => {
	const base = makeMockBase({
		userId: 'u1',
		tables: {
			teams: [
				{
					team_id: 't-alpha-1',
					league_id: 'l-alpha',
					team_owner: 'u1',
					team_name: 'Shoryuken',
					roster: [
						{ player_name: 'Punk', points: 40, joined_at: '2026-03-10T00:00:00Z', left_at: null },
						{
							player_name: 'Tokido',
							points: 20,
							joined_at: '2026-03-01T00:00:00Z',
							left_at: null,
						},
						{
							player_name: 'FormerPick',
							points: 15,
							joined_at: '2026-03-01T00:00:00Z',
							left_at: '2026-04-01T00:00:00Z',
						},
					],
				},
				{
					team_id: 't-alpha-2',
					league_id: 'l-alpha',
					team_owner: 'u2',
					team_name: 'Hadouken',
					roster: [
						{
							player_name: 'MenaRD',
							points: 90,
							joined_at: '2026-03-01T00:00:00Z',
							left_at: null,
						},
					],
				},
				{
					team_id: 't-alpha-3',
					league_id: 'l-alpha',
					team_owner: 'u3',
					team_name: 'Tatsumaki',
					roster: [
						{
							player_name: 'kobayan',
							points: 75,
							joined_at: '2026-03-01T00:00:00Z',
							left_at: null,
						},
					],
				},
			],
			league_members: [
				{ league_id: 'l-alpha' },
				{ league_id: 'l-alpha' },
				{ league_id: 'l-alpha' },
				{ league_id: 'l-alpha' },
				{ league_id: 'l-beta' },
				{ league_id: 'l-beta' },
			],
		},
	});

	base.getMyLeagues = async () => [
		{
			league_id: 'l-alpha',
			league_name: 'Alpha League',
			league_owner: 'u1',
			locked: true,
			draft_complete: true,
			joined_at: '2026-03-01T00:00:00Z',
		},
		{
			league_id: 'l-beta',
			league_name: 'Beta Lobby',
			league_owner: 'u2',
			locked: false,
			draft_complete: false,
			joined_at: '2026-04-01T00:00:00Z',
		},
	];

	const service = new LeagueService(base);
	const overview = await service.getMyLeaguesOverview();

	assert.equal(overview.length, 2);

	assert.equal(overview[0].league_id, 'l-alpha');
	assert.equal(overview[0].member_count, 4);
	assert.equal(overview[0].team_count, 3);
	assert.equal(overview[0].team_id, 't-alpha-1');
	assert.equal(overview[0].team_name, 'Shoryuken');
	assert.equal(overview[0].total_points, 75);
	assert.equal(overview[0].rank, 2);
	assert.deepEqual(
		overview[0].players.map((p) => p.player_name),
		['Tokido', 'Punk'],
	);

	assert.equal(overview[1].league_id, 'l-beta');
	assert.equal(overview[1].member_count, 2);
	assert.equal(overview[1].team_count, 0);
	assert.equal(overview[1].team_id, null);
	assert.equal(overview[1].team_name, null);
	assert.deepEqual(overview[1].players, []);
	assert.equal(overview[1].total_points, 0);
	assert.equal(overview[1].rank, null);
});

test('TtlCache.getOrFetch deduplicates concurrent misses, caches null values, and ignores stale writes after invalidation', async () => {
	const cache = new TtlCache();
	let calls = 0;

	const [a, b] = await Promise.all([
		cache.getOrFetch('shared', 5000, async () => {
			calls += 1;
			await new Promise((r) => setTimeout(r, 15));
			return { ok: true };
		}),
		cache.getOrFetch('shared', 5000, async () => {
			calls += 1;
			return { ok: false };
		}),
	]);
	assert.deepEqual(a, { ok: true });
	assert.deepEqual(b, { ok: true });
	assert.equal(calls, 1);

	let nullCalls = 0;
	const firstNull = await cache.getOrFetch('nullable', 5000, async () => {
		nullCalls += 1;
		return null;
	});
	const secondNull = await cache.getOrFetch('nullable', 5000, async () => {
		nullCalls += 1;
		return 'unexpected';
	});
	assert.equal(firstNull, null);
	assert.equal(secondNull, null);
	assert.equal(nullCalls, 1);

	/** @type {(val: string) => void} */
	let releaseSlow = () => {};
	const slowPromise = cache.getOrFetch(
		'race',
		5000,
		() =>
			new Promise((resolve) => {
				releaseSlow = resolve;
			}),
	);
	cache.delete('race');
	releaseSlow('stale-value');
	assert.equal(await slowPromise, 'stale-value');
	assert.equal(cache.get('race'), null);
});

test('ImageCacheService evicts expired cached entries when re-fetch returns null', async () => {
	const base = makeMockBase();
	const key = ImageCacheService._key('avatars', 'evict-test.webp');
	const buf = Buffer.from('RIFF0000WEBP');
	ImageCacheService.put('avatars', 'evict-test.webp', buf, 'image/webp', 'etag-1');
	const entry = ImageCacheService._cache.get(key);
	assert.ok(entry);
	entry.cachedAt = Date.now() - 48 * 60 * 60 * 1000;

	base.getImageEtag = async () => null;
	base.getImage = async () => null;

	try {
		const res = await ImageCacheService.getImageWithCache(base, 'avatars', 'evict-test.webp');
		assert.equal(res, null);
		assert.equal(ImageCacheService._cache.has(key), false);
	} finally {
		ImageCacheService.invalidate('avatars', 'evict-test.webp');
	}
});

test('RPC errors preserve PGRST301 as HTTP 401 across LeagueService, TeamService, and TradeService', async () => {
	const uidA = '11111111-1111-1111-1111-111111111111';
	const uidB = '22222222-2222-2222-2222-222222222222';
	const base = makeMockBase({ userId: uidA, leagueId: 'l1', teamId: 't1' });
	base.supabase.rpc = /** @type {import('../types.js').SupabaseClient['rpc']} */ (
		/** @type {unknown} */ (
			async () => ({
				data: null,
				error: { message: 'JWSError JWSInvalidSignature', code: 'PGRST301' },
			})
		)
	);

	const ls = new LeagueService(base);
	const ts = new TeamService(base);
	const tr = new TradeService(base);

	for (const fn of [
		() => ls.createThenJoinLeague('Valid League'),
		() => ts.renameTeam('Valid Team'),
		() => tr.createPlayerRequest(uidA, uidB, 'Tokido', 'Punk'),
	]) {
		await assert.rejects(fn, (/** @type {unknown} */ err) => {
			const httpErr = /** @type {Error & { status?: number, code?: string }} */ (err);
			assert.equal(httpErr.status, 401);
			assert.equal(httpErr.code, 'PGRST301');
			return true;
		});
	}
});

test('LeagueService chat rate limit returns 429, rejects non-strings, and overview keeps rank null pre-draft', async () => {
	const base = makeMockBase({
		userId: 'u-rate-429',
		leagueId: 'l1',
		tables: {
			teams: [
				{
					team_id: 't1',
					league_id: 'l-drafting',
					team_owner: 'u-rate-429',
					team_name: 'Drafting Squad',
					roster: [],
				},
			],
			league_members: [{ league_id: 'l-drafting' }, { league_id: 'l-drafting' }],
		},
	});
	base.getMyLeagues = async () => [
		{
			league_id: 'l-drafting',
			league_name: 'Drafting League',
			league_owner: 'u-rate-429',
			locked: true,
			draft_complete: false,
			joined_at: '2026-03-01T00:00:00Z',
		},
	];

	const ls = new LeagueService(base);
	const overview = await ls.getMyLeaguesOverview();
	assert.equal(overview[0].team_id, 't1');
	assert.equal(overview[0].rank, null);

	await assert.rejects(
		() => ls.sendChatMessage(/** @type {string} */ (/** @type {unknown} */ ({})), 'Alice'),
		/between 1 and 128/,
	);
	assert.equal(await ls.sendChatMessage('First message', 'Alice'), true);
	await assert.rejects(
		() => ls.sendChatMessage('Too fast', 'Alice'),
		(/** @type {unknown} */ err) => {
			const httpErr = /** @type {Error & { status?: number }} */ (err);
			assert.equal(httpErr.status, 429);
			return true;
		},
	);
});

test('EventService returns 404 for missing events, rejects invalid timeline dates, and validates event image names', async () => {
	globalCache.delete('system_state');
	globalCache.delete('events:s14');
	const base = makeMockBase({
		tables: {
			system_state: [{ season: 14 }],
			events: [
				{
					id: 'e-bad-img',
					name: 'Bad Img',
					season: 14,
					start_weekend: '2026-07-01T00:00:00Z',
					image: '../secret.webp',
				},
			],
			score_history: [],
		},
	});
	const es = new EventService(base);

	await assert.rejects(
		() => es.getEventStandings('missing-event'),
		(/** @type {unknown} */ err) => {
			const httpErr = /** @type {Error & { status?: number }} */ (err);
			assert.equal(httpErr.status, 404);
			return true;
		},
	);

	await assert.rejects(
		() => es.getPlayerPointsTimeline('Tokido', 'not-a-date', null),
		/Invalid joined_at/,
	);
	await assert.rejects(
		() => es.getPlayerPointsTimeline('Tokido', null, 'bad-left'),
		/Invalid left_at/,
	);

	try {
		const events = await es.getEvents();
		assert.equal(events[0].image_url, '/images/event_placeholder.png');
	} finally {
		globalCache.delete('system_state');
		globalCache.delete('events:s14');
	}
});

test('TradeService rejects case-variant self-trades, missing player names, and handles null userId in getOpenRequests', async () => {
	const uidLower = '11111111-1111-1111-1111-1111111111aa';
	const uidUpper = '11111111-1111-1111-1111-1111111111AA';
	const uidOther = '22222222-2222-2222-2222-222222222222';
	const base = makeMockBase({ userId: uidLower, leagueId: 'l1', teamId: 't1' });
	const trades = new TradeService(base);

	assert.deepEqual(await trades.getOpenRequests(null, 1, 'l1'), []);
	await assert.rejects(
		() => trades.createPlayerRequest(uidLower, uidUpper, 'Tokido', 'Punk'),
		/trade with yourself/,
	);
	await assert.rejects(
		() => trades.createPlayerRequest(uidLower, uidOther, '', 'Punk'),
		/Both trade players/,
	);
	await assert.rejects(() => trades.createPoolRequest('Tokido', 'Tokido'), /for themselves/);
});

test('TeamService and LeaderboardService sort active and former rosters chronologically by joined_at', async () => {
	const base = makeMockBase({
		leagueId: 'l1',
		teamId: 't1',
		tables: {
			teams: [
				{
					league_id: 'l1',
					team_id: 't1',
					team_name: 'Alpha',
					league: { league_name: 'FGC' },
					owner: { manager_name: 'Alice', user_id: 'u1' },
					team_players: [
						{
							player_name: 'Second',
							points: 10,
							players: { region: 'Japan' },
							joined_at: '2026-03-05T00:00:00Z',
							left_at: null,
						},
						{
							player_name: 'First',
							points: 20,
							players: { region: 'Japan' },
							joined_at: '2026-03-01T00:00:00Z',
							left_at: null,
						},
					],
					roster: [
						{
							team_id: 't1',
							player_name: 'Second',
							points: 10,
							joined_at: '2026-03-05T00:00:00Z',
							left_at: null,
						},
						{
							team_id: 't1',
							player_name: 'First',
							points: 20,
							joined_at: '2026-03-01T00:00:00Z',
							left_at: null,
						},
					],
				},
			],
		},
	});

	const ts = new TeamService(base);
	const lb = new LeaderboardService(base);
	const team = await ts.getFullTeamInfo();
	const standings = await lb.getLeaguemateStandings();

	assert.deepEqual(
		team.players.map((p) => p.id),
		['First', 'Second'],
	);
	assert.deepEqual(
		standings[0].players.map((p) => p.player_name),
		['First', 'Second'],
	);
});

test('optionalAuth allows anonymous access while private routes stay protected with 401', async () => {
	let anonNextCalled = false;
	const anonReq = /** @type {import('../types.js').AuthedRequest} */ (
		/** @type {unknown} */ ({ headers: {} })
	);
	let anonStatus = 200;
	const anonRes = /** @type {import('express').Response} */ (
		/** @type {unknown} */ ({
			status(/** @type {number} */ code) {
				anonStatus = code;
				return this;
			},
			json() {
				return this;
			},
		})
	);
	await optionalAuth(anonReq, anonRes, () => {
		anonNextCalled = true;
	});
	assert.equal(anonNextCalled, true);
	assert.equal(anonStatus, 200);
	assert.equal(anonReq.baseService?.userId, null);

	let badHeaderNextCalled = false;
	let badHeaderStatus = 0;
	const badReq = /** @type {import('../types.js').AuthedRequest} */ (
		/** @type {unknown} */ ({ headers: { authorization: 'Basic invalid' } })
	);
	const badRes = /** @type {import('express').Response} */ (
		/** @type {unknown} */ ({
			status(/** @type {number} */ code) {
				badHeaderStatus = code;
				return this;
			},
			json() {
				return this;
			},
		})
	);
	await optionalAuth(badReq, badRes, () => {
		badHeaderNextCalled = true;
	});
	assert.equal(badHeaderNextCalled, false);
	assert.equal(badHeaderStatus, 401);

	const app = createApp();
	const server = app.listen(0);
	const address = server.address();
	const port = typeof address === 'object' && address ? address.port : 0;

	try {
		const systemRes = await fetch(`http://127.0.0.1:${port}/api/system/state`);
		assert.equal(systemRes.status, 200);

		const badSystemRes = await fetch(`http://127.0.0.1:${port}/api/system/state`, {
			headers: { Authorization: 'Basic invalid' },
		});
		assert.equal(badSystemRes.status, 401);

		const protectedPaths = [
			'/api/league',
			'/api/trades',
			'/api/leaderboard',
			'/api/leaderboard/stats',
			'/api/events/11111111-1111-4111-8111-111111111111/user-scores',
			'/api/events/11111111-1111-4111-8111-111111111111/league-scores',
		];
		for (const p of protectedPaths) {
			const res = await fetch(`http://127.0.0.1:${port}${p}`);
			assert.equal(res.status, 401, `Expected 401 for ${p}`);
		}
	} finally {
		server.close();
	}
});

test('LeagueService rejects createThenJoinLeague and joinLeague with 403 during post_season', async () => {
	globalCache.delete('system_state');
	const base = makeMockBase({
		leagueId: null,
		teamId: null,
		tables: {
			system_state: [{ season: 14, phase: 'post_season' }],
		},
	});
	const ls = new LeagueService(base);

	try {
		await assert.rejects(
			() => ls.createThenJoinLeague('Valid League'),
			(/** @type {unknown} */ err) => {
				const httpErr = /** @type {Error & { status?: number }} */ (err);
				assert.equal(httpErr.status, 403);
				assert.match(httpErr.message, /cannot create a league during the post-season/i);
				return true;
			},
		);
		await assert.rejects(
			() => ls.joinLeague('11111111-1111-1111-1111-111111111111'),
			(/** @type {unknown} */ err) => {
				const httpErr = /** @type {Error & { status?: number }} */ (err);
				assert.equal(httpErr.status, 403);
				assert.match(httpErr.message, /cannot join a league during the post-season/i);
				return true;
			},
		);
	} finally {
		globalCache.delete('system_state');
	}
});

test('LeaderboardService.getPlayers aggregates archived season points from score_history without mutating live players cache', async () => {
	globalCache.delete('system_state');
	globalCache.delete('players');
	globalCache.delete('players:s13');
	const base = makeMockBase({
		tables: {
			system_state: [{ season: 14, phase: 'active' }],
			players: [
				{ name: 'Tokido', region: 'Japan', cum_points: 10, qualified: true },
				{ name: 'Punk', region: 'United States', cum_points: 0, qualified: false },
			],
			events: [
				{ id: 's13-1', season: 13 },
				{ id: 's13-2', season: 13 },
				{ id: 's14-1', season: 14 },
			],
			score_history: [
				{ event: 's13-1', player: 'Tokido', points: 125 },
				{ event: 's13-2', player: 'Tokido', points: 175 },
				{ event: 's13-2', player: 'RetiredLegend', points: 80 },
				{ event: 's14-1', player: 'Tokido', points: 10 },
			],
		},
	});

	try {
		const lb = new LeaderboardService(base);
		const live = await lb.getPlayers();
		assert.equal(live.find((p) => p.name === 'Tokido')?.cum_points, 10);

		const s13 = await lb.getPlayers(13);
		assert.equal(s13.find((p) => p.name === 'Tokido')?.cum_points, 300);
		assert.equal(s13.find((p) => p.name === 'Tokido')?.qualified, false);
		assert.equal(s13.find((p) => p.name === 'Punk')?.cum_points, 0);
		assert.equal(s13.find((p) => p.name === 'RetiredLegend')?.cum_points, 80);
	} finally {
		globalCache.delete('system_state');
		globalCache.delete('players');
		globalCache.delete('players:s13');
	}
});
