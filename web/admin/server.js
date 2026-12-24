import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { getAdminClient } from './db/adminClient.js';
import { appendEvent, listDistributions, listEvents } from './services/eventHandler.js';
import { listPlayers, previewScores, submitScores } from './services/scoreHandler.js';
import {
	createPlayer,
	createTradeWindow,
	deleteTradeWindow,
	getLatestSystemState,
	listRegions,
	listTradeWindows,
	publishSystemState,
	runComputeGlobalStats,
	runMasterUpdate,
	setPlayerQualified,
	startNewSeason,
} from './services/adminToolsHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

/**
 * Checks whether an incoming `Host` header belongs to loopback (`127.0.0.1` or `localhost`).
 *
 * @param {string | undefined} hostHeader
 * @returns {boolean}
 */
export function isAllowedLocalHost(hostHeader) {
	if (!hostHeader) return false;
	const hostname = String(hostHeader).split(':')[0].toLowerCase();
	return hostname === '127.0.0.1' || hostname === 'localhost';
}

/**
 * Blocks cross-site state-changing browser requests using `Origin` header validation.
 *
 * @param {string | undefined} originHeader
 * @returns {boolean}
 */
export function isAllowedOrigin(originHeader) {
	// Same-origin non-browser tools (curl / Node fetch) omit Origin; browsers include it on POST.
	if (!originHeader) return true;
	try {
		const url = new URL(originHeader);
		return url.hostname === '127.0.0.1' || url.hostname === 'localhost';
	} catch {
		return false;
	}
}

/**
 * Builds the local-only admin Express server.
 *
 * @param {() => import('@supabase/supabase-js').SupabaseClient} [clientProvider]
 * @returns {import('express').Express}
 */
export function createAdminApp(clientProvider = getAdminClient) {
	const app = express();
	app.use(express.json({ limit: '1mb' }));

	// Localhost-only guard against DNS rebinding, framing, and cross-site requests
	app.use((req, res, next) => {
		res.setHeader('X-Frame-Options', 'DENY');
		if (!isAllowedLocalHost(req.headers.host)) {
			return res.status(403).json({ error: 'Forbidden host' });
		}
		if (req.method !== 'GET' && req.method !== 'HEAD' && !isAllowedOrigin(req.headers.origin)) {
			return res.status(403).json({ error: 'Forbidden origin' });
		}
		return next();
	});

	app.get('/api/health', (_req, res) => {
		try {
			clientProvider();
			return res.json({ ok: true, configured: true });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(503).json({ ok: false, configured: false, error: message });
		}
	});

	// Fail closed: refuse to serve the admin UI or API endpoints unless credentials are configured.
	app.use((_req, res, next) => {
		try {
			clientProvider();
			return next();
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(503).json({ error: `Admin server not configured: ${message}` });
		}
	});

	app.get('/api/events', async (_req, res) => {
		try {
			const events = await listEvents(clientProvider());
			return res.json({ events });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(500).json({ error: message });
		}
	});

	app.post('/api/events', async (req, res) => {
		try {
			const event = await appendEvent(clientProvider(), req.body ?? {});
			return res.status(201).json({ event });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(400).json({ error: message });
		}
	});

	app.get('/api/distributions', async (_req, res) => {
		try {
			const distributions = await listDistributions(clientProvider());
			return res.json({ distributions });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(500).json({ error: message });
		}
	});

	app.get('/api/players', async (_req, res) => {
		try {
			const players = await listPlayers(clientProvider());
			return res.json({ players });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(500).json({ error: message });
		}
	});

	app.post('/api/scores/preview', async (req, res) => {
		try {
			const preview = await previewScores(clientProvider(), req.body ?? {});
			return res.json(preview);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(400).json({ error: message });
		}
	});

	app.post('/api/scores/submit', async (req, res) => {
		try {
			const result = await submitScores(clientProvider(), req.body ?? {});
			return res.json(result);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(400).json({ error: message });
		}
	});

	app.get('/api/regions', async (_req, res) => {
		try {
			const regions = await listRegions(clientProvider());
			return res.json({ regions });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(500).json({ error: message });
		}
	});

	app.post('/api/players', async (req, res) => {
		try {
			const player = await createPlayer(clientProvider(), req.body ?? {});
			return res.status(201).json({ player });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(400).json({ error: message });
		}
	});

	app.patch('/api/players/:name/qualified', async (req, res) => {
		try {
			const player = await setPlayerQualified(clientProvider(), {
				name: req.params.name,
				qualified: req.body?.qualified,
			});
			return res.json({ player });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(400).json({ error: message });
		}
	});

	app.get('/api/trade-windows', async (_req, res) => {
		try {
			const windows = await listTradeWindows(clientProvider());
			return res.json({ windows });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(500).json({ error: message });
		}
	});

	app.post('/api/trade-windows', async (req, res) => {
		try {
			const window = await createTradeWindow(clientProvider(), req.body ?? {});
			return res.status(201).json({ window });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(400).json({ error: message });
		}
	});

	app.delete('/api/trade-windows/:id', async (req, res) => {
		try {
			const deleted = await deleteTradeWindow(clientProvider(), req.params.id);
			return res.json({ deleted });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(400).json({ error: message });
		}
	});

	app.get('/api/system-state', async (_req, res) => {
		try {
			const state = await getLatestSystemState(clientProvider());
			return res.json({ state });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(500).json({ error: message });
		}
	});

	app.post('/api/system-state', async (req, res) => {
		try {
			const state = await publishSystemState(clientProvider(), req.body ?? {});
			return res.status(201).json({ state });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(400).json({ error: message });
		}
	});

	app.post('/api/maintenance/master-update', async (_req, res) => {
		try {
			await runMasterUpdate(clientProvider());
			return res.json({ success: true });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(500).json({ error: message });
		}
	});

	app.post('/api/maintenance/global-stats', async (_req, res) => {
		try {
			await runComputeGlobalStats(clientProvider());
			return res.json({ success: true });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return res.status(500).json({ error: message });
		}
	});

	app.post('/api/maintenance/new-season', async (req, res) => {
		try {
			const summary = await startNewSeason(clientProvider(), req.body ?? {});
			return res.json({ success: true, summary });
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			const status = message.includes('Confirmation') ? 400 : 500;
			return res.status(status).json({ error: message });
		}
	});

	app.use(express.static(PUBLIC_DIR));

	return app;
}

const isEntrypoint =
	process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
	try {
		getAdminClient();
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		console.error(`Refusing to start SF6 Fantasy Admin: ${message}`);
		process.exit(1);
	}

	const port = Number(process.env.ADMIN_PORT || 3002);
	const app = createAdminApp();
	app.listen(port, '127.0.0.1', () => {
		console.log(`SF6 Fantasy Admin running locally at http://127.0.0.1:${port}`);
	});
}
