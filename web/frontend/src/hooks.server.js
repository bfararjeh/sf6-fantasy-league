import { redirect } from '@sveltejs/kit';
import { clearSessionCookies, resolveServerSession } from '$lib/server/session.js';

const PUBLIC_PATHS = new Set([
	'/login',
	'/signup',
	'/reset-password',
	'/home',
	'/globals',
	'/players',
	'/events',
]);
const MISSING_ASSET_RE = /^\/(?:players|images|icons|sounds)\/.+\.[a-z0-9]+$/i;

/** @type {import('@sveltejs/kit').Handle} */
export async function handle({ event, resolve }) {
	const { pathname } = event.url;

	if (pathname.startsWith('/api/')) {
		return resolve(event);
	}

	if (MISSING_ASSET_RE.test(pathname)) {
		return new Response(null, {
			status: 404,
			headers: { 'Cache-Control': 'public, max-age=300' },
		});
	}

	const isHttps = event.url.protocol === 'https:';
	if (pathname === '/login' && event.url.searchParams.has('session_expired')) {
		clearSessionCookies(event.cookies, isHttps);
		event.locals.session = null;
		throw redirect(302, '/login');
	}

	const session = await resolveServerSession(event.cookies, isHttps);
	event.locals.session = session;

	if (!session && !PUBLIC_PATHS.has(pathname) && pathname !== '/') {
		throw redirect(302, '/login');
	}

	if (session && (pathname === '/login' || pathname === '/signup')) {
		throw redirect(302, '/home');
	}

	return resolve(event);
}
