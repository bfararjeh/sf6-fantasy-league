import { Router } from 'express';
import { getBaseService, optionalAuth } from '../middleware/auth.js';
import { toClientError } from '../utils/httpError.js';

const router = Router();
const CLIENT_VERSION = '3.0.0';

router.get('/state', optionalAuth, async (req, res, next) => {
	try {
		const state = await getBaseService(req).getSystemState();
		const parsedSeason = Number(state?.season);
		res.json({
			banner_message: /** @type {string | null} */ (state?.banner_message || null),
			season: Number.isInteger(parsedSeason) && parsedSeason > 0 ? parsedSeason : 13,
			version: CLIENT_VERSION,
			updated_at: /** @type {string | null} */ (state?.updated_at || null),
		});
	} catch (err) {
		const normalized = toClientError(err, 500);
		if (normalized.status === 401) {
			return next(normalized);
		}
		res.json({
			banner_message: null,
			season: 13,
			version: CLIENT_VERSION,
			updated_at: null,
		});
	}
});

export default router;
