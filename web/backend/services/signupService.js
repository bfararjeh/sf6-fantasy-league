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
		const cleanEmail = typeof email === 'string' ? email.trim() : '';
		const cleanName = typeof managerName === 'string' ? managerName.trim() : '';

		// pass & username validation
		if (!cleanEmail) {
			throw new Error('Email must be provided.');
		}
		if (typeof password !== 'string' || password.length < 8) {
			throw new Error('Password must be at least 8 characters long.');
		}
		if (!cleanName || cleanName.length < 2 || cleanName.length > 16) {
			throw new Error('Username must be between 2 and 16 characters.');
		}
		if (!/^[\w'-]+$/.test(cleanName)) {
			throw new Error(
				'Username must only include letters, numbers, hyphens, underscores, and apostrophes.',
			);
		}

		// Sign up the user; Postgres trigger `on_auth_user_created` inserts into `managers` atomically.
		const { data: authData, error: authError } = await this.supabase.auth.signUp({
			email: cleanEmail,
			password,
			options: {
				data: {
					manager_name: cleanName,
				},
			},
		});

		if (authError || !authData?.user) {
			throw new Error(authError?.message || 'Unknown error');
		}

		return true;
	}
}
