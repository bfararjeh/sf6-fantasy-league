import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
import { TradeService } from '../services/tradeService.js';
import { LeaderboardService } from '../services/leaderboardService.js';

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
		const base = getBaseService(req);
		const tradeService = new TradeService(base);
		const leaderboardService = new LeaderboardService(base);
		const myLeagueId = await base.getMyLeague();

		// Run independent reads in parallel instead of waiting one-by-one.
		// BaseService memoizes getMyLeague() so league-dependent calls share one DB lookup,
		// and leaderboardService.getPlayers() + tradeService.getTradeWindows() hit globalCache!
		const [standings, windows, history, allPlayers, leagueRow] = await Promise.all([
			leaderboardService.getLeaguemateStandings().catch(() => []),
			tradeService.getTradeWindows().catch(() => []),
			tradeService.getTradeHistory().catch(() => []),
			leaderboardService.getPlayers().catch(() => []),
			myLeagueId
				? /** @type {Promise<{ draft_complete?: boolean } | null>} */ (
						base
							.verifyQuery(
								base.supabase
									.from('leagues')
									.select('draft_complete')
									.eq('league_id', myLeagueId)
									.single(),
							)
							.catch(() => null)
					)
				: Promise.resolve(null),
		]);

		const nowMs = Date.now();
		const activeWindow = windows.find(
			(w) => new Date(w.start_date).getTime() <= nowMs && nowMs <= new Date(w.end_date).getTime(),
		);
		const requests = await tradeService
			.getOpenRequests(base.userId, activeWindow ? activeWindow.id : null)
			.catch(() => []);

		// Compute free-agent pool directly in JS using active rosters already inside `standings`
		// so we don't make two extra Supabase round-trips for team_players + players.
		const claimedNames = new Set(
			standings.flatMap((team) => (team.players || []).map((p) => p.player_name)),
		);
		const pool_players =
			claimedNames.size === 0 ? [] : allPlayers.filter((p) => !claimedNames.has(p.name));

		res.json({
			in_league: Boolean(myLeagueId),
			draft_complete: Boolean(leagueRow?.draft_complete),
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

router.post('/pool', async (req, res, next) => {
	try {
		const { give_player, receive_player } = req.body || {};
		const service = new TradeService(getBaseService(req));
		await service.createPoolRequest(give_player, receive_player);
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

router.post('/request', async (req, res, next) => {
	try {
		const { receiver_id, initiator_player, receiver_player } = req.body || {};
		const base = getBaseService(req);
		const service = new TradeService(base);
		await service.createPlayerRequest(base.userId, receiver_id, initiator_player, receiver_player);
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

router.post('/request/:requestId/accept', async (req, res, next) => {
	try {
		const service = new TradeService(getBaseService(req));
		await service.acceptRequest(req.params.requestId);
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

router.post('/request/:requestId/reject', async (req, res, next) => {
	try {
		const service = new TradeService(getBaseService(req));
		await service.rejectRequest(req.params.requestId);
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

router.delete('/request/:requestId', async (req, res, next) => {
	try {
		const service = new TradeService(getBaseService(req));
		await service.deleteRequest(req.params.requestId);
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

export default router;
