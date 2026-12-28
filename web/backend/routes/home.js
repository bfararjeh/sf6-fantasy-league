import { Router } from 'express';
import { getBaseService, optionalAuth } from '../middleware/auth.js';
import { EventService } from '../services/eventService.js';
import { LeaderboardService } from '../services/leaderboardService.js';
import { LeagueService } from '../services/leagueService.js';
import { TradeService } from '../services/tradeService.js';
import { globalCache } from '../services/ttlCache.js';
import { toClientError } from '../utils/httpError.js';

const router = Router();
router.use(optionalAuth);

const LAST_EVENT_STANDINGS_TTL_MS = 5 * 60 * 1000;

router.get('/', async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const isAuthed = Boolean(base.userId);
		const leagueService = new LeagueService(base);
		const eventService = new EventService(base);
		const tradeService = new TradeService(base);
		const leaderboardService = new LeaderboardService(base);

		const [leagues, active_league_id, events, windows, top_worldwide] = await Promise.all([
			isAuthed ? leagueService.getMyLeaguesOverview() : Promise.resolve([]),
			isAuthed ? base.getMyLeague() : Promise.resolve(null),
			eventService.getEvents(),
			tradeService.getTradeWindows(),
			leaderboardService.getGlobalLeaderboard(3),
		]);

		const nowMs = Date.now();
		const liveEvent =
			events.find(
				(e) =>
					!e.complete &&
					new Date(e.start_weekend).getTime() <= nowMs &&
					nowMs <= new Date(e.end_date).getTime(),
			) || null;
		const upcomingEvent =
			events.find((e) => !e.complete && new Date(e.start_weekend).getTime() > nowMs) || null;

		/** @type {'live' | 'upcoming' | 'season_over'} */
		const event_status = liveEvent ? 'live' : upcomingEvent ? 'upcoming' : 'season_over';
		const next_event = liveEvent || upcomingEvent || null;

		const completedEvents = events.filter((e) => e.complete);
		const lastEventRow =
			completedEvents.length > 0 ? completedEvents[completedEvents.length - 1] : null;

		const active_trade_window =
			windows.find(
				(w) => new Date(w.start_date).getTime() <= nowMs && nowMs <= new Date(w.end_date).getTime(),
			) || null;
		const next_trade_window = windows.find((w) => new Date(w.start_date).getTime() > nowMs) || null;

		/** @type {'active' | 'upcoming' | 'none'} */
		const trade_window_status = active_trade_window
			? 'active'
			: next_trade_window
				? 'upcoming'
				: 'none';

		const [lastEventStandingsRaw, incomingTradeRowsRaw] = await Promise.all([
			lastEventRow
				? globalCache.getOrFetch(
						`home_event_standings:${lastEventRow.id}`,
						LAST_EVENT_STANDINGS_TTL_MS,
						() => eventService.getEventStandings(lastEventRow.id),
					)
				: Promise.resolve(null),
			active_trade_window && leagues.length > 0
				? base.verifyQuery(
						base.supabase
							.from('trade_requests')
							.select('league_id')
							.eq('receiver_id', base.userId)
							.eq('trade_window_id', active_trade_window.id)
							.in(
								'league_id',
								leagues.map((l) => l.league_id),
							),
					)
				: Promise.resolve([]),
		]);

		/** @type {import('../types.js').LastEventSummary | null} */
		const last_event = lastEventRow
			? {
					event: lastEventRow,
					standings: (lastEventStandingsRaw || [])
						.filter((row) => typeof row.rank === 'number' && row.rank >= 1 && row.rank <= 16)
						.sort(
							(a, b) =>
								a.rank - b.rank ||
								Number(b.points || 0) - Number(a.points || 0) ||
								String(a.player || '').localeCompare(String(b.player || '')),
						)
						.slice(0, 16),
				}
			: null;

		/** @type {import('../types.js').HomeNotification[]} */
		const notifications = [];
		const leagueNameById = new Map(leagues.map((l) => [l.league_id, l.league_name]));

		for (const league of leagues) {
			if (league.locked && !league.draft_complete && league.pick_turn === base.userId) {
				notifications.push({
					id: `draft-turn-${league.league_id}`,
					kind: 'draft_turn',
					title: 'Your turn to pick',
					detail: league.league_name,
					href: `/league?league_id=${league.league_id}`,
				});
			}
		}

		if (active_trade_window) {
			/** @type {Map<string, number>} */
			const incomingByLeague = new Map();
			const tradeRows = /** @type {{ league_id: string }[]} */ (incomingTradeRowsRaw || []);
			for (const row of tradeRows) {
				incomingByLeague.set(row.league_id, (incomingByLeague.get(row.league_id) || 0) + 1);
			}
			for (const [leagueId, count] of incomingByLeague.entries()) {
				notifications.push({
					id: `trade-req-${leagueId}`,
					kind: 'trade_request',
					title: count === 1 ? '1 incoming trade offer' : `${count} incoming trade offers`,
					detail: leagueNameById.get(leagueId) || 'League',
					href: `/trades?league_id=${leagueId}`,
				});
			}
		}

		for (const league of leagues) {
			if (
				!league.locked &&
				!league.draft_complete &&
				league.league_owner === base.userId &&
				league.member_count >= 2
			) {
				notifications.push({
					id: `draft-ready-${league.league_id}`,
					kind: 'draft_ready',
					title: 'Ready to start draft',
					detail: `${league.league_name} (${league.member_count} members)`,
					href: `/league?league_id=${league.league_id}`,
				});
			}
		}

		res.json({
			leagues,
			active_league_id,
			event_status,
			next_event,
			last_event,
			trade_window_status,
			active_trade_window,
			next_trade_window,
			top_worldwide,
			notifications,
		});
	} catch (err) {
		next(toClientError(err, 500));
	}
});

export default router;
