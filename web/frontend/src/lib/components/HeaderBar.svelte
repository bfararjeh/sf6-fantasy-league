<script>
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { BANNER_FLAVOUR } from '$lib/data/texts.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/**
	 * @type {{
	 *   mobileNavOpen?: boolean,
	 *   onToggleMobileNav?: () => void,
	 *   mobileNotificationsOpen?: boolean,
	 *   onToggleMobileNotifications?: () => void
	 * }}
	 */
	let {
		mobileNavOpen = false,
		onToggleMobileNav = () => {},
		mobileNotificationsOpen = false,
		onToggleMobileNotifications = () => {},
	} = $props();

	let flavour = $state(BANNER_FLAVOUR[0]);

	onMount(() => {
		flavour = BANNER_FLAVOUR[Math.floor(Math.random() * BANNER_FLAVOUR.length)];
	});

	let bannerConfig = $derived.by(() => {
		const msg = sessionStore.systemState?.banner_message?.trim();
		const updatedAt = sessionStore.systemState?.updated_at;
		const isFresh =
			msg && updatedAt && Date.now() - new Date(updatedAt).getTime() < 3 * 24 * 60 * 60 * 1000;

		if (isFresh) {
			if (msg.startsWith('Scores')) {
				return {
					text: msg,
					classes: 'bg-highlight text-amber-900',
				};
			}
			return {
				text: msg,
				classes: 'bg-btn-primary text-white',
			};
		}

		return {
			text: flavour,
			classes: 'bg-base text-white/60',
		};
	});
</script>

<!-- markup -->
<header class="flex items-center gap-2 p-2 lg:p-2.5">
	<button
		type="button"
		aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
		aria-expanded={mobileNavOpen}
		title={mobileNavOpen ? 'Close menu' : 'Menu'}
		onclick={() => {
			onToggleMobileNav();
			queueMicrotask(() => SoundManager.play('button'));
		}}
		class="btn-b flex size-9 shrink-0 touch-manipulation items-center justify-center md:hidden"
	>
		{#if mobileNavOpen}
			<img src="/icons/close.svg" alt="Close menu" class="size-5" />
		{:else}
			<img src="/icons/menu.svg" alt="Menu" class="size-5" />
		{/if}
	</button>

	<div
		class="min-w-0 flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium wrap-break-word lg:px-3 lg:py-2 lg:text-sm {bannerConfig.classes}"
	>
		{bannerConfig.text}
	</div>

	{#if page.url.pathname === '/home'}
		<button
			type="button"
			aria-label={mobileNotificationsOpen ? 'Close notifications' : 'Open notifications'}
			aria-expanded={mobileNotificationsOpen}
			title="Notifications"
			onclick={() => {
				onToggleMobileNotifications();
				queueMicrotask(() => SoundManager.play('button'));
			}}
			class="btn-b relative flex size-9 shrink-0 touch-manipulation items-center justify-center lg:hidden"
		>
			<img src="/icons/notifications.svg" alt="Notifications" class="size-5" />
			{#if sessionStore.notifications.length > 0}
				<span
					class="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-badge-red px-1 text-xs font-bold"
				>
					{sessionStore.notifications.length}
				</span>
			{/if}
		</button>
	{/if}
</header>
<!-- end of markup -->
