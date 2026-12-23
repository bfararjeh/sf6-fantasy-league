import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
import { TeamService } from '../services/teamService.js';

const router = Router();
router.use(requireAuth);

/**
 * @param {unknown} err
 * @returns {import('../types.js').HttpError}
 */
function badRequest(err) {
	/** @type {import('../types.js').HttpError} */
	const out = err instanceof Error ? err : new Error(String(err));
	out.status = 400;
	return out;
}

router.post('/create', async (req, res, next) => {
	try {
		const { team_name } = req.body || {};
		const service = new TeamService(getBaseService(req));
		const team_id = await service.createTeam(team_name);
		res.json({ team_id });
	} catch (err) {
		next(badRequest(err));
	}
});

router.post('/pick', async (req, res, next) => {
	try {
		const { player_name } = req.body || {};
		const service = new TeamService(getBaseService(req));
		await service.pickPlayer(player_name);
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

export default router;
