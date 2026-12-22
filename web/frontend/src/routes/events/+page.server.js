// @ts-nocheck
import * as api from "$lib/server/api.js";

export async function load({ locals }) {
	const session = locals.session;
	let events = [];

	if (session?.access_token) {
		try {
			const res = await api.getEvents(session.access_token, session.refresh_token);
			events = res.events || [];
		} catch {
			events = [];
		}
	}

	return { events };
}
