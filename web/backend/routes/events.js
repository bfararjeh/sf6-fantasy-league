import { Router } from 'express';
import { getBaseService, optionalAuth, requireAuth } from '../middleware/auth.js';
import { EventService } from '../services/eventService.js';
import { toClientError } from '../utils/httpError.js';

const router = Router();
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get('/', optionalAuth, async (req, res, next) => {
	try {
		const service = new EventService(getBaseService(req));
		const events = await service.getEvents();
		res.json({ events });
	} catch (err) {
		next(toClientError(err, 500));
	}
});

router.get('/player-timeline/:player', optionalAuth, async (req, res, next) => {
	try {
		const service = new EventService(getBaseService(req));
		const player = String(req.params.player || '');
		const joined_at = typeof req.query.joined_at === 'string' ? req.query.joined_at : null;
		const left_at = typeof req.query.left_at === 'string' ? req.query.left_at : null;
		const timeline = await service.getPlayerPointsTimeline(player, joined_at, left_at);
		res.json({ timeline });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.get('/:eventId/standings', optionalAuth, async (req, res, next) => {
	try {
		const eventId = String(req.params.eventId || '').trim();
		if (!UUID_REGEX.test(eventId)) {
			return res.status(400).json({ error: 'Invalid event ID.' });
		}
		const service = new EventService(getBaseService(req));
		const standings = await service.getEventStandings(eventId);
		res.json({ standings });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.get('/:eventId/user-scores', requireAuth, async (req, res, next) => {
	try {
		const eventId = String(req.params.eventId || '').trim();
		if (!UUID_REGEX.test(eventId)) {
			return res.status(400).json({ error: 'Invalid event ID.' });
		}
		const base = getBaseService(req);
		const service = new EventService(base);
		const teamId = await base.getMyTeam();
		const scores = await service.getUserEventScores(teamId, eventId);
		res.json({ scores });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.get('/:eventId/league-scores', requireAuth, async (req, res, next) => {
	try {
		const eventId = String(req.params.eventId || '').trim();
		if (!UUID_REGEX.test(eventId)) {
			return res.status(400).json({ error: 'Invalid event ID.' });
		}
		const base = getBaseService(req);
		const service = new EventService(base);
		const leagueId = await base.getMyLeague();
		const scores = await service.getLeagueEventScores(leagueId, eventId);
		res.json({ scores });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

export default router;
