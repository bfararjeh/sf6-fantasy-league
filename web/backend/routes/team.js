import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { TeamService } from "../services/teamService.js";

const router = Router();
router.use(requireAuth);

router.post("/create", async (req, res, next) => {
	try {
		const { team_name } = req.body || {};
		const service = new TeamService(req.baseService);
		const team_id = await service.createTeam(team_name);
		res.json({ team_id });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.post("/pick", async (req, res, next) => {
	try {
		const { player_name } = req.body || {};
		const service = new TeamService(req.baseService);
		await service.pickPlayer(player_name);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

export default router;
