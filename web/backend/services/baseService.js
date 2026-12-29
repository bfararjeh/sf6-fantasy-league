import sharp from 'sharp';
import { globalCache } from './ttlCache.js';

const MAX_AVATAR_BYTES = 200 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
const ALLOWED_AVATAR_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'tiff', 'avif', 'bmp']);
const AVATAR_BUCKET = 'avatars';
const SYSTEM_STATE_TTL_MS = 60 * 1000; // 1 minute: keeps banner/maintenance updates responsive without hitting DB on every click

/**
 * Base service class for all authenticated Supabase-backed services.
 */
export class BaseService {
	/**
	 * @param {import('../types.js').SupabaseClient} supabase
	 * @param {string | null} userId
	 * @param {string | null} accessToken
	 * @param {string | null} [refreshToken]
	 * @param {string | null} [requestedLeagueId]
	 */
	constructor(supabase, userId, accessToken, refreshToken = null, requestedLeagueId = null) {
		this.supabase = supabase;
		this.userId = userId;
		this.accessToken = accessToken;
		this.refreshToken = refreshToken;
		this.requestedLeagueId = requestedLeagueId;

		/** @type {Promise<import('../types.js').LeagueSummary[]> | null} */
		this._leaguesPromise = null;
		/** @type {Promise<string | null> | null} */
		this._leaguePromise = null;
		/** @type {Promise<string | null> | null} */
		this._teamPromise = null;
	}

	/**
	 * Clear per-request cached league/team promises after a mutation (join, leave, create team)
	 * so later calls in the same HTTP request see the updated ID from Supabase.
	 */
	invalidateRequestCache() {
		this._leaguesPromise = null;
		this._leaguePromise = null;
		this._teamPromise = null;
	}

	/**
	 * Awaits a PostgREST query promise, throwing if Supabase returns an error.
	 *
	 * @template T
	 * @param {PromiseLike<{ data: T | null, error: { message: string, code?: string } | null }>} queryPromise
	 * @returns {Promise<T>}
	 */
	async verifyQuery(queryPromise) {
		const { data, error } = await queryPromise;
		if (error) {
			/** @type {import('../types.js').HttpError & { code?: string }} */
			const err = new Error(`Query execution failed: ${error.message}`);
			if (error.code) {
				err.code = error.code;
			}
			if (error.code === 'PGRST301' || /jwt expired/i.test(error.message)) {
				err.status = 401;
			}
			throw err;
		}
		return /** @type {T} */ (data ?? null);
	}

	/**
	 * Converts a PostgREST RPC error into an `HttpError`, preserving `code` and mapping JWT expiry/auth errors to 401.
	 *
	 * @param {{ message?: string, code?: string }} error
	 * @param {string} [fallbackMessage]
	 * @returns {import('../types.js').HttpError & { code?: string }}
	 */
	toRpcError(error, fallbackMessage = 'Request failed.') {
		const msg = error?.message || fallbackMessage;
		/** @type {import('../types.js').HttpError & { code?: string }} */
		const err = new Error(msg);
		if (error?.code) {
			err.code = error.code;
		}
		if (error?.code === 'PGRST301' || /jwt expired/i.test(msg) || msg === 'Unauthorized') {
			err.status = 401;
		}
		return err;
	}

	/**
	 * Center-crops any valid image buffer into a <= 512x512 square WebP (<= 200KB),
	 * uploads it to Supabase Storage, and returns the compressed buffer.
	 *
	 * @param {Buffer} buffer
	 * @returns {Promise<Buffer>}
	 */
	async assignAvatar(buffer) {
		let side = 512;
		try {
			const img = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS });
			const metadata = await img.metadata();
			if (!metadata.format || !ALLOWED_AVATAR_FORMATS.has(metadata.format)) {
				throw new Error('Unsupported avatar image format.');
			}
			if (!metadata.width || !metadata.height) {
				throw new Error('Could not read image dimensions.');
			}
			side = Math.min(metadata.width, metadata.height, 512);
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			throw new Error(`Invalid image file: ${msg}`);
		}

		/** @type {Buffer | null} */
		let compressed = null;
		try {
			// Decode and resize once to raw pixels, then test WebP quality steps cheaply.
			const { data: rawPixels, info } = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
				.rotate()
				.resize(side, side, { fit: 'cover', position: 'centre' })
				.toColorspace('srgb')
				.raw()
				.toBuffer({ resolveWithObject: true });

			for (const quality of [85, 75, 65, 55, 45, 35]) {
				const out = await sharp(rawPixels, {
					raw: {
						width: info.width,
						height: info.height,
						channels: info.channels,
					},
				})
					.webp({ quality, effort: 6 })
					.toBuffer();

				if (out.length <= MAX_AVATAR_BYTES) {
					compressed = out;
					break;
				}
			}

			if (!compressed || compressed.length > MAX_AVATAR_BYTES) {
				throw new Error('Could not compress avatar under 200KB');
			}
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			throw new Error(`Could not compress avatar: ${msg}`);
		}

		try {
			const fileName = `${this.userId}.webp`;
			const { error } = await this.supabase.storage
				.from(AVATAR_BUCKET)
				.upload(fileName, compressed, {
					contentType: 'image/webp',
					cacheControl: '60',
					upsert: true,
				});

			if (error) {
				throw new Error(error.message);
			}
			return compressed;
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			throw new Error(`Avatar upload failed: ${msg}`);
		}
	}

	/**
	 * @param {string} bucket
	 * @param {string} filename
	 * @returns {Promise<import('../types.js').CachedImageResult | null>}
	 */
	async getImage(bucket, filename) {
		const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
		try {
			const { data } = this.supabase.storage.from(bucket).getPublicUrl(filename);
			const url = data?.publicUrl;
			if (!url) return null;

			const fetchUrl =
				bucket === AVATAR_BUCKET ? `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}` : url;
			const res = await fetch(
				fetchUrl,
				bucket === AVATAR_BUCKET
					? { cache: 'no-store', signal: AbortSignal.timeout(10000) }
					: { signal: AbortSignal.timeout(10000) },
			);
			if (!res.ok) return null;

			const contentLength = Number(res.headers.get('content-length') || 0);
			if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
				return null;
			}

			const etag = res.headers.get('etag') || '';
			const contentType = res.headers.get('content-type') || 'image/webp';
			const buffer = Buffer.from(await res.arrayBuffer());
			if (buffer.length > MAX_IMAGE_BYTES) {
				return null;
			}
			return { buffer, etag, contentType };
		} catch {
			return null;
		}
	}

	/**
	 * @param {string} bucket
	 * @param {string} filename
	 * @returns {Promise<string | null>}
	 */
	async getImageEtag(bucket, filename) {
		try {
			const { data } = this.supabase.storage.from(bucket).getPublicUrl(filename);
			const url = data?.publicUrl;
			if (!url) return null;

			const res = await fetch(url, {
				method: 'HEAD',
				signal: AbortSignal.timeout(10000),
			});
			if (!res.ok) return null;
			return res.headers.get('etag');
		} catch {
			return null;
		}
	}

	/**
	 * @returns {Promise<string>}
	 */
	async getMyUsername() {
		const data = await this.verifyQuery(
			this.supabase.from('managers').select('manager_name').eq('user_id', this.userId),
		);
		if (!data || data.length === 0) {
			throw new Error('Manager profile not found.');
		}
		return data[0].manager_name;
	}

	/**
	 * Lists all leagues the signed-in user belongs to, ordered most recently joined first.
	 *
	 * @returns {Promise<import('../types.js').LeagueSummary[]>}
	 */
	async getMyLeagues() {
		if (!this._leaguesPromise) {
			/** @typedef {{ league_id: string, joined_at: string, league?: { league_id: string, league_name: string, league_owner: string, locked: boolean, draft_complete: boolean, pick_turn?: string | null } | null }} MembershipRow */
			this._leaguesPromise = this.verifyQuery(
				this.supabase
					.from('league_members')
					.select(
						`
						league_id,
						joined_at,
						league:leagues!league_members_league_id_fkey(
							league_id,
							league_name,
							league_owner,
							locked,
							draft_complete,
							pick_turn
						)
					`,
					)
					.eq('user_id', this.userId)
					.order('joined_at', { ascending: false }),
			)
				.then((raw) => {
					const rows = /** @type {MembershipRow[]} */ (/** @type {unknown} */ (raw || []));
					return rows
						.filter((r) => Boolean(r.league))
						.map((r) => ({
							league_id: r.league?.league_id || r.league_id,
							league_name: r.league?.league_name || 'League',
							league_owner: r.league?.league_owner || '',
							locked: Boolean(r.league?.locked),
							draft_complete: Boolean(r.league?.draft_complete),
							joined_at: r.joined_at,
							pick_turn: r.league?.pick_turn ?? null,
						}));
				})
				.catch((err) => {
					this._leaguesPromise = null;
					throw err;
				});
		}
		return await this._leaguesPromise;
	}

	/**
	 * Resolves the user's active league ID (honoring `overrideLeagueId` or `this.requestedLeagueId`
	 * when the user is a member of it, otherwise falling back to their most recently joined league).
	 *
	 * @param {string | null} [overrideLeagueId]
	 * @returns {Promise<string | null>}
	 */
	async getMyLeague(overrideLeagueId = null) {
		const target = overrideLeagueId || this.requestedLeagueId;
		if (overrideLeagueId) {
			const leagues = await this.getMyLeagues();
			if (leagues.some((l) => l.league_id === overrideLeagueId)) {
				return overrideLeagueId;
			}
			return leagues[0]?.league_id ?? null;
		}

		if (!this._leaguePromise) {
			this._leaguePromise = this.getMyLeagues()
				.then((leagues) => {
					if (target && leagues.some((l) => l.league_id === target)) {
						return target;
					}
					return leagues[0]?.league_id ?? null;
				})
				.catch((err) => {
					// Don't leave a failed promise stuck in cache.
					this._leaguePromise = null;
					throw err;
				});
		}
		return await this._leaguePromise;
	}

	/**
	 * Resolves the user's active league ID strictly for mutations: rejects with 403 if an
	 * explicit `requestedLeagueId` is no longer a valid membership, or 400 if in no leagues.
	 *
	 * @returns {Promise<string>}
	 */
	async requireMyLeague() {
		const leagues = await this.getMyLeagues();
		if (this.requestedLeagueId) {
			if (!leagues.some((l) => l.league_id === this.requestedLeagueId)) {
				/** @type {import('../types.js').HttpError} */
				const err = new Error('You are no longer a member of the selected league.');
				err.status = 403;
				throw err;
			}
			return this.requestedLeagueId;
		}
		const fallback = leagues[0]?.league_id;
		if (!fallback) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('You are not currently in a league.');
			err.status = 400;
			throw err;
		}
		return fallback;
	}

	/**
	 * @param {string | null} [overrideLeagueId]
	 * @returns {Promise<string | null>}
	 */
	async getMyTeam(overrideLeagueId = null) {
		if (overrideLeagueId) {
			const leagueId = await this.getMyLeague(overrideLeagueId);
			if (!leagueId) return null;
			const data = await this.verifyQuery(
				this.supabase
					.from('teams')
					.select('team_id')
					.eq('team_owner', this.userId)
					.eq('league_id', leagueId),
			);
			return data && data.length > 0 ? data[0].team_id : null;
		}

		// Reuse the in-flight or resolved promise for the lifetime of this single request.
		if (!this._teamPromise) {
			this._teamPromise = this.getMyLeague()
				.then((leagueId) => {
					if (!leagueId) return null;
					return this.verifyQuery(
						this.supabase
							.from('teams')
							.select('team_id')
							.eq('team_owner', this.userId)
							.eq('league_id', leagueId),
					).then((data) => (data && data.length > 0 ? data[0].team_id : null));
				})
				.catch((err) => {
					this._teamPromise = null;
					throw err;
				});
		}
		return await this._teamPromise;
	}

	/**
	 * @returns {Promise<import('../types.js').SystemState | null>}
	 */
	async getSystemState() {
		// Global banner & season status are shared by everyone — cache for 60s.
		return await globalCache.getOrFetch('system_state', SYSTEM_STATE_TTL_MS, async () => {
			const data = await this.verifyQuery(
				this.supabase
					.from('system_state')
					.select('banner_message, season, phase, season_end_at, next_season_at, updated_at')
					.order('updated_at', { ascending: false })
					.limit(1),
			);
			return data && data.length > 0
				? /** @type {import('../types.js').SystemState} */ (data[0])
				: null;
		});
	}

	/**
	 * Returns all seasons that have events or match the active season, sorted newest first.
	 *
	 * @returns {Promise<number[]>}
	 */
	async getAvailableSeasons() {
		const [state, eventRows] = await Promise.all([
			this.getSystemState().catch(() => null),
			globalCache.getOrFetch('available_event_seasons', 5 * 60 * 1000, async () => {
				const rows = await this.verifyQuery(this.supabase.from('events').select('season'));
				return rows || [];
			}),
		]);
		const parsedCurrent = Number(state?.season);
		const currentSeason = Number.isInteger(parsedCurrent) && parsedCurrent > 0 ? parsedCurrent : 14;
		/** @type {Set<number>} */
		const set = new Set([currentSeason]);
		for (const row of /** @type {{ season?: number }[]} */ (eventRows || [])) {
			const s = Number(row?.season);
			if (Number.isInteger(s) && s > 0) {
				set.add(s);
			}
		}
		return [...set].sort((a, b) => b - a);
	}
}
