/**
 * @typedef {Record<string, number> | null | undefined} TierDistribution
 * @typedef {{ name: string, region?: string | null, cum_points?: number }} DbPlayerInput
 * @typedef {{ name: string, region: string | null, cum_points: number, score: number }} MatchSuggestion
 * @typedef {{ placement: number, raw: string, cleaned: string, status: 'exact' | 'fuzzy' | 'new', matchedName: string, score: number, suggestions: MatchSuggestion[], applicableRank: number, points: number }} PlayerMatchRow
 */

/**
 * Strips common FGC sponsor/team tags (e.g. `REJECT | `, `DFM/`, `[ZETA] `) from a player tag.
 *
 * @param {string | null | undefined} name
 * @returns {string}
 */
export function stripSponsorPrefix(name) {
	if (!name) return '';
	let cleaned = String(name).trim();

	// Strip leading bracketed tags like "[DFM] Fuudo" or "(REJECT) Tokido"
	cleaned = cleaned.replace(/^[[(][^\])]+[\])]\s*/, '');

	// Strip sponsor delimiter prefixes like "REJECT | AngryBird" or "DFM/Itabashi"
	const pipeMatch = cleaned.match(/^[^|/]{1,20}\s*[|/]\s*(.+)$/);
	if (pipeMatch && pipeMatch[1].trim().length > 0) {
		cleaned = pipeMatch[1].trim();
	}

	return cleaned.trim();
}

/**
 * @param {string} name
 * @returns {string}
 */
export function normalizeName(name) {
	return stripSponsorPrefix(name)
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');
}

/**
 * Parses pasted tournament standings (one player per line), removing optional leading rank prefixes.
 *
 * @param {string | null | undefined} rawText
 * @returns {string[]}
 */
export function parsePlayerInput(rawText) {
	if (!rawText) return [];
	return String(rawText)
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0)
		.map((line) => {
			// Strip optional leading placement numbers like "1. Tokido", "2) MenaRD", "3 - Punk", "4\tBig Bird"
			const stripped = line.replace(/^\d{1,2}\s*(?:[.)-:]|\s+)\s*/, '').trim();
			return stripped || line;
		});
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function levenshteinDistance(a, b) {
	if (a === b) return 0;
	if (!a.length) return b.length;
	if (!b.length) return a.length;

	const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
	/** @type {number[]} */
	const curr = new Array(b.length + 1);

	for (let i = 1; i <= a.length; i++) {
		curr[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
		}
		for (let j = 0; j <= b.length; j++) {
			prev[j] = curr[j];
		}
	}

	return prev[b.length];
}

/**
 * Computes a normalized similarity score between 0 and 1 after stripping sponsor tags.
 *
 * @param {string} inputName
 * @param {string} candidateName
 * @returns {number}
 */
export function similarity(inputName, candidateName) {
	const cleanA = stripSponsorPrefix(inputName).toLowerCase();
	const cleanB = stripSponsorPrefix(candidateName).toLowerCase();
	if (!cleanA || !cleanB) return 0;
	if (cleanA === cleanB) return 1;

	const normA = normalizeName(inputName);
	const normB = normalizeName(candidateName);
	if (!normA || !normB) return 0;
	if (normA === normB) return 0.99;

	const maxLen = Math.max(normA.length, normB.length);
	const dist = levenshteinDistance(normA, normB);
	let score = 1 - dist / maxLen;

	// Boost partial containment (e.g. "Mena" vs "MenaRD", "Bird" vs "AngryBird")
	if (normA.length >= 3 && normB.length >= 3) {
		if (normB.includes(normA) || normA.includes(normB)) {
			const ratio = Math.min(normA.length, normB.length) / maxLen;
			score = Math.max(score, 0.72 + ratio * 0.22);
		}
	}

	return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}

/**
 * Maps a raw placement (1..64) to the nearest lower/equal tier cutoff rank and point value.
 *
 * @param {number} placement
 * @param {TierDistribution} tierDist
 * @returns {{ applicableRank: number, points: number }}
 */
export function computeRankPoints(placement, tierDist) {
	if (!tierDist || typeof tierDist !== 'object') {
		return { applicableRank: placement, points: 0 };
	}

	const sortedRanks = Object.keys(tierDist)
		.map((key) => Number(key))
		.filter((rank) => Number.isFinite(rank))
		.sort((a, b) => a - b);

	if (sortedRanks.length === 0) {
		return { applicableRank: placement, points: 0 };
	}

	const eligible = sortedRanks.filter((rank) => rank <= placement);
	if (eligible.length === 0) {
		return { applicableRank: placement, points: 0 };
	}

	const applicableRank = eligible[eligible.length - 1];
	const points = Number(tierDist[String(applicableRank)] ?? 0);
	return { applicableRank, points };
}

/**
 * Compares pasted player names 1-for-1 against DB players with exact, fuzzy, and new suggestions.
 *
 * @param {string[]} rawNames
 * @param {(string | DbPlayerInput)[]} dbPlayers
 * @param {TierDistribution} [tierDist]
 * @param {number} [threshold]
 * @returns {PlayerMatchRow[]}
 */
export function matchPlayers(rawNames, dbPlayers, tierDist = null, threshold = 0.65) {
	const playersList = (dbPlayers ?? []).map((p) =>
		typeof p === 'string' ? { name: p, region: null, cum_points: 0 } : p,
	);

	return rawNames.map((raw, idx) => {
		const placement = idx + 1;
		const cleaned = stripSponsorPrefix(raw);
		const { applicableRank, points } = computeRankPoints(placement, tierDist);

		// Exact match check (case-insensitive against raw or cleaned)
		const exact = playersList.find(
			(p) =>
				p.name.toLowerCase() === String(raw).trim().toLowerCase() ||
				p.name.toLowerCase() === cleaned.toLowerCase(),
		);

		/** @type {MatchSuggestion[]} */
		const scored = playersList
			.map((p) => ({
				name: p.name,
				region: p.region ?? null,
				cum_points: p.cum_points ?? 0,
				score: similarity(cleaned, p.name),
			}))
			.sort((a, b) => b.score - a.score);

		const suggestions = scored.slice(0, 5);

		if (exact) {
			return {
				placement,
				raw,
				cleaned,
				status: 'exact',
				matchedName: exact.name,
				score: 1,
				suggestions,
				applicableRank,
				points,
			};
		}

		const best = suggestions[0];
		if (best && best.score >= threshold) {
			return {
				placement,
				raw,
				cleaned,
				status: 'fuzzy',
				matchedName: best.name,
				score: best.score,
				suggestions,
				applicableRank,
				points,
			};
		}

		return {
			placement,
			raw,
			cleaned,
			status: 'new',
			matchedName: cleaned,
			score: best ? best.score : 0,
			suggestions,
			applicableRank,
			points,
		};
	});
}
