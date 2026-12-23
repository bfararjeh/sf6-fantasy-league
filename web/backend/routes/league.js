import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';
import { LeagueService } from '../services/leagueService.js';
import { TeamService } from '../services/teamService.js';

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
		const leagueService = new LeagueService(base);
		const teamService = new TeamService(base);

		/** @type {import('../types.js').LeagueInfo | null} */
		let league = null;
		/** @type {import('../types.js').TeamInfo | null} */
		let team = null;
		/** @type {Record<string, unknown>[]} */
		let history = [];
		/** @type {Record<string, unknown>[]} */
		let chat = [];
		/** @type {string[]} */
		let taken_players = [];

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
				/** @type {Promise<{ player_name: string }[]>} */
				const takenPromise = league.draft_complete
					? Promise.resolve([])
					: base
							.verifyQuery(
								base.supabase
									.from('team_players')
									.select('player_name')
									.eq('league_id', league.league_id)
									.is('left_at', null),
							)
							.catch(() => /** @type {{ player_name: string }[]} */ ([]));

				const [h, c, takenRows] = await Promise.all([
					leagueService.getLeagueHistory(),
					leagueService.getLeagueChat(),
					takenPromise,
				]);
				history = h;
				chat = c;
				taken_players = [...new Set((takenRows || []).map((r) => r.player_name))];
			} catch {
				history = [];
				chat = [];
				taken_players = [];
			}
		}

		res.json({ league, team, history, chat, taken_players });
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
		next(badRequest(err));
	}
});

router.post('/join', async (req, res, next) => {
	try {
		const { league_id } = req.body || {};
		const service = new LeagueService(getBaseService(req));
		await service.joinLeague(league_id);
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

router.post('/leave', async (req, res, next) => {
	try {
		const service = new LeagueService(getBaseService(req));
		await service.leaveLeague();
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

router.post('/draft-order', async (req, res, next) => {
	try {
		const { ordered_usernames } = req.body || {};
		const service = new LeagueService(getBaseService(req));
		await service.assignDraftOrder(ordered_usernames);
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

router.post('/begin-draft', async (req, res, next) => {
	try {
		const service = new LeagueService(getBaseService(req));
		await service.beginDraft();
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

router.post('/reset-draft', async (req, res, next) => {
	try {
		const service = new LeagueService(getBaseService(req));
		await service.resetDraft();
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
	}
});

router.post('/forfeit', async (req, res, next) => {
	try {
		const { forfeit } = req.body || {};
		const service = new LeagueService(getBaseService(req));
		await service.setForfeit(forfeit);
		res.json({ success: true });
	} catch (err) {
		next(badRequest(err));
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
		next(badRequest(err));
	}
});

export default router;
