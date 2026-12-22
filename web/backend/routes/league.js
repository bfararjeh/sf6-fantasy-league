import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { LeagueService } from "../services/leagueService.js";
import { TeamService } from "../services/teamService.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res, next) => {
	try {
		const leagueService = new LeagueService(req.baseService);
		const teamService = new TeamService(req.baseService);

		let league = null;
		let team = null;
		let history = [];
		let chat = [];

		try {
			league = await leagueService.getFullLeagueInfo();
		} catch {
			league = null;
		}

		if (league) {
			try {
				team = await teamService.getFullTeamInfo();
			} catch {
				team = null;
			}
			try {
				[history, chat] = await Promise.all([
					leagueService.getLeagueHistory(),
					leagueService.getLeagueChat(),
				]);
			} catch {
				history = [];
				chat = [];
			}
		}

		res.json({ league, team, history, chat });
	} catch (err) {
		next(err);
	}
});

router.post("/create", async (req, res, next) => {
	try {
		const { league_name } = req.body || {};
		const service = new LeagueService(req.baseService);
		const league_id = await service.createThenJoinLeague(league_name);
		res.json({ league_id });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.post("/join", async (req, res, next) => {
	try {
		const { league_id } = req.body || {};
		const service = new LeagueService(req.baseService);
		await service.joinLeague(league_id);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.post("/leave", async (req, res, next) => {
	try {
		const service = new LeagueService(req.baseService);
		await service.leaveLeague();
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.post("/draft-order", async (req, res, next) => {
	try {
		const { ordered_usernames } = req.body || {};
		const service = new LeagueService(req.baseService);
		await service.assignDraftOrder(ordered_usernames);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.post("/begin-draft", async (req, res, next) => {
	try {
		const service = new LeagueService(req.baseService);
		await service.beginDraft();
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.post("/forfeit", async (req, res, next) => {
	try {
		const { forfeit } = req.body || {};
		const service = new LeagueService(req.baseService);
		await service.setForfeit(forfeit);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.get("/chat", async (req, res, next) => {
	try {
		const service = new LeagueService(req.baseService);
		const chat = await service.getLeagueChat();
		res.json({ chat });
	} catch (err) {
		next(err);
	}
});

router.post("/chat", async (req, res, next) => {
	try {
		const { message, username } = req.body || {};
		const service = new LeagueService(req.baseService);
		const sender = username || (await req.baseService.getMyUsername());
		await service.sendChatMessage(message, sender);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

export default router;
