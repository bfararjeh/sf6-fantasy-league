import * as api from '$lib/server/api.js';

/** @type {import('./$types').LayoutServerLoad} */
export async function load({ locals }) {
	const session = locals.session;
	/** @type {import('$lib/types.js').SystemState} */
	let systemState = {
		blocking: false,
		warning_message: null,
		prompt_message: null,
		banner_message: null,
		updated_at: null,
	};

	if (session?.access_token) {
		try {
			systemState = await api.getSystemState(session.access_token, session.refresh_token);
		} catch {
			// fallback handled by client/system state
		}
	}

	return {
		session: session
			? {
					user_id: session.user_id,
					username: session.username,
					access_token: session.access_token,
				}
			: null,
		systemState,
	};
}
