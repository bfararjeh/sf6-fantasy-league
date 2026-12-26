import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../db/supabaseClient.js';
import {
	evictAuthToken,
	evictUserTokens,
	getBaseService,
	getCachedTokenUserId,
	requireAuth,
} from '../middleware/auth.js';
import { AuthService } from '../services/authService.js';
import { SignupService } from '../services/signupService.js';
import { ImageCacheService } from '../services/imageCacheService.js';
import { toClientError } from '../utils/httpError.js';

const router = Router();

/**
 * Creates a standard JSON IP rate limiter that skips automated test runs.
 *
 * @param {number} windowMs
 * @param {number} max
 */
function createLimiter(windowMs, max) {
	return rateLimit({
		windowMs,
		max,
		standardHeaders: true,
		legacyHeaders: false,
		skip: () => process.env.NODE_ENV === 'test',
		message: { error: 'Too many requests. Please wait a few minutes and try again.' },
	});
}

const authLimiter = createLimiter(15 * 60 * 1000, 20);
const passwordResetLimiter = createLimiter(15 * 60 * 1000, 5);
const avatarLimiter = createLimiter(15 * 60 * 1000, 20);
const sessionLimiter = createLimiter(15 * 60 * 1000, 60);

const upload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
});

/**
 * Parses a single `avatar` multipart field and converts Multer size/upload errors to 413/400.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function uploadAvatarMiddleware(req, res, next) {
	upload.single('avatar')(req, res, (err) => {
		if (!err) return next();
		if (err instanceof multer.MulterError) {
			/** @type {import('../types.js').HttpError} */
			const httpErr = new Error(
				err.code === 'LIMIT_FILE_SIZE'
					? 'Avatar image must be 10MB or smaller.'
					: err.message || 'Invalid avatar upload.',
			);
			httpErr.status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
			return next(httpErr);
		}
		return next(toClientError(err, 400));
	});
}

router.post('/login', authLimiter, async (req, res, next) => {
	try {
		const { email, password } = req.body || {};
		const session = await AuthService.login(email, password);
		res.json(session);
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/signup', authLimiter, async (req, res, next) => {
	try {
		const { email, password, manager_name } = req.body || {};
		const service = new SignupService();
		await service.signup(email, password, manager_name);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/refresh', sessionLimiter, async (req, res, next) => {
	try {
		const { refresh_token } = req.body || {};
		const session = await AuthService.loginWithToken(refresh_token);
		res.json(session);
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		const isTransient = /fetch failed|econnrefused|enotfound|etimedout|timeout|network/i.test(msg);
		const out = toClientError(err, isTransient ? 503 : 401);
		if (!isTransient && out.status === 400) out.status = 401;
		next(out);
	}
});

router.post('/forgot-password', passwordResetLimiter, async (req, res, next) => {
	try {
		const { email } = req.body || {};
		const frontendOrigin = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
			.split(',')[0]
			.trim()
			.replace(/\/$/, '');
		const redirectTo = `${frontendOrigin}/reset-password`;
		await AuthService.requestPasswordReset(email, redirectTo);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/reset-password', passwordResetLimiter, async (req, res, next) => {
	try {
		const { access_token, token_hash, new_password } = req.body || {};
		const result = await AuthService.completePasswordReset({
			accessToken: access_token ?? null,
			tokenHash: token_hash ?? null,
			newPassword: new_password,
		});
		if (typeof access_token === 'string' && access_token.trim()) {
			evictAuthToken(access_token.trim());
		}
		if (result?.userId) {
			evictUserTokens(result.userId);
		}
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/update-password', authLimiter, requireAuth, async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const { current_password, new_password } = req.body || {};
		await AuthService.verifyCurrentPasswordAndUpdate(
			base.accessToken || '',
			current_password,
			new_password,
		);
		evictUserTokens(base.userId);
		res.json({ success: true });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.get('/preferences', requireAuth, async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const prefs = await base.getPreferences();
		res.json(prefs);
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.patch('/preferences', requireAuth, async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const { trade_email_opt_in } = req.body || {};
		if (typeof trade_email_opt_in !== 'boolean') {
			throw new Error('trade_email_opt_in must be a boolean.');
		}
		const updated = await base.setTradeEmailOptIn(trade_email_opt_in);
		res.json({ trade_email_opt_in: updated });
	} catch (err) {
		next(toClientError(err, 400));
	}
});

router.post('/logout', sessionLimiter, async (req, res) => {
	const authHeader = req.headers.authorization || '';
	const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
	if (accessToken) {
		const cachedUserId = getCachedTokenUserId(accessToken);
		evictAuthToken(accessToken);
		if (cachedUserId) {
			evictUserTokens(cachedUserId);
		}
		try {
			const upstreamRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/logout`, {
				method: 'POST',
				headers: {
					apikey: SUPABASE_ANON_KEY,
					Authorization: `Bearer ${accessToken}`,
				},
				signal: AbortSignal.timeout(5000),
			});
			if (upstreamRes.ok) {
				const sub = AuthService.extractJwtSubject(accessToken);
				if (sub) evictUserTokens(sub);
			}
		} catch {
			// Still return success after local eviction if upstream logout fails or times out.
		}
	}
	res.json({ success: true });
});

router.get('/me', requireAuth, async (req, res, next) => {
	try {
		const base = getBaseService(req);
		const [username, leagues, league_id, team_id, prefs] = await Promise.all([
			base.getMyUsername(),
			base.getMyLeagues(),
			base.getMyLeague(),
			base.getMyTeam(),
			base.getPreferences(),
		]);
		res.json({
			user_id: base.userId,
			username,
			leagues,
			league_id,
			team_id,
			trade_email_opt_in: prefs.trade_email_opt_in,
		});
	} catch (err) {
		next(err);
	}
});

router.post(
	'/avatar',
	avatarLimiter,
	requireAuth,
	uploadAvatarMiddleware,
	async (req, res, next) => {
		try {
			const base = getBaseService(req);
			if (!req.file?.buffer) {
				/** @type {import('../types.js').HttpError} */
				const err = new Error('No avatar image file provided.');
				err.status = 400;
				throw err;
			}
			const compressed = await base.assignAvatar(req.file.buffer);
			ImageCacheService.put('avatars', `${base.userId}.webp`, compressed, 'image/webp');
			res.json({ success: true });
		} catch (err) {
			next(toClientError(err, 400));
		}
	},
);

export default router;
