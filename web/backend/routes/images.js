import { Router } from 'express';
import { getSupabaseClient } from '../db/supabaseClient.js';
import { BaseService } from '../services/baseService.js';
import { ImageCacheService } from '../services/imageCacheService.js';

const router = Router();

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

router.get('/avatars/:userId', async (req, res, next) => {
	try {
		const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
		if (!uuidRegex.test(req.params.userId)) {
			return res.status(400).json({ error: 'User ID is not a valid UUID.' });
		}
		const filename = `${req.params.userId}.webp`;
		const result = await ImageCacheService.getImageWithCache(
			getImgBaseService(req),
			'avatars',
			filename,
		);
		if (!result) {
			return res.status(404).end();
		}
		res.setHeader('Content-Type', result.contentType);
		res.setHeader('Cache-Control', 'public, max-age=300');
		res.send(result.buffer);
	} catch (err) {
		next(err);
	}
});

router.get('/events/:filename', async (req, res, next) => {
	try {
		const filename = decodeURIComponent(req.params.filename);
		if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
			return res.status(400).json({ error: 'Invalid filename.' });
		}
		const result = await ImageCacheService.getImageWithCache(
			getImgBaseService(req),
			'events',
			filename,
		);
		if (!result) {
			return res.status(404).end();
		}
		res.setHeader('Content-Type', result.contentType);
		res.setHeader('Cache-Control', 'public, max-age=3600');
		res.send(result.buffer);
	} catch (err) {
		next(err);
	}
});

export default router;
