import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { TradeService } from "../services/tradeService.js";
import { LeaderboardService } from "../services/leaderboardService.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res, next) => {
	try {
		const tradeService = new TradeService(req.baseService);
		const leaderboardService = new LeaderboardService(req.baseService);

		let standings = [];
		try {
			standings = await leaderboardService.getLeaguemateStandings();
		} catch {
			standings = [];
		}

		let windows = [];
		let history = [];
		let requests = [];
		let pool_players = [];

		try {
			[windows, history, requests, pool_players] = await Promise.all([
				tradeService.getTradeWindows(),
				tradeService.getTradeHistory(),
				tradeService.getOpenRequests(req.baseService.userId),
				tradeService.getPoolPlayers(),
			]);
		} catch {
			// user may not be in a league yet
			try {
				windows = await tradeService.getTradeWindows();
			} catch {
				windows = [];
			}
		}

		res.json({
			standings,
			windows,
			history,
			requests,
			pool_players,
		});
	} catch (err) {
		next(err);
	}
});

router.post("/pool", async (req, res, next) => {
	try {
		const { give_player, receive_player } = req.body || {};
		const service = new TradeService(req.baseService);
		await service.createPoolRequest(give_player, receive_player);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.post("/request", async (req, res, next) => {
	try {
		const { receiver_id, initiator_player, receiver_player } = req.body || {};
		const service = new TradeService(req.baseService);
		await service.createPlayerRequest(
			req.baseService.userId,
			receiver_id,
			initiator_player,
			receiver_player
		);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.post("/request/:requestId/accept", async (req, res, next) => {
	try {
		const service = new TradeService(req.baseService);
		await service.acceptRequest(req.params.requestId);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.post("/request/:requestId/reject", async (req, res, next) => {
	try {
		const service = new TradeService(req.baseService);
		await service.rejectRequest(req.params.requestId);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

router.delete("/request/:requestId", async (req, res, next) => {
	try {
		const service = new TradeService(req.baseService);
		await service.deleteRequest(req.params.requestId);
		res.json({ success: true });
	} catch (err) {
		err.status = 400;
		next(err);
	}
});

export default router;
