import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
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
		next(err);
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
		next(err);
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
				leagues,
			});
		}

		const myTeamId = await base.getMyTeam();
		/** @type {Promise<{ player_name: string }[]>} */
		const takenPromise = base.verifyQuery(
			base.supabase
				.from('team_players')
				.select('player_name')
				.eq('league_id', myLeagueId)
				.is('left_at', null),
		);

		const [league, team, history, chat, takenRows] = await Promise.all([
			leagueService.getFullLeagueInfo(),
			myTeamId ? teamService.getFullTeamInfo() : Promise.resolve(null),
			leagueService.getLeagueHistory(),
			leagueService.getLeagueChat(),
			takenPromise,
		]);

		const draft_board =
			league.locked && !league.draft_complete ? await leagueService.getDraftBoard(myLeagueId) : [];

		const taken_players = league.draft_complete
			? []
			: [...new Set((takenRows || []).map((r) => r.player_name))];

		res.json({ league, team, history, chat, taken_players, draft_board, leagues });
	} catch (err) {
		next(err);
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
		next(err);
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
