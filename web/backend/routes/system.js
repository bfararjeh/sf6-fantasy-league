import { Router } from 'express';
import { getBaseService, requireAuth } from '../middleware/auth.js';

const router = Router();
export const CLIENT_VERSION = '2.0.0';

/**
 * @param {unknown} raw
 * @returns {number[]}
 */
function parseReleaseTuple(raw) {
	const clean = String(raw || '0.0.0')
		.replace(/"/g, '')
		.trim();
	return clean.split('.').map((n) => parseInt(n, 10) || 0);
}

/**
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number}
 */
function compareTuples(a, b) {
	const len = Math.max(a.length, b.length);
	for (let i = 0; i < len; i++) {
		const av = a[i] ?? 0;
		const bv = b[i] ?? 0;
		if (av > bv) return 1;
		if (av < bv) return -1;
	}
	return 0;
}

router.get('/state', requireAuth, async (req, res) => {
	try {
		const state = await getBaseService(req).getSystemState();
		if (!state) {
			return res.json({
				blocking: true,
				warning_message: 'ERROR: Unable to connect to database: Missing system state.',
				prompt_message: null,
				banner_message: null,
				version: CLIENT_VERSION,
				min_version: CLIENT_VERSION,
				updated_at: null,
			});
		}

		let blocking = Boolean(state.blocking);
		let warning_message = /** @type {string | null} */ (state.warning_message || null);
		/** @type {string | null} */
		let prompt_message = null;

		const clientTuple = parseReleaseTuple(CLIENT_VERSION);
		const minTuple = parseReleaseTuple(state.min_version);
		const latestTuple = parseReleaseTuple(state.version);

		const cleanMin = String(state.min_version || '')
			.replace(/"/g, '')
			.trim();
		const cleanLatest = String(state.version || '')
			.replace(/"/g, '')
			.trim();

		if (compareTuples(minTuple, clientTuple) > 0 || latestTuple[0] > clientTuple[0]) {
			blocking = true;
			warning_message =
				`This version is no longer supported. You can download the latest version ` +
				`(${cleanMin}) at: https://fararjeh-fgc.com/fantasysf6`;
		} else if (compareTuples(latestTuple, clientTuple) > 0) {
			prompt_message =
				`A new version (${cleanLatest}) is available at: ` + `https://fararjeh-fgc.com/fantasysf6`;
		}

		res.json({
			blocking,
			warning_message,
			prompt_message,
			banner_message: state.banner_message || null,
			version: state.version,
			min_version: state.min_version,
			updated_at: state.updated_at,
		});
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		res.json({
			blocking: true,
			warning_message: `ERROR: Unable to connect to database: ${msg}`,
			prompt_message: null,
			banner_message: null,
			version: CLIENT_VERSION,
			min_version: CLIENT_VERSION,
			updated_at: null,
		});
	}
});

export default router;
