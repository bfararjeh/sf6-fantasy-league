import { getSupabaseClient, SUPABASE_ANON_KEY, SUPABASE_URL } from '../db/supabaseClient.js';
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

	/**
	 * Updates a user's password via Supabase Auth's `/auth/v1/user` endpoint using a verified bearer token.
	 *
	 * @param {string} accessToken
	 * @param {string} newPassword
	 * @returns {Promise<boolean>}
	 */
	static async updatePasswordWithToken(accessToken, newPassword) {
		if (!accessToken) {
			throw new Error('Missing recovery or session token.');
		}
		if (!newPassword || String(newPassword).length < 8) {
			throw new Error('Password must be at least 8 characters.');
		}

		const res = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/user`, {
			method: 'PUT',
			headers: {
				apikey: SUPABASE_ANON_KEY,
				Authorization: `Bearer ${accessToken}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({ password: String(newPassword) }),
			signal: AbortSignal.timeout(10000),
		});

		if (!res.ok) {
			const data =
				/** @type {{ msg?: string, message?: string, error_description?: string, error?: string }} */ (
					await res.json().catch(() => ({}))
				);
			/** @type {import('../types.js').HttpError} */
			const err = new Error(
				data.msg ||
					data.message ||
					data.error_description ||
					data.error ||
					'Failed to update password.',
			);
			err.status = res.status;
			throw err;
		}

		return true;
	}

	/**
	 * Completes a password recovery link using either an implicit recovery `accessToken` or PKCE `tokenHash`.
	 *
	 * @param {{ accessToken?: string | null, tokenHash?: string | null, newPassword: string }} params
	 * @returns {Promise<boolean>}
	 */
	static async completePasswordReset({ accessToken = null, tokenHash = null, newPassword }) {
		if (!newPassword || String(newPassword).length < 8) {
			throw new Error('Password must be at least 8 characters.');
		}

		let recoveryToken = accessToken ? String(accessToken).trim() : '';
		if (!recoveryToken && tokenHash) {
			const supabase = getSupabaseClient();
			const { data, error } = await supabase.auth.verifyOtp({
				token_hash: String(tokenHash).trim(),
				type: 'recovery',
			});
			if (error || !data?.session?.access_token) {
				throw new Error(error?.message || 'Invalid or expired password reset link.');
			}
			recoveryToken = data.session.access_token;
		}

		if (!recoveryToken) {
			throw new Error('Invalid or expired password reset link.');
		}

		await AuthService.updatePasswordWithToken(recoveryToken, newPassword);
		fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/logout`, {
			method: 'POST',
			headers: {
				apikey: SUPABASE_ANON_KEY,
				Authorization: `Bearer ${recoveryToken}`,
			},
			signal: AbortSignal.timeout(5000),
		}).catch(() => {});

		return true;
	}
}
