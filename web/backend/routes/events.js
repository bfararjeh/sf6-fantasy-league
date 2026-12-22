import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { EventService } from "../services/eventService.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res, next) => {
	try {
		const service = new EventService(req.baseService);
		const events = await service.getEvents();
		res.json({ events });
	} catch (err) {
		next(err);
	}
});

router.get("/player-timeline/:player", async (req, res, next) => {
	try {
		const service = new EventService(req.baseService);
		const player = decodeURIComponent(req.params.player);
		const joined_at = req.query.joined_at || null;
		const left_at = req.query.left_at || null;
		const timeline = await service.getPlayerPointsTimeline(player, joined_at, left_at);
		res.json({ timeline });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.get("/:eventId/standings", async (req, res, next) => {
	try {
		const service = new EventService(req.baseService);
		const standings = await service.getEventStandings(req.params.eventId);
		res.json({ standings });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.get("/:eventId/user-scores", async (req, res, next) => {
	try {
		const service = new EventService(req.baseService);
		const teamId = await req.baseService.getMyTeam();
		const scores = await service.getUserEventScores(teamId, req.params.eventId);
		res.json({ scores });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.get("/:eventId/league-scores", async (req, res, next) => {
	try {
		const service = new EventService(req.baseService);
		const leagueId = await req.baseService.getMyLeague();
		const scores = await service.getLeagueEventScores(leagueId, req.params.eventId);
		res.json({ scores });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

export default router;
