import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
import { TradeService } from '../services/tradeService.js';
import { LeaderboardService } from '../services/leaderboardService.js';
import { toClientError } from '../utils/httpError.js';

const router = Router();
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
router.use(requireAuth);

router.get('/', async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const tradeService = new TradeService(base);
		const leaderboardService = new LeaderboardService(base);
		const [leagues, myLeagueId] = await Promise.all([base.getMyLeagues(), base.getMyLeague()]);

		if (!myLeagueId) {
			const windows = await tradeService.getTradeWindows();
			return res.json({
				in_league: false,
				draft_complete: false,
				standings: [],
				windows,
				history: [],
				requests: [],
				pool_players: [],
			});
		}

		const activeLeague = leagues.find((l) => l.league_id === myLeagueId) || null;
		if (!activeLeague?.draft_complete) {
			return res.json({
				in_league: true,
				draft_complete: false,
				standings: [],
				windows: [],
				history: [],
				requests: [],
				pool_players: [],
			});
		}

		const windows = await tradeService.getTradeWindows();
		const nowMs = Date.now();
		const activeWindow = windows.find(
			(w) => new Date(w.start_date).getTime() <= nowMs && nowMs <= new Date(w.end_date).getTime(),
		);

		// BaseService memoizes getMyLeagues()/getMyLeague(), while getTradeWindows() and getPlayers() hit globalCache.
		const [standings, history, allPlayers, requests] = await Promise.all([
			leaderboardService.getLeaguemateStandings(),
			tradeService.getTradeHistory(),
			leaderboardService.getPlayers(),
			tradeService.getOpenRequests(base.userId, activeWindow ? activeWindow.id : null, myLeagueId),
		]);

		// Compute free-agent pool directly in JS using active rosters already inside `standings`
		// so we don't make two extra Supabase round-trips for team_players + players.
		const claimedNames = new Set(
			standings.flatMap((team) => (team.players || []).map((p) => p.player_name)),
		);
		const pool_players =
			claimedNames.size === 0 ? [] : allPlayers.filter((p) => !claimedNames.has(p.name));

		res.json({
			in_league: true,
			draft_complete: true,
			standings,
			windows,
			history,
			requests,
			pool_players,
		});
	} catch (err) {
		next(toClientError(err, 500));
	}
});

router.post('/pool', async (req, res, next) => {
	try {
		const { give_player, receive_player } = req.body || {};
		const service = new TradeService(getBaseService(req));
		await service.createPoolRequest(give_player, receive_player);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/request', async (req, res, next) => {
	try {
		const { receiver_id, initiator_player, receiver_player, note } = req.body || {};
		const base = getBaseService(req);
		const service = new TradeService(base);
		await service.createPlayerRequest(
			base.userId,
			receiver_id,
			initiator_player,
			receiver_player,
			note ?? null,
		);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/request/:requestId/accept', async (req, res, next) => {
	try {
		const requestId = String(req.params.requestId || '').trim();
		if (!UUID_REGEX.test(requestId)) {
			return res.status(400).json({ error: 'Invalid trade request ID.' });
		}
		const service = new TradeService(getBaseService(req));
		await service.acceptRequest(requestId);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/request/:requestId/reject', async (req, res, next) => {
	try {
		const requestId = String(req.params.requestId || '').trim();
		if (!UUID_REGEX.test(requestId)) {
			return res.status(400).json({ error: 'Invalid trade request ID.' });
		}
		const service = new TradeService(getBaseService(req));
		await service.rejectRequest(requestId);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.delete('/request/:requestId', async (req, res, next) => {
	try {
		const requestId = String(req.params.requestId || '').trim();
		if (!UUID_REGEX.test(requestId)) {
			return res.status(400).json({ error: 'Invalid trade request ID.' });
		}
		const service = new TradeService(getBaseService(req));
		await service.deleteRequest(requestId);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

export default router;
