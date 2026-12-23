import { redirect } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	if (locals.session) {
		throw redirect(302, '/home');
	}
	throw redirect(302, '/login');
}
