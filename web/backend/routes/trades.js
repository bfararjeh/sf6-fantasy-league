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

		// Run independent reads in parallel instead of waiting one-by-one.
		// BaseService memoizes getMyLeague() so league-dependent calls share one DB lookup,
		// and leaderboardService.getPlayers() + tradeService.getTradeWindows() hit globalCache!
		const [standings, windows, history, requests, allPlayers] = await Promise.all([
			leaderboardService.getLeaguemateStandings().catch(() => []),
			tradeService.getTradeWindows().catch(() => []),
			tradeService.getTradeHistory().catch(() => []),
			tradeService.getOpenRequests(req.baseService.userId).catch(() => []),
			leaderboardService.getPlayers().catch(() => []),
		]);

		// Compute free-agent pool directly in JS using active rosters already inside `standings`
		// so we don't make two extra Supabase round-trips for team_players + players.
		const claimedNames = new Set(
			standings.flatMap((team) => (team.players || []).map((p) => p.player_name))
		);
		const pool_players =
			claimedNames.size === 0
				? []
				: allPlayers.filter((p) => !claimedNames.has(p.name));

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
