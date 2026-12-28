<script>
	import '../app.css';
	import { onMount } from 'svelte';
	import { navigating, page } from '$app/state';
	import HeaderBar from '$lib/components/HeaderBar.svelte';
	import NotificationsPanel from '$lib/components/NotificationsPanel.svelte';
	import SideNav from '$lib/components/SideNav.svelte';
	import SettingsModal from '$lib/components/SettingsModal.svelte';
	import CreditsModal from '$lib/components/CreditsModal.svelte';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/** @type {{ data: import('./$types').LayoutData, children: import('svelte').Snippet }} */
	let { data, children } = $props();

	let mobileNavOpen = $state(false);
	let mobileNotificationsOpen = $state(false);
	let mobileOverlayOpen = $derived(mobileNavOpen || mobileNotificationsOpen);

	let isAuthPage = $derived(
		page.url.pathname === '/login' ||
			page.url.pathname === '/signup' ||
			page.url.pathname === '/reset-password',
	);

	$effect(() => {
		void page.url.pathname;
		mobileNavOpen = false;
		mobileNotificationsOpen = false;
	});

	$effect(() => {
		sessionStore.setSession(data.session, data.systemState);
		sessionStore.setLeagues(data.leagues || [], data.activeLeagueId ?? null);
	});

	onMount(() => {
		if (window.location.pathname !== '/reset-password') {
			const searchParams = new URLSearchParams(window.location.search);
			const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
			const hashParams = new URLSearchParams(hashRaw);
			if (
				(hashParams.get('type') === 'recovery' && hashParams.get('access_token')) ||
				(searchParams.get('type') === 'recovery' && searchParams.get('token_hash'))
			) {
				window.location.replace(`/reset-password${window.location.search}${window.location.hash}`);
				return;
			}
		}

		SoundManager.init();
		if (data.session) {
			SoundManager.play('boot');
		} else {
			SoundManager.play('loaded');
		}
	});
</script>

<!-- markup -->
<svelte:window
	onkeydown={(e) => {
		if (mobileOverlayOpen && e.key === 'Escape') {
			mobileNavOpen = false;
			mobileNotificationsOpen = false;
		}
	}}
/>

<!-- Subtle top loading bar shown while SvelteKit is switching routes so clicks always feel responsive -->
{#if navigating.to}
	<div
		class="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.75 animate-pulse bg-highlight"
	></div>
{/if}

<div class="flex h-dvh w-full overflow-hidden bg-primary-bg text-white">
	{#if !isAuthPage}
		<SideNav variant="desktop" />
	{/if}

	<div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
		{#if !isAuthPage}
			<HeaderBar
				{mobileNavOpen}
				onToggleMobileNav={() => {
					mobileNotificationsOpen = false;
					mobileNavOpen = !mobileNavOpen;
				}}
				{mobileNotificationsOpen}
				onToggleMobileNotifications={() => {
					mobileNavOpen = false;
					mobileNotificationsOpen = !mobileNotificationsOpen;
				}}
			/>
		{/if}

		<div class="relative flex min-h-0 flex-1 overflow-hidden">
			{#if !isAuthPage}
				<SideNav variant="mobile" open={mobileNavOpen} onNavigate={() => (mobileNavOpen = false)} />
				<NotificationsPanel
					variant="mobile"
					open={mobileNotificationsOpen}
					notifications={sessionStore.notifications}
					onClose={() => (mobileNotificationsOpen = false)}
				/>
			{/if}

			<main
				class="min-h-0 min-w-0 flex-1 {mobileOverlayOpen
					? 'overflow-hidden lg:overflow-x-hidden lg:overflow-y-auto'
					: 'overflow-x-hidden overflow-y-auto'}"
			>
				<div class="mx-auto flex min-h-full w-full max-w-300 flex-col 2xl:max-w-500">
					{@render children()}
				</div>
			</main>
		</div>
	</div>
</div>

<SettingsModal />
<CreditsModal />
<!-- end of markup -->
