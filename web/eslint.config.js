import prettier from 'eslint-config-prettier';
import js from '@eslint/js';
import { includeIgnoreFile } from '@eslint/compat';
import betterTailwindcss from 'eslint-plugin-better-tailwindcss';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import { fileURLToPath } from 'node:url';
import svelteConfig from './frontend/svelte.config.js';

const gitignorePath = fileURLToPath(new URL('./.gitignore', import.meta.url));
const frontendDir = fileURLToPath(new URL('./frontend', import.meta.url));
const tailwindEntryPoint = fileURLToPath(new URL('./frontend/src/app.css', import.meta.url));

export default [
	includeIgnoreFile(gitignorePath),
	{
		ignores: [
			'**/node_modules/**',
			'**/.svelte-kit/**',
			'**/build/**',
			'frontend/static/**',
			'admin/public/**',
		],
	},
	js.configs.recommended,
	...svelte.configs.recommended,
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node },
		},
	},
	{
		files: ['**/*.svelte', '**/*.svelte.js'],
		languageOptions: { parserOptions: { svelteConfig } },
	},
	{
		rules: {
			'arrow-parens': ['error', 'always'],
			'brace-style': ['error', '1tbs', { allowSingleLine: true }],
			'comma-dangle': ['error', 'always-multiline'],
			'eol-last': ['error', 'always'],
			eqeqeq: ['error', 'always'],
			'function-call-argument-newline': ['error', 'consistent'],
			indent: ['error', 'tab', { SwitchCase: 1 }],
			'key-spacing': [
				'error',
				{
					beforeColon: false,
					afterColon: true,
					mode: 'minimum',
				},
			],
			'keyword-spacing': ['error', { before: true, after: true }],
			'linebreak-style': ['error', 'unix'],
			'no-multi-spaces': ['error'],
			'no-multiple-empty-lines': ['error', { max: 3, maxEOF: 0 }],
			'no-trailing-spaces': ['error'],
			'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
			'svelte/no-navigation-without-resolve': 'off',
			'no-var': ['error'],
			'object-curly-newline': ['error'],
			'object-curly-spacing': ['error', 'always'],
			'object-shorthand': ['error', 'always'],
			quotes: ['error', 'single'],
			'semi-spacing': ['error', { before: false, after: true }],
			'space-in-parens': ['error'],
			'space-unary-ops': [
				'error',
				{
					words: true,
					nonwords: false,
					overrides: { typeof: false },
				},
			],
		},
	},
	{
		files: ['frontend/**/*.{svelte,js}'],
		plugins: {
			'better-tailwindcss': betterTailwindcss,
		},
		settings: {
			'better-tailwindcss': {
				cwd: frontendDir,
				entryPoint: tailwindEntryPoint,
				rootFontSize: 16,
			},
		},
		rules: {
			'better-tailwindcss/enforce-canonical-classes': 'error',
			'better-tailwindcss/enforce-consistent-class-order': 'error',
			'better-tailwindcss/no-duplicate-classes': 'error',
			'better-tailwindcss/no-conflicting-classes': 'error',
		},
	},
	prettier,
	...svelte.configs.prettier,
];
