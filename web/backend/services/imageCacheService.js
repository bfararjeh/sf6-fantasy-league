const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;

export class ImageCacheService {
	/** @type {Map<string, { buffer: Buffer, etag: string, contentType: string, cachedAt: number }>} */
	static _cache = new Map();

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
		this._cache.delete(this._key(bucket, filename));
	}

	/**
	 * @param {string} key
	 * @param {{ buffer: Buffer, etag: string, contentType: string, cachedAt: number }} value
	 */
	static _setEntry(key, value) {
		if (this._cache.has(key)) {
			this._cache.delete(key);
		} else if (this._cache.size >= MAX_CACHE_ENTRIES) {
			const oldestKey = this._cache.keys().next().value;
			if (oldestKey !== undefined) this._cache.delete(oldestKey);
		}
		this._cache.set(key, value);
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
		const entry = this._cache.get(key);
		const now = Date.now();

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

		return null;
	}
}
