import { getSupabaseClient } from '../db/supabaseClient.js';
import { BaseService } from './baseService.js';

export class AuthService {
	/**
	 * Authenticates a user with email and password via Supabase Auth.
	 *
	 * @param {string} email
	 * @param {string} password
	 * @returns {Promise<import('../types.js').AuthSession>}
	 */
	static async login(email, password) {
		if (!email || !password) {
			throw new Error('Email and password must be provided.');
		}

		const supabase = getSupabaseClient();
		const { data, error } = await supabase.auth.signInWithPassword({
			email,
			password,
		});

		if (error || !data?.session || !data?.user) {
			throw new Error(error?.message || 'Invalid login credentials.');
		}

		const { session, user } = data;
		const authedClient = getSupabaseClient(session.access_token);
		const base = new BaseService(
			authedClient,
			user.id,
			session.access_token,
			session.refresh_token,
		);
		const username = await base.getMyUsername();

		return {
			user_id: user.id,
			username,
			access_token: session.access_token,
			refresh_token: session.refresh_token,
		};
	}

	/**
	 * Restores a session from a Supabase refresh token.
	 *
	 * @param {string} refreshToken
	 * @returns {Promise<import('../types.js').AuthSession>}
	 */
	static async loginWithToken(refreshToken) {
		if (!refreshToken) {
			throw new Error('Missing refresh token for session restoration');
		}

		const supabase = getSupabaseClient();
		const { data, error } = await supabase.auth.refreshSession({
			refresh_token: refreshToken,
		});

		if (error || !data?.session) {
			throw new Error(`Failed to restore session: ${error?.message || 'Invalid session'}`);
		}

		const { session } = data;
		const authedClient = getSupabaseClient(session.access_token);
		const base = new BaseService(
			authedClient,
			session.user.id,
			session.access_token,
			session.refresh_token,
		);
		const username = await base.getMyUsername();

		return {
			user_id: session.user.id,
			username,
			access_token: session.access_token,
			refresh_token: session.refresh_token,
		};
	}

	/**
	 * Triggers a Supabase password reset email for the supplied address.
	 *
	 * @param {string} email
	 * @param {string} [redirectTo]
	 * @returns {Promise<boolean>}
	 */
	static async requestPasswordReset(email, redirectTo) {
		const trimmed = String(email || '').trim();
		if (!trimmed) {
			throw new Error('Please enter your email address.');
		}

		const supabase = getSupabaseClient();
		const { error } = await supabase.auth.resetPasswordForEmail(
			trimmed,
			redirectTo ? { redirectTo } : undefined,
		);
		if (error) {
			throw new Error(error.message);
		}
		return true;
	}
}
