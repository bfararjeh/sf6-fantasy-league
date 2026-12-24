import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
import { LeaderboardService } from '../services/leaderboardService.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const myLeagueId = await base.getMyLeague();
		if (!myLeagueId) {
			return res.json({ standings: [] });
		}
		const service = new LeaderboardService(base);
		const standings = await service.getLeaguemateStandings();
		res.json({ standings });
	} catch (err) {
		next(err);
	}
});

router.get('/players', async (req, res, next) => {
	try {
		const service = new LeaderboardService(getBaseService(req));
		const [players, owners] = await Promise.all([
			service.getPlayers(),
			service.getLeaguePlayerOwners(),
		]);
		res.json({ players, owners });
	} catch (err) {
		next(err);
	}
});

router.get('/global', async (req, res, next) => {
	try {
		const service = new LeaderboardService(getBaseService(req));
		const global_stats = await service.getGlobalStats();
		res.json({ global_stats });
	} catch (err) {
		next(err);
	}
});

export default router;
