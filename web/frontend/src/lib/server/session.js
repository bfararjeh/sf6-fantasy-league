// @ts-nocheck
import * as api from "./api.js";

const COOKIE_OPTS = {
	path: "/",
	httpOnly: true,
	sameSite: "lax",
	secure: process.env.NODE_ENV === "production",
	maxAge: 60 * 60 * 24 * 30,
};

export function readSessionCookies(cookies) {
	const access_token = cookies.get("sf6_access_token") || null;
	const refresh_token = cookies.get("sf6_refresh_token") || null;
	const user_id = cookies.get("sf6_user_id") || null;
	const username = cookies.get("sf6_username") || null;
	if (!access_token && !refresh_token) return null;
	return { access_token, refresh_token, user_id, username };
}

export function setSessionCookies(cookies, session) {
	cookies.set("sf6_access_token", session.access_token, COOKIE_OPTS);
	cookies.set("sf6_refresh_token", session.refresh_token, COOKIE_OPTS);
	cookies.set("sf6_user_id", session.user_id, COOKIE_OPTS);
	cookies.set("sf6_username", session.username, COOKIE_OPTS);
}

export function clearSessionCookies(cookies) {
	cookies.delete("sf6_access_token", { path: "/" });
	cookies.delete("sf6_refresh_token", { path: "/" });
	cookies.delete("sf6_user_id", { path: "/" });
	cookies.delete("sf6_username", { path: "/" });
}

export async function resolveServerSession(cookies) {
	const raw = readSessionCookies(cookies);
	if (!raw) return null;

	if (raw.access_token) {
		try {
			const me = await api.getMe(raw.access_token, raw.refresh_token);
			return {
				access_token: raw.access_token,
				refresh_token: raw.refresh_token,
				user_id: me.user_id,
				username: me.username,
			};
		} catch {
			// try refreshing below
		}
	}

	if (raw.refresh_token) {
		try {
			const refreshed = await api.refreshSession(raw.refresh_token);
			setSessionCookies(cookies, refreshed);
			return refreshed;
		} catch {
			clearSessionCookies(cookies);
			return null;
		}
	}

	clearSessionCookies(cookies);
	return null;
}
