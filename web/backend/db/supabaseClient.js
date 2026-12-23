import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = process.env.SUPABASE_URL || 'https://idnmrntzyljrppeocbpa.supabase.co/';
export const SUPABASE_ANON_KEY =
	process.env.SUPABASE_ANON_KEY || 'sb_publishable_oLJyY3yFFqYoXP3-xvzTWA_aS6dGneP';

/**
 * Returns a per-request Supabase client using the anon key.
 * When `accessToken` is provided, attaches the Authorization header without persisting sessions.
 *
 * @param {string | null} [accessToken]
 * @returns {import('@supabase/supabase-js').SupabaseClient}
 */
export function getSupabaseClient(accessToken = null) {
	/** @type {import('@supabase/supabase-js').SupabaseClientOptions<'public'>} */
	const options = {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	};

	if (accessToken) {
		options.global = {
			headers: {
				Authorization: `Bearer ${accessToken}`,
			},
		};
	}

	return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, options);
}
