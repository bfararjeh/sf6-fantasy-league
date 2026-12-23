/**
 * Global TypeScript/JSDoc augmentations for SvelteKit's `App.Locals`.
 * See https://svelte.dev/docs/kit/types#app.d.ts
 */
declare global {
	namespace App {
		interface Locals {
			session: import('$lib/types.js').Session | null;
		}
	}
}

export {};
