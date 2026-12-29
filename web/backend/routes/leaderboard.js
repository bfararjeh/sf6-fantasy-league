import { Router } from 'express';
import { getBaseService, optionalAuth, requireAuth } from '../middleware/auth.js';
import { LeaderboardService } from '../services/leaderboardService.js';
import { toClientError } from '../utils/httpError.js';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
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

router.get('/players', optionalAuth, async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const service = new LeaderboardService(base);
		const rawSeason = typeof req.query.season === 'string' ? Number(req.query.season) : NaN;
		const requestedSeason = Number.isInteger(rawSeason) && rawSeason > 0 ? rawSeason : null;
		const [state, available_seasons] = await Promise.all([
			base.getSystemState().catch(() => null),
			base.getAvailableSeasons().catch(() => [14]),
		]);
		const parsedCurrent = Number(state?.season);
		const currentSeason = Number.isInteger(parsedCurrent) && parsedCurrent > 0 ? parsedCurrent : 14;
		const resolvedSeason = requestedSeason ?? currentSeason;
		const isCurrentSeason = resolvedSeason === currentSeason;

		const [players, owners] = await Promise.all([
			service.getPlayers(resolvedSeason),
			base.userId && isCurrentSeason ? service.getLeaguePlayerOwners() : Promise.resolve({}),
		]);
		res.json({ players, owners, season: resolvedSeason, available_seasons });
	} catch (err) {
		next(toClientError(err, 500));
	}
});

router.get('/global', optionalAuth, async (req, res, next) => {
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

router.get('/stats', requireAuth, async (req, res, next) => {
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
