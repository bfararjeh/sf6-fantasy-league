import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
import { TeamService } from '../services/teamService.js';
import { toClientError } from '../utils/httpError.js';

const router = Router();
router.use(requireAuth);

router.post('/create', async (req, res, next) => {
	try {
		const { team_name } = req.body || {};
		const service = new TeamService(getBaseService(req));
		const team_id = await service.createTeam(team_name);
		res.json({ team_id });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/rename', async (req, res, next) => {
	try {
		const { team_name } = req.body || {};
		const service = new TeamService(getBaseService(req));
		await service.renameTeam(team_name);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/pick', async (req, res, next) => {
	try {
		const { player_name } = req.body || {};
		const service = new TeamService(getBaseService(req));
		await service.pickPlayer(player_name);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

export default router;
