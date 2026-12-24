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
	 * Decodes the `sub` UUID from a JWT payload without trusting signature claims independently.
	 *
	 * @param {string} jwt
	 * @returns {string | null}
	 */
	static extractJwtSubject(jwt) {
		try {
			const parts = String(jwt || '').split('.');
			if (parts.length !== 3) return null;
			/** @type {{ sub?: string }} */
			const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
			return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
		} catch {
			return null;
		}
	}

	/**
	 * Updates a user's password via Supabase Auth's `/auth/v1/user` endpoint using a verified bearer token.
	 *
	 * @param {string} accessToken
	 * @param {string} newPassword
	 * @returns {Promise<boolean>}
	 */
	static async updatePasswordWithToken(accessToken, newPassword) {
		if (typeof accessToken !== 'string' || !accessToken.trim()) {
			throw new Error('Missing recovery or session token.');
		}
		if (typeof newPassword !== 'string' || newPassword.length < 8) {
			throw new Error('Password must be at least 8 characters.');
		}

		const res = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/user`, {
			method: 'PUT',
			headers: {
				apikey: SUPABASE_ANON_KEY,
				Authorization: `Bearer ${accessToken}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({ password: newPassword }),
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
	 * Re-authenticates the user with their current password before applying a password change.
	 *
	 * @param {string} accessToken
	 * @param {string} currentPassword
	 * @param {string} newPassword
	 * @returns {Promise<boolean>}
	 */
	static async verifyCurrentPasswordAndUpdate(accessToken, currentPassword, newPassword) {
		if (typeof currentPassword !== 'string' || !currentPassword) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('Current password must be provided.');
			err.status = 400;
			throw err;
		}
		if (typeof newPassword !== 'string' || newPassword.length < 8) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('Password must be at least 8 characters.');
			err.status = 400;
			throw err;
		}

		const userClient = getSupabaseClient(accessToken);
		const { data: userData, error: userErr } = await userClient.auth.getUser(accessToken);
		const email = userData?.user?.email;
		if (userErr || !email) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('Unable to verify account email.');
			err.status = 401;
			throw err;
		}

		const verifyClient = getSupabaseClient();
		const { data: checkData, error: checkErr } = await verifyClient.auth.signInWithPassword({
			email,
			password: currentPassword,
		});
		if (checkErr || !checkData?.session?.access_token) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('Current password is incorrect.');
			err.status = 401;
			throw err;
		}

		const ephemeralToken = checkData.session.access_token;
		try {
			return await AuthService.updatePasswordWithToken(accessToken, newPassword);
		} finally {
			fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/logout`, {
				method: 'POST',
				headers: {
					apikey: SUPABASE_ANON_KEY,
					Authorization: `Bearer ${ephemeralToken}`,
				},
				signal: AbortSignal.timeout(5000),
			}).catch(() => {});
		}
	}

	/**
	 * Completes a password recovery link using either an implicit recovery `accessToken` or PKCE `tokenHash`.
	 *
	 * @param {{ accessToken?: string | null, tokenHash?: string | null, newPassword: string }} params
	 * @returns {Promise<{ success: true, userId: string | null }>}
	 */
	static async completePasswordReset({ accessToken = null, tokenHash = null, newPassword }) {
		if (typeof newPassword !== 'string' || newPassword.length < 8) {
			throw new Error('Password must be at least 8 characters.');
		}

		let recoveryToken = typeof accessToken === 'string' ? accessToken.trim() : '';
		/** @type {string | null} */
		let userId = null;

		if (!recoveryToken && typeof tokenHash === 'string' && tokenHash.trim()) {
			const supabase = getSupabaseClient();
			const { data, error } = await supabase.auth.verifyOtp({
				token_hash: tokenHash.trim(),
				type: 'recovery',
			});
			if (error || !data?.session?.access_token) {
				throw new Error(error?.message || 'Invalid or expired password reset link.');
			}
			recoveryToken = data.session.access_token;
			userId = data.user?.id || null;
		}

		if (!recoveryToken) {
			throw new Error('Invalid or expired password reset link.');
		}
		if (!userId) {
			userId = AuthService.extractJwtSubject(recoveryToken);
		}

		try {
			await AuthService.updatePasswordWithToken(recoveryToken, newPassword);
		} finally {
			await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/logout`, {
				method: 'POST',
				headers: {
					apikey: SUPABASE_ANON_KEY,
					Authorization: `Bearer ${recoveryToken}`,
				},
				signal: AbortSignal.timeout(5000),
			}).catch(() => {});
		}

		return { success: true, userId };
	}
}
