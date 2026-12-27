import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import express from 'express';
import cors from 'cors';

import authRoutes from './routes/auth.js';
import systemRoutes from './routes/system.js';
import homeRoutes from './routes/home.js';
import leagueRoutes from './routes/league.js';
import teamRoutes from './routes/team.js';
import leaderboardRoutes from './routes/leaderboard.js';
import eventsRoutes from './routes/events.js';
import tradesRoutes from './routes/trades.js';
import imagesRoutes from './routes/images.js';
import { toClientError } from './utils/httpError.js';

/**
 * Builds and configures the Express API application.
 *
 * @returns {import('express').Express}
 */
export function createApp() {
	const app = express();
	app.set('case sensitive routing', true);
	app.set('trust proxy', 1);

	const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
		.split(',')
		.map((o) => o.trim())
		.filter(Boolean);
	const corsOrigin =
		allowedOrigins.length === 0
			? 'http://localhost:5173'
			: allowedOrigins.length === 1
				? allowedOrigins[0]
				: allowedOrigins;

	app.use(
		cors({
			origin: corsOrigin,
			credentials: true,
		}),
	);
	app.use(express.json());

	app.get('/api/health', (_req, res) => {
		res.json({ ok: true, service: 'sf6-fantasy-league-backend' });
	});

	app.use('/api/auth', authRoutes);
	app.use('/api/system', systemRoutes);
	app.use('/api/home', homeRoutes);
	app.use('/api/league', leagueRoutes);
	app.use('/api/team', teamRoutes);
	app.use('/api/leaderboard', leaderboardRoutes);
	app.use('/api/events', eventsRoutes);
	app.use('/api/trades', tradesRoutes);
	app.use('/api/images', imagesRoutes);

	app.use(
		/**
		 * Centralized JSON error formatter for route handlers.
		 *
		 * @param {import('./types.js').HttpError} err
		 * @param {import('express').Request} _req
		 * @param {import('express').Response} res
		 * @param {import('express').NextFunction} next
		 */
		(err, _req, res, next) => {
			if (res.headersSent) {
				return next(err);
			}
			const normalized = toClientError(err, 500);
			const status = normalized.status || 500;
			res.status(status).json({ error: normalized.message || 'Internal server error' });
		},
	);

	return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
	const PORT = Number(process.env.PORT || 3001);
	const app = createApp();
	app.listen(PORT, () => {
		console.log(`SF6 Fantasy League backend listening on http://localhost:${PORT}`);
	});
}
