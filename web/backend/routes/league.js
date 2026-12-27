import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
import { LeaderboardService } from '../services/leaderboardService.js';
import { LeagueService } from '../services/leagueService.js';
import { TeamService } from '../services/teamService.js';
import { toClientError } from '../utils/httpError.js';

const router = Router();
router.use(requireAuth);

router.get('/list', async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const [leagues, active_league_id] = await Promise.all([
			base.getMyLeagues(),
			base.getMyLeague(),
		]);
		res.json({ leagues, active_league_id });
	} catch (err) {
		next(toClientError(err, 500));
	}
});

router.get('/overview', async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const service = new LeagueService(base);
		const [leagues, active_league_id] = await Promise.all([
			service.getMyLeaguesOverview(),
			base.getMyLeague(),
		]);
		res.json({ leagues, active_league_id });
	} catch (err) {
		next(toClientError(err, 500));
	}
});

router.get('/', async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const leagueService = new LeagueService(base);
		const teamService = new TeamService(base);

		const [leagues, myLeagueId] = await Promise.all([base.getMyLeagues(), base.getMyLeague()]);
		if (!myLeagueId) {
			return res.json({
				league: null,
				team: null,
				history: [],
				chat: [],
				taken_players: [],
				draft_board: [],
				standings: [],
				leagues,
				players: [],
			});
		}

		const activeSummary = leagues.find((l) => l.league_id === myLeagueId) || null;
		const isDrafting = Boolean(activeSummary?.locked && !activeSummary?.draft_complete);
		const isComplete = Boolean(activeSummary?.draft_complete);
		const leaderboardService = new LeaderboardService(base);

		let [league, team, history, chat, draft_board, players, standings] = await Promise.all([
			leagueService.getFullLeagueInfo(),
			base.getMyTeam().then((tid) => (tid ? teamService.getFullTeamInfo() : null)),
			leagueService.getLeagueHistory(),
			leagueService.getLeagueChat(),
			isDrafting ? leagueService.getDraftBoard(myLeagueId) : Promise.resolve([]),
			isDrafting ? leaderboardService.getPlayers() : Promise.resolve([]),
			isComplete ? leaderboardService.getLeaguemateStandings() : Promise.resolve([]),
		]);

		const needDraft = Boolean(league.locked && !league.draft_complete);
		const needStandings = Boolean(league.draft_complete);
		if (needDraft && !isDrafting) {
			[draft_board, players] = await Promise.all([
				leagueService.getDraftBoard(myLeagueId),
				leaderboardService.getPlayers(),
			]);
		} else if (!needDraft) {
			draft_board = [];
			players = [];
		}

		if (needStandings && !isComplete) {
			standings = await leaderboardService.getLeaguemateStandings();
		} else if (!needStandings) {
			standings = [];
		}

		const taken_players = needDraft
			? [...new Set(draft_board.flatMap((entry) => entry.picks.map((p) => p.player_name)))]
			: [];

		res.json({
			league,
			team,
			history,
			chat,
			taken_players,
			draft_board,
			standings,
			leagues,
			players,
		});
	} catch (err) {
		next(toClientError(err, 500));
	}
});

router.post('/create', async (req, res, next) => {
	try {
		const { league_name } = req.body || {};
		const service = new LeagueService(getBaseService(req));
		const league_id = await service.createThenJoinLeague(league_name);
		res.json({ league_id });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/join', async (req, res, next) => {
	try {
		const { league_id } = req.body || {};
		const service = new LeagueService(getBaseService(req));
		await service.joinLeague(league_id);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/leave', async (req, res, next) => {
	try {
		const service = new LeagueService(getBaseService(req));
		await service.leaveLeague();
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/kick', async (req, res, next) => {
	try {
		const { target_user_id } = req.body || {};
		const service = new LeagueService(getBaseService(req));
		await service.kickMember(target_user_id);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/draft-order', async (req, res, next) => {
	try {
		const { ordered_usernames } = req.body || {};
		const service = new LeagueService(getBaseService(req));
		await service.assignDraftOrder(ordered_usernames);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/begin-draft', async (req, res, next) => {
	try {
		const service = new LeagueService(getBaseService(req));
		await service.beginDraft();
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/reset-draft', async (req, res, next) => {
	try {
		const service = new LeagueService(getBaseService(req));
		await service.resetDraft();
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/forfeit', async (req, res, next) => {
	try {
		const { forfeit } = req.body || {};
		const service = new LeagueService(getBaseService(req));
		await service.setForfeit(forfeit);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.get('/chat', async (req, res, next) => {
	try {
		const service = new LeagueService(getBaseService(req));
		const chat = await service.getLeagueChat();
		res.json({ chat });
	} catch (err) {
		next(toClientError(err, 500));
	}
});

router.post('/chat', async (req, res, next) => {
	try {
		const { message } = req.body || {};
		const base = getBaseService(req);
		const service = new LeagueService(base);
		const sender = await base.getMyUsername();
		await service.sendChatMessage(message, sender);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

export default router;
