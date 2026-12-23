import { getSupabaseClient } from '../db/supabaseClient.js';

export class SignupService {
	constructor() {
		this.supabase = getSupabaseClient();
	}

	/**
	 * Validates credentials, creates the Supabase auth user, and inserts the manager profile row.
	 *
	 * @param {string} email
	 * @param {string} password
	 * @param {string} managerName
	 * @returns {Promise<boolean>}
	 */
	async signup(email, password, managerName) {
		// pass & username validation
		if (!email || !String(email).trim()) {
			throw new Error('Email must be provided.');
		}
		if (!password || password.length < 8) {
			throw new Error('Password must be at least 8 characters long.');
		}
		if (!managerName || managerName.length < 2 || managerName.length > 16) {
			throw new Error('Username must be inbetween 2 and 16 characters.');
		}
		if (!/^[\w']+$/.test(managerName)) {
			throw new Error('Username must only include letters, numbers, underscores, and apostrophes.');
		}

		// Sign up the user; Postgres trigger `on_auth_user_created` inserts into `managers` atomically.
		const { data: authData, error: authError } = await this.supabase.auth.signUp({
			email,
			password,
			options: {
				data: {
					manager_name: managerName,
				},
			},
		});

		if (authError || !authData?.user) {
			throw new Error(`Signup failed: ${authError?.message || 'Unknown error'}`);
		}

		return true;
	}
}
