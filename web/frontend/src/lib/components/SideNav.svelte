<script>
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/** @type {{ variant?: 'desktop' | 'mobile', open?: boolean, onNavigate?: () => void }} */
	let { variant = 'desktop', open = false, onNavigate = () => {} } = $props();

	const NAV_ITEMS = [
		{ label: 'Home', href: '/home' },
		{ label: 'Leagues', href: '/league' },
		{ label: 'Leaderboards', href: '/leaderboards' },
		{ label: 'Events', href: '/events' },
		{ label: 'Trades', href: '/trades' },
	];

	async function onLogout() {
		SoundManager.play('logout');
		onNavigate();
		try {
			await apiRequest('/api/auth/logout', { method: 'POST' });
		} catch {
			// ignore logout request errors
		}
		sessionStore.clear();
		await goto('/login');
	}
</script>

{#snippet navLinks()}
	{#each NAV_ITEMS as item (item.href)}
		{const isActive = $derived(page.url.pathname === item.href)}
		<a
			href={item.href}
			aria-current={isActive ? 'page' : undefined}
			class="flex items-center rounded-md px-3 py-2 text-sm font-bold transition-colors {isActive
				? 'bg-btn-primary text-white'
				: 'text-white/75 hover:bg-base hover:text-white'}"
			onclick={() => {
				SoundManager.play('loaded');
				onNavigate();
			}}
		>
			{item.label}
		</a>
	{/each}
{/snippet}

{#snippet navActions()}
	<div class="flex items-center justify-center gap-4 pb-2">
		<a
			href="https://github.com/bfararjeh/sf6-fantasy-league/blob/main/README.md"
			target="_blank"
			rel="noreferrer"
			title="Help"
			onclick={() => {
				SoundManager.play('button');
				onNavigate();
			}}
			class="btn-b flex size-9 items-center justify-center"
		>
			<img src="/icons/help.svg" alt="Help" class="size-6" />
		</a>

		<button
			type="button"
			title="Settings"
			onclick={() => {
				SoundManager.play('button');
				onNavigate();
				sessionStore.settingsOpen = true;
			}}
			class="btn-b flex size-9 items-center justify-center"
		>
			<img src="/icons/settings.svg" alt="Settings" class="size-6" />
		</button>

		<button
			type="button"
			title="Logout"
			onclick={onLogout}
			class="btn-c flex size-9 items-center justify-center"
		>
			<img src="/icons/logout.svg" alt="Logout" class="size-6" />
		</button>
	</div>
{/snippet}

<!-- markup -->
{#if variant === 'desktop'}
	<aside
		class="hidden h-full w-48 shrink-0 flex-col justify-between border-r border-white/20 bg-card-bg p-3 md:flex"
	>
		<div class="flex flex-col gap-4">
			<div class="flex justify-center py-4">
				<img src="/images/logo.png" alt="SF6 Fantasy League" class="w-36 object-contain" />
			</div>

			<nav aria-label="Main navigation" class="flex flex-col gap-1">
				{@render navLinks()}
			</nav>
		</div>

		{@render navActions()}
	</aside>
{:else}
	<div
		class="absolute inset-0 z-40 overscroll-contain md:hidden {open ? '' : 'hidden'}"
		aria-hidden={!open}
	>
		<button
			type="button"
			aria-label="Close navigation menu"
			class="absolute inset-0 touch-none bg-black/50"
			onclick={onNavigate}
		></button>
		<nav
			aria-label="Mobile navigation"
			class="relative z-10 flex w-full flex-col gap-3 border-b border-white/20 bg-primary-bg p-2 shadow-xl"
		>
			<div class="flex flex-col gap-1">
				{@render navLinks()}
			</div>

			{@render navActions()}
		</nav>
	</div>
{/if}
<!-- end of markup -->
