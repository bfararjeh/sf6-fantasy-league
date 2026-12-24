import { redirect } from '@sveltejs/kit';
import { resolveServerSession } from '$lib/server/session.js';

const PUBLIC_PATHS = new Set(['/login', '/signup', '/reset-password']);

/** @type {import('@sveltejs/kit').Handle} */
export async function handle({ event, resolve }) {
	const { pathname } = event.url;

	if (pathname.startsWith('/api/')) {
		return resolve(event);
	}

	const session = await resolveServerSession(event.cookies);
	event.locals.session = session;

	if (!session && !PUBLIC_PATHS.has(pathname) && pathname !== '/') {
		throw redirect(302, '/login');
	}

	if (session && (pathname === '/login' || pathname === '/signup')) {
		throw redirect(302, '/home');
	}

	return resolve(event);
}
