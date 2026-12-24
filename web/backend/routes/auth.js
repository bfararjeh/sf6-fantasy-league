import { Router } from 'express';
import multer from 'multer';
import { evictAuthToken, getBaseService, requireAuth } from '../middleware/auth.js';
import { AuthService } from '../services/authService.js';
import { SignupService } from '../services/signupService.js';
import { ImageCacheService } from '../services/imageCacheService.js';

const router = Router();
const upload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 10 * 1024 * 1024 },
});

/**
 * Marks an unknown thrown value with an HTTP status before forwarding to Express's error middleware.
 *
 * @param {unknown} err
 * @param {number} defaultStatus
 * @returns {import('../types.js').HttpError}
 */
function withStatus(err, defaultStatus) {
	/** @type {import('../types.js').HttpError} */
	const out = err instanceof Error ? err : new Error(String(err));
	out.status = out.status || defaultStatus;
	return out;
}

router.post('/login', async (req, res, next) => {
	try {
		const { email, password } = req.body || {};
		const session = await AuthService.login(email, password);
		res.json(session);
	} catch (err) {
		next(withStatus(err, 400));
	}
});

router.post('/signup', async (req, res, next) => {
	try {
		const { email, password, manager_name } = req.body || {};
		const service = new SignupService();
		await service.signup(email, password, manager_name);
		res.json({ success: true });
	} catch (err) {
		next(withStatus(err, 400));
	}
});

router.post('/refresh', async (req, res, next) => {
	try {
		const { refresh_token } = req.body || {};
		const session = await AuthService.loginWithToken(refresh_token);
		res.json(session);
	} catch (err) {
		const out = withStatus(err, 401);
		out.status = 401;
		next(out);
	}
});

router.post('/forgot-password', async (req, res, next) => {
	try {
		const { email, redirect_to } = req.body || {};
		await AuthService.requestPasswordReset(
			email,
			typeof redirect_to === 'string' ? redirect_to : undefined,
		);
		res.json({ success: true });
	} catch (err) {
		next(withStatus(err, 400));
	}
});

router.post('/logout', (req, res) => {
	const authHeader = req.headers.authorization || '';
	if (authHeader.startsWith('Bearer ')) {
		evictAuthToken(authHeader.slice(7).trim());
	}
	res.json({ success: true });
});

router.get('/me', requireAuth, async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const [username, league_id, team_id] = await Promise.all([
			base.getMyUsername(),
			base.getMyLeague(),
			base.getMyTeam(),
		]);
		res.json({
			user_id: base.userId,
			username,
			league_id,
			team_id,
		});
	} catch (err) {
		next(err);
	}
});

router.post('/avatar', requireAuth, upload.single('avatar'), async (req, res, next) => {
	try {
		const base = getBaseService(req);
		if (!req.file?.buffer) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('No avatar image file provided.');
			err.status = 400;
			throw err;
		}
		await base.assignAvatar(req.file.buffer);
		ImageCacheService.invalidate('avatars', `${base.userId}.webp`);
		res.json({ success: true });
	} catch (err) {
		next(withStatus(err, 400));
	}
});

export default router;
