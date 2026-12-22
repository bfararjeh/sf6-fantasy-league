// @ts-nocheck
export const REGION_SVG_MAP = {
	Australia: ["class", "Australia"],
	Belgium: ["id", "BE"],
	Brazil: ["id", "BR"],
	Cameroon: ["id", "CM"],
	Canada: ["class", "Canada"],
	Chile: ["class", "Chile"],
	China: ["class", "China"],
	"Dominican Republic": ["id", "DO"],
	France: ["class", "France"],
	Italy: ["class", "Italy"],
	"Hong Kong": ["class", "China"],
	Japan: ["class", "Japan"],
	Norway: ["class", "Norway"],
	"Saudi Arabia": ["id", "SA"],
	Singapore: ["id", "MY"],
	"South Korea": ["id", "KR"],
	Sweden: ["id", "SE"],
	Taiwan: ["id", "TW"],
	UAE: ["id", "AE"],
	"United Kingdom": ["class", "United Kingdom"],
	"United States": ["class", "United States"],
	Lebanon: ["id", "LB"],
	Germany: ["id", "DE"],
	"South Africa": ["id", "ZA"],
	Netherlands: ["id", "NL"],
	Portugal: ["id", "PT"],
};

export const FEED_COLOURS = {
	0: "#FFFFFF",
	1: "#B39DDB",
	2: "#FFD166",
	3: "#FF6B6B",
	4: "#7EB8F7",
	5: "#88FF87",
	6: "#FFA94D",
	7: "#F783AC",
	8: "#74C0FC",
	9: "#888888",
};

export const RANK_STYLES = {
	1: "#FFD700",
	2: "#C0C0C0",
	3: "#CD7F32",
	4: "#FF4D4D",
	5: "#FF4D4D",
};

export function escapeHtml(str) {
	return String(str ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export function uidToName(uid, leaguemates) {
	for (const m of leaguemates || []) {
		if (String(m.user_id || "") === String(uid)) {
			return m.manager_name || "Unknown";
		}
	}
	return "Unknown";
}

export function formatLeagueMsg(message, leaguemates) {
	const parts = String(message || "").split("|");
	let html = "";

	for (const part of parts) {
		if (!part) continue;
		if (!(part[0] in FEED_COLOURS)) {
			html += escapeHtml(part);
			continue;
		}

		const color = FEED_COLOURS[part[0]];
		const rest = part.slice(1);
		const bracketMatch = rest.match(/^\[([^\]]*)\](.*)/s);

		if (bracketMatch) {
			const inner = bracketMatch[1];
			const after = escapeHtml(bracketMatch[2]);
			if (/[a-f0-9-]{36}/.test(inner)) {
				const uuids = [...inner.matchAll(/"([a-f0-9-]{36})"/g)].map((m) => m[1]);
				const names = uuids
					.map(
						(u) =>
							`<span style="color:${color};">${escapeHtml(uidToName(u, leaguemates))}</span>`
					)
					.join(", ");
				html += names + after;
			} else {
				html += `<span style="color:${color};">${escapeHtml(inner)}</span>` + after;
			}
		} else {
			const space = rest.indexOf(" ");
			if (space === -1) {
				html += `<span style="color:${color};">${escapeHtml(rest)}</span>`;
			} else {
				html += `<span style="color:${color};">${escapeHtml(rest.slice(0, space))}</span>${escapeHtml(rest.slice(space))}`;
			}
		}
	}

	return html;
}

export function formatRankText(rank, points) {
	if (rank === null || rank === undefined) {
		return "Did not score";
	}
	let suffix = "th";
	if (rank % 100 < 10 || rank % 100 > 20) {
		suffix = { 1: "st", 2: "nd", 3: "rd" }[rank % 10] || "th";
	}
	return points !== 1
		? `${rank}${suffix} - ${points} points`
		: `${rank}${suffix} - ${points} point`;
}

export function applyRanks(teams) {
	const ranked = [];
	let lastPoints = null;
	let lastRank = 0;

	teams.forEach((team, i) => {
		const pts = team.total_points ?? 0;
		const rank = pts === lastPoints ? lastRank : i + 1;
		lastRank = rank;
		lastPoints = pts;
		ranked.push({ ...team, rank });
	});

	return ranked;
}

export function highlightWorldSvg(svgText, region) {
	let out = svgText
		.replace(/\bviewbox="/gi, 'viewBox="')
		.replace(/\bwidth="2000"/i, 'width="100%"')
		.replace(/\bheight="857"/i, 'height="100%"');

	const mapping = REGION_SVG_MAP[region];
	if (!mapping) return out;

	const [attr, value] = mapping;
	const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const regex = new RegExp(`(<path\\b[^>]*\\b${attr}="${escaped}"[^>]*)(/>|>)`, "g");
	return out.replace(regex, (_m, head, tail) => `${head} style="fill:#f24949;"${tail}`);
}

export function getPlayerUrl(name) {
	if (!name) return "/images/uni_placeholder.png";
	return `/players/${encodeURIComponent(name)}.jpg`;
}

export function getAvatarUrl(userId, version = 0) {
	if (!userId) return "/images/uni_placeholder.png";
	return `/api/images/avatars/${encodeURIComponent(userId)}?v=${version}`;
}

export function getFlagUrl(region) {
	if (!region) return "/icons/flags/placeholder.png";
	return `/icons/flags/${encodeURIComponent(String(region).toLowerCase())}.png`;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
	"January", "February", "March", "April", "May", "June",
	"July", "August", "September", "October", "November", "December",
];

export function formatUtcTimestamp(isoStr, mode = "feed") {
	if (!isoStr) return "";
	const d = new Date(isoStr);
	if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 16);

	const mon = MONTHS_SHORT[d.getUTCMonth()];
	const monLong = MONTHS_LONG[d.getUTCMonth()];
	const day = String(d.getUTCDate()).padStart(2, "0");
	const hr = String(d.getUTCHours()).padStart(2, "0");
	const min = String(d.getUTCMinutes()).padStart(2, "0");
	const yr = d.getUTCFullYear();

	if (mode === "date") {
		return `${yr}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${day}`;
	}
	if (mode === "monthDay") {
		return `${mon} ${day}`;
	}
	if (mode === "monthDayYear") {
		return `${mon} ${day}, ${yr}`;
	}
	if (mode === "longMonthDay") {
		return `${monLong} ${day}`;
	}
	if (mode === "trade") {
		return `${day} ${mon}, ${hr}:${min}`;
	}
	return `${mon} ${day}, ${hr}:${min}`;
}

export function formatCountdown(totalSeconds) {
	if (totalSeconds <= 0) return "00d 00h 00m 00s";
	const days = Math.floor(totalSeconds / 86400);
	const hours = Math.floor((totalSeconds % 86400) / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	const pad = (n) => String(n).padStart(2, "0");
	return `${pad(days)}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}
