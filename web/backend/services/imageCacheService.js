import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_IMAGES = path.resolve(__dirname, "../../frontend/static/images");
const LEGACY_IMAGES = path.resolve(__dirname, "../../../app/client/assets/images");

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function resolvePlaceholder(filename) {
	const p1 = path.join(FRONTEND_IMAGES, filename);
	if (fs.existsSync(p1)) return fs.readFileSync(p1);
	const p2 = path.join(LEGACY_IMAGES, filename);
	if (fs.existsSync(p2)) return fs.readFileSync(p2);
	return null;
}

export class ImageCacheService {
	static _cache = new Map();

	static _key(bucket, filename) {
		return `${bucket}:${filename}`;
	}

	static invalidate(bucket, filename) {
		this._cache.delete(this._key(bucket, filename));
	}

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
			this._cache.set(key, {
				buffer: fetched.buffer,
				etag: fetched.etag,
				contentType: fetched.contentType || "image/webp",
				cachedAt: now,
			});
			return {
				buffer: fetched.buffer,
				contentType: fetched.contentType || "image/webp",
			};
		}

		// fallback to placeholder
		const placeholderName = bucket === "events" ? "event_placeholder.png" : "uni_placeholder.png";
		const placeholder = resolvePlaceholder(placeholderName);
		if (placeholder) {
			return { buffer: placeholder, contentType: "image/png" };
		}

		return null;
	}
}
