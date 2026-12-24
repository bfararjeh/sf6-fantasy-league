import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { getSupabaseClient } from '../db/supabaseClient.js';
import { BaseService } from '../services/baseService.js';
import { ImageCacheService } from '../services/imageCacheService.js';

const router = Router();
const SAFE_IMAGE_TYPES = new Set(['image/webp', 'image/png', 'image/jpeg']);
const EVENT_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.(webp|png|jpe?g)$/i;

const imageLimiter = rateLimit({
	windowMs: 60 * 1000,
	max: 120,
	standardHeaders: true,
	legacyHeaders: false,
	skip: () => process.env.NODE_ENV === 'test',
	message: { error: 'Too many image requests. Please try again shortly.' },
});

/**
 * Checks RIFF/WEBP magic bytes so non-image payloads cannot be served as images.
 *
 * @param {Buffer | null | undefined} buf
 * @returns {boolean}
 */
function isWebpBuffer(buf) {
	if (!buf || buf.length < 12) return false;
	return (
		buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
		buf.subarray(8, 12).toString('ascii') === 'WEBP'
	);
}

/**
 * Returns an authenticated BaseService when available or falls back to an anon client for public images.
 *
 * @param {import('../types.js').AuthedRequest} req
 * @returns {BaseService}
 */
function getImgBaseService(req) {
	if (req.baseService) return req.baseService;
	return new BaseService(getSupabaseClient(), null, null, null);
}

router.get('/avatars/:userId', imageLimiter, async (req, res, next) => {
	try {
		const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
		const userId = String(req.params.userId || '');
		if (!uuidRegex.test(userId)) {
			return res.status(400).json({ error: 'User ID is not a valid UUID.' });
		}
		const filename = `${userId}.webp`;
		const result = await ImageCacheService.getImageWithCache(
			getImgBaseService(req),
			'avatars',
			filename,
		);
		if (!result || !isWebpBuffer(result.buffer)) {
			res.setHeader('Cache-Control', 'no-store');
			return res.status(404).end();
		}
		res.setHeader('Content-Type', 'image/webp');
		res.setHeader('X-Content-Type-Options', 'nosniff');
		res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
		res.setHeader('Cache-Control', 'public, max-age=300');
		res.send(result.buffer);
	} catch (err) {
		next(err);
	}
});

router.get('/events/:filename', imageLimiter, async (req, res, next) => {
	try {
		const filename = String(req.params.filename || '');
		if (!filename || filename.includes('..') || !EVENT_FILENAME_REGEX.test(filename)) {
			return res.status(400).json({ error: 'Invalid filename.' });
		}
		const result = await ImageCacheService.getImageWithCache(
			getImgBaseService(req),
			'events',
			filename,
		);
		if (!result || (filename.toLowerCase().endsWith('.webp') && !isWebpBuffer(result.buffer))) {
			res.setHeader('Cache-Control', 'no-store');
			return res.status(404).end();
		}
		const safeType = filename.toLowerCase().endsWith('.webp')
			? 'image/webp'
			: SAFE_IMAGE_TYPES.has(result.contentType)
				? result.contentType
				: 'application/octet-stream';
		res.setHeader('Content-Type', safeType);
		res.setHeader('X-Content-Type-Options', 'nosniff');
		res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
		res.setHeader('Cache-Control', 'public, max-age=3600');
		res.send(result.buffer);
	} catch (err) {
		next(err);
	}
});

export default router;
