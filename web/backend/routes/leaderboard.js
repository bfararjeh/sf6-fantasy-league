import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
import { LeaderboardService } from '../services/leaderboardService.js';
import { toClientError } from '../utils/httpError.js';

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
		next(toClientError(err, 500));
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
		next(toClientError(err, 500));
	}
});

router.get('/global', async (req, res, next) => {
	try {
		const service = new LeaderboardService(getBaseService(req));
		const [global_stats, leaderboard, hall_of_fame] = await Promise.all([
			service.getGlobalStats(),
			service.getGlobalLeaderboard(20),
			service.getHallOfFame(),
		]);
		res.json({ global_stats, leaderboard, hall_of_fame });
	} catch (err) {
		next(toClientError(err, 500));
	}
});

router.get('/stats', async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const myLeagueId = await base.getMyLeague();
		if (!myLeagueId) {
			return res.json({ analytics: null, standings: [] });
		}
		const service = new LeaderboardService(base);
		const { analytics, standings } = await service.getLeagueLeaderboardBundle();
		res.json({ analytics, standings });
	} catch (err) {
		next(toClientError(err, 500));
	}
});

export default router;
