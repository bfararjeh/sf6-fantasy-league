import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../middleware/auth.js";
import { AuthService } from "../services/authService.js";
import { SignupService } from "../services/signupService.js";
import { ImageCacheService } from "../services/imageCacheService.js";

const router = Router();
const upload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 10 * 1024 * 1024 },
});

router.post("/login", async (req, res, next) => {
	try {
		const { email, password } = req.body || {};
		const session = await AuthService.login(email, password);
		res.json(session);
	} catch (err) {
		err.status = err.status || 400;
		next(err);
	}
});

router.post("/signup", async (req, res, next) => {
	try {
		const { email, password, manager_name } = req.body || {};
		const service = new SignupService();
		await service.signup(email, password, manager_name);
		res.json({ success: true });
	} catch (err) {
		err.status = err.status || 400;
		next(err);
	}
});

router.post("/refresh", async (req, res, next) => {
	try {
		const { refresh_token } = req.body || {};
		const session = await AuthService.loginWithToken(refresh_token);
		res.json(session);
	} catch (err) {
		err.status = 401;
		next(err);
	}
});

router.get("/me", requireAuth, async (req, res, next) => {
	try {
		const [username, league_id, team_id] = await Promise.all([
			req.baseService.getMyUsername(),
			req.baseService.getMyLeague(),
			req.baseService.getMyTeam(),
		]);
		res.json({
			user_id: req.baseService.userId,
			username,
			league_id,
			team_id,
		});
	} catch (err) {
		next(err);
	}
});

router.post("/avatar", requireAuth, upload.single("avatar"), async (req, res, next) => {
	try {
		if (!req.file?.buffer) {
			const err = new Error("No avatar image file provided.");
			err.status = 400;
			throw err;
		}
		await req.baseService.assignAvatar(req.file.buffer);
		ImageCacheService.invalidate("avatars", `${req.baseService.userId}.webp`);
		res.json({ success: true });
	} catch (err) {
		err.status = err.status || 400;
		next(err);
	}
});

export default router;
