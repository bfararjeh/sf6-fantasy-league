import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
import { EventService } from '../services/eventService.js';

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

router.get('/', async (req, res, next) => {
	try {
		const service = new EventService(getBaseService(req));
		const events = await service.getEvents();
		res.json({ events });
	} catch (err) {
		next(err);
	}
});

router.get('/player-timeline/:player', async (req, res, next) => {
	try {
		const service = new EventService(getBaseService(req));
		const player = decodeURIComponent(req.params.player);
		const joined_at = typeof req.query.joined_at === 'string' ? req.query.joined_at : null;
		const left_at = typeof req.query.left_at === 'string' ? req.query.left_at : null;
		const timeline = await service.getPlayerPointsTimeline(player, joined_at, left_at);
		res.json({ timeline });
	} catch (err) {
		next(badRequest(err));
	}
});

router.get('/:eventId/standings', async (req, res, next) => {
	try {
		const service = new EventService(getBaseService(req));
		const standings = await service.getEventStandings(req.params.eventId);
		res.json({ standings });
	} catch (err) {
		next(badRequest(err));
	}
});

router.get('/:eventId/user-scores', async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const service = new EventService(base);
		const teamId = await base.getMyTeam();
		const scores = await service.getUserEventScores(teamId, req.params.eventId);
		res.json({ scores });
	} catch (err) {
		next(badRequest(err));
	}
});

router.get('/:eventId/league-scores', async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const service = new EventService(base);
		const leagueId = await base.getMyLeague();
		const scores = await service.getLeagueEventScores(leagueId, req.params.eventId);
		res.json({ scores });
	} catch (err) {
		next(badRequest(err));
	}
});

export default router;
