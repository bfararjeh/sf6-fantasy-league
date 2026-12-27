import { formatCountdown, formatUtcTimestamp } from '$lib/utils/misc.js';

/**
 * @param {import('$lib/types.js').TradeWindow[]} windows
 * @param {number} nowMs
 * @returns {import('$lib/types.js').TradeWindow | null}
 */
export function findCurrentWindow(windows, nowMs) {
	return (
		windows.find((w) => {
			const s = new Date(w.start_date).getTime();
			const e = new Date(w.end_date).getTime();
			return s <= nowMs && nowMs <= e;
		}) || null
	);
}

/**
 * @param {import('$lib/types.js').TradeWindow[]} windows
 * @param {number} nowMs
 * @returns {import('$lib/types.js').TradeWindow | null}
 */
export function findNextWindow(windows, nowMs) {
	const sorted = [...windows].sort(
		(a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime(),
	);
	return sorted.find((w) => new Date(w.start_date).getTime() > nowMs) || null;
}

/**
 * @param {import('$lib/types.js').TradeWindow | null} currentWindow
 * @param {import('$lib/types.js').TradeRow[]} history
 * @param {string | null} myUserId
 * @returns {number}
 */
export function countRemainingTrades(currentWindow, history, myUserId) {
	if (!currentWindow) return 0;
	const used = history.filter(
		(d) =>
			(d.initiator_id === myUserId || d.receiver_id === myUserId) &&
			d.trade_window_id === currentWindow.id,
	).length;
	return Math.max(0, 2 - used);
}

/**
 * @param {boolean} hasWindow
 * @param {number} remaining
 * @param {number} reqCount
 * @returns {'market' | 'manager' | 'schedule' | 'history'}
 */
export function pickDefaultTab(hasWindow, remaining, reqCount) {
	if (!hasWindow) return 'schedule';
	if (remaining === 0) return reqCount > 0 ? 'manager' : 'schedule';
	return 'market';
}

/**
 * @param {import('$lib/types.js').TradeWindow | null} currentWindow
 * @param {import('$lib/types.js').TradeWindow | null} nextWindow
 * @param {number} nowMs
 * @returns {string}
 */
export function getCountdownText(currentWindow, nextWindow, nowMs) {
	const target = currentWindow
		? new Date(currentWindow.end_date).getTime()
		: nextWindow
			? new Date(nextWindow.start_date).getTime()
			: null;
	if (!target) return '--d --h --m --s';
	return formatCountdown(Math.floor((target - nowMs) / 1000));
}

/**
 * @param {import('$lib/types.js').TradeWindow[]} windows
 * @param {import('$lib/types.js').TradeRow[]} history
 * @returns {{ wid: string, header: string, rows: import('$lib/types.js').TradeRow[] }[]}
 */
export function buildHistoryGroups(windows, history) {
	const winById = Object.fromEntries(windows.map((w) => [String(w.id), w]));
	/** @type {Record<string, import('$lib/types.js').TradeRow[]>} */
	const groups = {};
	for (const t of history) {
		const wid = String(t.trade_window_id);
		if (!groups[wid]) groups[wid] = [];
		groups[wid].push(t);
	}
	return Object.keys(groups)
		.sort((a, b) => Number(b) - Number(a))
		.map((wid) => {
			const w = winById[wid];
			const header = w
				? `${formatUtcTimestamp(w.start_date, 'monthDay')} - ${formatUtcTimestamp(w.end_date, 'monthDayYear')}`
				: `Window ${wid}`;
			const rows = [...groups[wid]].sort(
				(a, b) => new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime(),
			);
			return { wid, header, rows };
		});
}

/**
 * @param {string} path
 * @param {string | null} leagueId
 * @returns {string}
 */
export function withLeagueQuery(path, leagueId) {
	if (!leagueId) return path;
	return `${path}${path.includes('?') ? '&' : '?'}league_id=${encodeURIComponent(leagueId)}`;
}

/**
 * @param {import('$lib/types.js').StandingEntry[]} standings
 * @param {string} userId
 * @returns {string}
 */
export function findUsername(standings, userId) {
	return standings.find((s) => s.user_id === userId)?.user_name || 'Unknown';
}
