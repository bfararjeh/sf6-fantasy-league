import adapter from '@sveltejs/adapter-node';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true),
	},
	onwarn(warning, defaultHandler) {
		if (
			warning.code === 'const_tag_deprecated' &&
			warning.filename?.split(/[/\\]/).includes('.svelte-kit')
		) {
			return;
		}
		defaultHandler(warning);
	},
	kit: {
		adapter: adapter(),
	},
};

export default config;
