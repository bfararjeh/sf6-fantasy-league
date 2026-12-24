<script>
	import '../app.css';
	import { onMount } from 'svelte';
	import { navigating, page } from '$app/state';
	import HeaderBar from '$lib/components/HeaderBar.svelte';
	import FooterNav from '$lib/components/FooterNav.svelte';
	import SettingsModal from '$lib/components/SettingsModal.svelte';
	import CreditsModal from '$lib/components/CreditsModal.svelte';
	import HelpModal from '$lib/components/HelpModal.svelte';
	import BlueScreen from '$lib/components/BlueScreen.svelte';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/** @type {{ data: import('./$types').LayoutData, children: import('svelte').Snippet }} */
	let { data, children } = $props();

	let isAuthPage = $derived(
		page.url.pathname === '/login' ||
			page.url.pathname === '/signup' ||
			page.url.pathname === '/reset-password',
	);

	$effect(() => {
		sessionStore.setSession(data.session, data.systemState);
		sessionStore.setLeagues(data.leagues || [], data.activeLeagueId ?? null);
	});

	onMount(() => {
		SoundManager.init();
		if (data.session) {
			SoundManager.play('boot');
		} else {
			SoundManager.play('loaded');
		}

		/** @param {ErrorEvent} e */
		const onErr = (e) => {
			if (e?.filename && !e.filename.startsWith(window.location.origin)) return;
			if (String(e?.message || '').includes('ResizeObserver')) return;
			if (e?.error) sessionStore.showCrash(e.error);
		};
		/** @param {PromiseRejectionEvent} e */
		const onRej = (e) => {
			if (e?.reason instanceof Error && !e.reason.message.includes('ResizeObserver')) {
				sessionStore.showCrash(e.reason);
			}
		};
		window.addEventListener('error', onErr);
		window.addEventListener('unhandledrejection', onRej);
		return () => {
			window.removeEventListener('error', onErr);
			window.removeEventListener('unhandledrejection', onRej);
		};
	});
</script>

<!-- markup -->
<!-- Subtle top loading bar shown while SvelteKit is switching routes so clicks always feel responsive -->
{#if navigating.to}
	<div
		class="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.75 animate-pulse bg-highlight"
	></div>
{/if}

<div class="flex h-dvh w-full flex-col overflow-hidden bg-primary-bg text-white">
	{#if !isAuthPage}
		<HeaderBar />
	{/if}

	<main class="flex min-h-0 flex-1 flex-col overflow-hidden">
		{@render children()}
	</main>

	{#if !isAuthPage}
		<FooterNav />
	{/if}
</div>

<SettingsModal />
<CreditsModal />
<HelpModal />
<BlueScreen />
<!-- end of markup -->
