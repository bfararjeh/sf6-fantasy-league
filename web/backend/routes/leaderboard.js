import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { LeaderboardService } from "../services/leaderboardService.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res, next) => {
	try {
		const service = new LeaderboardService(req.baseService);
		let standings = [];
		try {
			standings = await service.getLeaguemateStandings();
		} catch {
			standings = [];
		}
		res.json({ standings });
	} catch (err) {
		next(err);
	}
});

router.get("/players", async (req, res, next) => {
	try {
		const service = new LeaderboardService(req.baseService);
		const players = await service.getPlayers();
		res.json({ players });
	} catch (err) {
		next(err);
	}
});

router.get("/global", async (req, res, next) => {
	try {
		const service = new LeaderboardService(req.baseService);
		const global_stats = await service.getGlobalStats();
		res.json({ global_stats });
	} catch (err) {
		next(err);
	}
});

export default router;
