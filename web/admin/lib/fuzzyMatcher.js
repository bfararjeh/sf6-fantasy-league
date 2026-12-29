/**
 * @typedef {Record<string, number> | null | undefined} TierDistribution
 * @typedef {{ name: string, region?: string | null, cum_points?: number }} DbPlayerInput
 * @typedef {{ name: string, region: string | null, cum_points: number, score: number }} MatchSuggestion
 * @typedef {{ placement: number, raw: string, cleaned: string, status: 'exact' | 'fuzzy' | 'new', matchedName: string, score: number, suggestions: MatchSuggestion[], applicableRank: number, points: number }} PlayerMatchRow
 */

/** @type {Record<number, number>} */
export const TIER_MAX_PLACEMENT = {
	1: 64,
	2: 32,
	3: 8,
	4: 48,
};

/**
 * Strips common FGC sponsor/team tags (e.g. `REJECT | `, `DFM/`, `[ZETA] `) from a player tag.
 *
 * @param {string | null | undefined} name
 * @returns {string}
 */
export function stripSponsorPrefix(name) {
	if (!name) return '';
	let cleaned = String(name).trim();

	// Strip all leading bracketed/parenthesized tags like "[DFM] (REJECT) Fuudo"
	while (/^[[(][^\])]+[\])]\s*/.test(cleaned)) {
		cleaned = cleaned.replace(/^[[(][^\])]+[\])]\s*/, '');
	}

	// Strip single, multi-sponsor, and long pro team prefixes like "Bandits | Red Bull | MenaRD" or "DFM/Itabashi"
	const segments = cleaned
		.split(/[|/]/)
		.map((s) => s.trim())
		.filter(Boolean);
	if (segments.length > 1) {
		cleaned = segments[segments.length - 1];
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
		.replace(/[^\p{L}\p{N}]/gu, '');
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
			// Strip optional leading placement/range prefixes like "1. Tokido", "5-6. Big Bird", "3 - Punk", "4\tBig Bird"
			// without chopping numeric/hyphenated tags such as "801 Strider" or "7-Eleven".
			const stripped = line
				.replace(/^#?\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?:st|nd|rd|th)?\s*(?:[.):]|\t|-\s)\s*/i, '')
				.trim();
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

	// Boost partial containment only when lengths are close enough to avoid false positives like "King" -> "Oil King"
	if (normA.length >= 3 && normB.length >= 3) {
		if (normB.includes(normA) || normA.includes(normB)) {
			const ratio = Math.min(normA.length, normB.length) / maxLen;
			if (ratio >= 0.6) {
				score = Math.max(score, 0.58 + ratio * 0.34);
			}
		}
	}

	return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}

/**
 * Infers the Top Cut cutoff (Top 64 / 32 / 8) from explicit tier or positive-point keys in `tierDist`.
 *
 * @param {TierDistribution} tierDist
 * @param {number | null} [tier]
 * @returns {number | null}
 */
export function inferMaxPlacement(tierDist, tier = null) {
	if (typeof tier === 'number' && tier in TIER_MAX_PLACEMENT) {
		return TIER_MAX_PLACEMENT[tier];
	}
	if (!tierDist || typeof tierDist !== 'object') return null;

	const scoringRanks = Object.entries(tierDist)
		.filter(([, pts]) => Number(pts) > 0)
		.map(([key]) => Number(key))
		.filter((rank) => Number.isFinite(rank) && rank > 0)
		.sort((a, b) => a - b);

	if (scoringRanks.length === 0) return 0;
	const maxStart = scoringRanks[scoringRanks.length - 1];
	if (maxStart >= 65) return 128;
	if (maxStart >= 49) return 64;
	if (maxStart >= 33) return 48;
	if (maxStart >= 25) return 32;
	if (maxStart >= 17) return 24;
	if (maxStart >= 13) return 16;
	if (maxStart >= 9) return 12;
	if (maxStart >= 7) return 8;
	return maxStart;
}

/**
 * Maps a raw placement (1..64) to the nearest lower/equal tier cutoff rank and point value,
 * awarding 0 points past the tier's cutoff.
 *
 * @param {number} placement
 * @param {TierDistribution} tierDist
 * @param {number | null} [maxPlacement]
 * @returns {{ applicableRank: number, points: number }}
 */
export function computeRankPoints(placement, tierDist, maxPlacement = null) {
	if (!tierDist || typeof tierDist !== 'object') {
		return { applicableRank: placement, points: 0 };
	}

	const cutoff = maxPlacement ?? inferMaxPlacement(tierDist);
	if (cutoff !== null && placement > cutoff) {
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
 * @param {number | null} [maxPlacement]
 * @returns {PlayerMatchRow[]}
 */
export function matchPlayers(
	rawNames,
	dbPlayers,
	tierDist = null,
	threshold = 0.65,
	maxPlacement = null,
) {
	const playersList = (dbPlayers ?? []).map((p) =>
		typeof p === 'string' ? { name: p, region: null, cum_points: 0 } : p,
	);

	const prepared = rawNames.map((raw, idx) => {
		const placement = idx + 1;
		const cleaned = stripSponsorPrefix(raw);
		const { applicableRank, points } = computeRankPoints(placement, tierDist, maxPlacement);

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
		return { placement, raw, cleaned, applicableRank, points, exact, suggestions };
	});

	/** @type {Set<string>} */
	const claimedNames = new Set();
	for (const item of prepared) {
		if (item.exact) {
			claimedNames.add(item.exact.name.toLowerCase());
		}
	}

	return prepared.map((item) => {
		if (item.exact) {
			return {
				placement: item.placement,
				raw: item.raw,
				cleaned: item.cleaned,
				status: 'exact',
				matchedName: item.exact.name,
				score: 1,
				suggestions: item.suggestions,
				applicableRank: item.applicableRank,
				points: item.points,
			};
		}

		const bestUnclaimed = item.suggestions.find(
			(s) => !claimedNames.has(s.name.toLowerCase()) && s.score >= threshold,
		);
		if (bestUnclaimed) {
			claimedNames.add(bestUnclaimed.name.toLowerCase());
			return {
				placement: item.placement,
				raw: item.raw,
				cleaned: item.cleaned,
				status: 'fuzzy',
				matchedName: bestUnclaimed.name,
				score: bestUnclaimed.score,
				suggestions: item.suggestions,
				applicableRank: item.applicableRank,
				points: item.points,
			};
		}

		const topSuggestion = item.suggestions[0];
		return {
			placement: item.placement,
			raw: item.raw,
			cleaned: item.cleaned,
			status: 'new',
			matchedName: item.cleaned,
			score: topSuggestion ? topSuggestion.score : 0,
			suggestions: item.suggestions,
			applicableRank: item.applicableRank,
			points: item.points,
		};
	});
}
