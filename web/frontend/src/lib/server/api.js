// @ts-nocheck
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:3001";

export async function backendFetch(
	path,
	{ method = "GET", body = undefined, accessToken = null, refreshToken = null, isFormData = false } = {}
) {
	const headers = {};
	if (accessToken) {
		headers["Authorization"] = `Bearer ${accessToken}`;
	}
	if (refreshToken) {
		headers["x-refresh-token"] = refreshToken;
	}
	if (body !== undefined && !isFormData) {
		headers["Content-Type"] = "application/json";
	}

	const res = await fetch(`${BACKEND_URL}${path}`, {
		method,
		headers,
		body:
			body === undefined
				? undefined
				: isFormData
					? body
					: JSON.stringify(body),
	});

	return res;
}

export async function backendJson(path, opts = {}) {
	const res = await backendFetch(path, opts);
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		const err = new Error(data.error || `Request failed (${res.status})`);
		err.status = res.status;
		throw err;
	}
	return data;
}

export async function login(email, password) {
	return backendJson("/api/auth/login", {
		method: "POST",
		body: { email, password },
	});
}

export async function signup(email, password, manager_name) {
	return backendJson("/api/auth/signup", {
		method: "POST",
		body: { email, password, manager_name },
	});
}

export async function refreshSession(refresh_token) {
	return backendJson("/api/auth/refresh", {
		method: "POST",
		body: { refresh_token },
	});
}

export async function getMe(accessToken, refreshToken) {
	return backendJson("/api/auth/me", { accessToken, refreshToken });
}

export async function getSystemState(accessToken, refreshToken) {
	return backendJson("/api/system/state", { accessToken, refreshToken });
}

export async function getLeagueBundle(accessToken, refreshToken) {
	return backendJson("/api/league", { accessToken, refreshToken });
}

export async function getLeaderboards(accessToken, refreshToken) {
	return backendJson("/api/leaderboard", { accessToken, refreshToken });
}

export async function getPlayers(accessToken, refreshToken) {
	return backendJson("/api/leaderboard/players", { accessToken, refreshToken });
}

export async function getGlobalStats(accessToken, refreshToken) {
	return backendJson("/api/leaderboard/global", { accessToken, refreshToken });
}

export async function getEvents(accessToken, refreshToken) {
	return backendJson("/api/events", { accessToken, refreshToken });
}

export async function getTradesBundle(accessToken, refreshToken) {
	return backendJson("/api/trades", { accessToken, refreshToken });
}
