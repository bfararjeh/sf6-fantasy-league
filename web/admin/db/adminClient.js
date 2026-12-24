import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(ADMIN_ROOT, '..', '..');

/** @type {import('@supabase/supabase-js').SupabaseClient | null} */
let cachedClient = null;

function loadEnv() {
	dotenv.config({ path: path.join(ADMIN_ROOT, '.env') });
	dotenv.config({ path: path.join(REPO_ROOT, '.env') });
}

/**
 * Creates or returns a cached Supabase service-role client for the local-only admin tool.
 *
 * @returns {import('@supabase/supabase-js').SupabaseClient}
 */
export function getAdminClient() {
	if (cachedClient) {
		return cachedClient;
	}

	loadEnv();

	const url = process.env.SUPABASE_URL?.trim();
	const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();

	if (!url || !secretKey) {
		throw new Error(
			'Missing SUPABASE_URL or SUPABASE_SECRET_KEY. Add them to web/admin/.env or repo root .env.',
		);
	}
	if (secretKey.startsWith('sb_publishable_')) {
		throw new Error(
			'SUPABASE_SECRET_KEY must be a Supabase secret/service_role key, not a publishable anon key.',
		);
	}

	cachedClient = createClient(url, secretKey, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
		},
	});

	return cachedClient;
}
