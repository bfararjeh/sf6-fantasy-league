import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';

const router = Router();
export const CLIENT_VERSION = '2.0.0';

router.get('/state', requireAuth, async (req, res) => {
	try {
		const state = await getBaseService(req).getSystemState();
		res.json({
			banner_message: /** @type {string | null} */ (state?.banner_message || null),
			season: typeof state?.season === 'number' ? state.season : 13,
			version: CLIENT_VERSION,
			updated_at: /** @type {string | null} */ (state?.updated_at || null),
		});
	} catch {
		res.json({
			banner_message: null,
			season: 13,
			version: CLIENT_VERSION,
			updated_at: null,
		});
	}
});

export default router;
