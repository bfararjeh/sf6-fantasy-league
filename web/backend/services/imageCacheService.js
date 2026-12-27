const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const NOT_FOUND_TTL_MS = 30 * 1000;
const MAX_CACHE_ENTRIES = 200;
const MAX_CACHE_BYTES = 32 * 1024 * 1024;

export class ImageCacheService {
	/** @type {Map<string, { buffer: Buffer, etag: string, contentType: string, cachedAt: number }>} */
	static _cache = new Map();
	/** @type {Map<string, number>} */
	static _notFoundCache = new Map();
	static _totalBytes = 0;

	/**
	 * @param {string} bucket
	 * @param {string} filename
	 * @returns {string}
	 */
	static _key(bucket, filename) {
		return `${bucket}:${filename}`;
	}

	/**
	 * @param {string} bucket
	 * @param {string} filename
	 */
	static invalidate(bucket, filename) {
		const key = this._key(bucket, filename);
		const existing = this._cache.get(key);
		if (existing) {
			this._totalBytes = Math.max(0, this._totalBytes - existing.buffer.length);
			this._cache.delete(key);
		}
		this._notFoundCache.delete(key);
	}

	/**
	 * Immediately warms or updates the RAM cache (e.g. right after an avatar upload)
	 * so subsequent requests serve the fresh bytes without hitting Supabase Storage's CDN cache.
	 *
	 * @param {string} bucket
	 * @param {string} filename
	 * @param {Buffer} buffer
	 * @param {string} [contentType]
	 * @param {string} [etag]
	 */
	static put(bucket, filename, buffer, contentType = 'image/webp', etag = '') {
		this._setEntry(this._key(bucket, filename), {
			buffer,
			etag,
			contentType,
			cachedAt: Date.now(),
		});
	}

	/**
	 * @param {string} key
	 * @param {{ buffer: Buffer, etag: string, contentType: string, cachedAt: number }} value
	 */
	static _setEntry(key, value) {
		const incomingBytes = value.buffer.length;
		const existing = this._cache.get(key);
		if (existing) {
			this._totalBytes = Math.max(0, this._totalBytes - existing.buffer.length);
			this._cache.delete(key);
		}
		if (incomingBytes > MAX_CACHE_BYTES) return;

		while (
			this._cache.size >= MAX_CACHE_ENTRIES ||
			(this._cache.size > 0 && this._totalBytes + incomingBytes > MAX_CACHE_BYTES)
		) {
			const oldestKey = this._cache.keys().next().value;
			if (oldestKey === undefined) break;
			const oldest = this._cache.get(oldestKey);
			if (oldest) {
				this._totalBytes = Math.max(0, this._totalBytes - oldest.buffer.length);
			}
			this._cache.delete(oldestKey);
		}

		this._cache.set(key, value);
		this._totalBytes += incomingBytes;
		this._notFoundCache.delete(key);
	}

	/**
	 * Returns cached image bytes if fresh or unchanged by ETag; otherwise downloads from Storage.
	 * Returns `null` when missing so the frontend serves its local static placeholder cleanly even when
	 * the backend is deployed standalone on a separate container.
	 *
	 * @param {import('./baseService.js').BaseService} baseService
	 * @param {string} bucket
	 * @param {string} filename
	 * @returns {Promise<import('../types.js').CachedImageResult | null>}
	 */
	static async getImageWithCache(baseService, bucket, filename) {
		const key = this._key(bucket, filename);
		const now = Date.now();
		const missingUntil = this._notFoundCache.get(key);
		if (missingUntil && missingUntil > now) {
			return null;
		}
		if (missingUntil) {
			this._notFoundCache.delete(key);
		}

		const entry = this._cache.get(key);

		if (entry) {
			if (now - entry.cachedAt < CACHE_TTL_MS) {
				return { buffer: entry.buffer, contentType: entry.contentType };
			}
			if (entry.etag) {
				const remoteEtag = await baseService.getImageEtag(bucket, filename);
				if (remoteEtag && remoteEtag === entry.etag) {
					entry.cachedAt = now;
					return { buffer: entry.buffer, contentType: entry.contentType };
				}
			}
		}

		const fetched = await baseService.getImage(bucket, filename);
		if (fetched?.buffer) {
			this._setEntry(key, {
				buffer: fetched.buffer,
				etag: fetched.etag || '',
				contentType: fetched.contentType || 'image/webp',
				cachedAt: now,
			});
			return {
				buffer: fetched.buffer,
				contentType: fetched.contentType || 'image/webp',
			};
		}

		if (entry) {
			this.invalidate(bucket, filename);
		}
		if (this._notFoundCache.size >= 500) {
			const oldestMissing = this._notFoundCache.keys().next().value;
			if (oldestMissing !== undefined) this._notFoundCache.delete(oldestMissing);
		}
		this._notFoundCache.set(key, now + NOT_FOUND_TTL_MS);
		return null;
	}
}
