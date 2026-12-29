import { Router } from 'express';
import { getBaseService, optionalAuth } from '../middleware/auth.js';
import { toClientError } from '../utils/httpError.js';

const router = Router();
const CLIENT_VERSION = '3.0.0';

router.get('/state', optionalAuth, async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const [state, available_seasons] = await Promise.all([
			base.getSystemState(),
			base.getAvailableSeasons().catch(() => [14]),
		]);
		const parsedSeason = Number(state?.season);
		const season = Number.isInteger(parsedSeason) && parsedSeason > 0 ? parsedSeason : 14;
		res.json({
			banner_message: /** @type {string | null} */ (state?.banner_message || null),
			season,
			phase: state?.phase === 'post_season' ? 'post_season' : 'active',
			season_end_at: /** @type {string | null} */ (state?.season_end_at || null),
			next_season_at: /** @type {string | null} */ (state?.next_season_at || null),
			available_seasons,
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
			season: 14,
			phase: 'active',
			season_end_at: null,
			next_season_at: null,
			available_seasons: [14],
			version: CLIENT_VERSION,
			updated_at: null,
		});
	}
});

export default router;
