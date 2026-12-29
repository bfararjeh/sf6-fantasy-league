<script>
	import { page } from '$app/state';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, getAvatarUrl, toRoman } from '$lib/utils/misc.js';

	/** @type {{ variant?: 'desktop' | 'mobile', open?: boolean, onNavigate?: () => void }} */
	let { variant = 'desktop', open = false, onNavigate = () => {} } = $props();

	let nowMs = $state(Date.now());
	$effect(() => {
		const id = setInterval(() => {
			nowMs = Date.now();
		}, 60_000);
		return () => clearInterval(id);
	});

	let seasonTimerText = $derived.by(() => {
		const isPost = sessionStore.isPostSeason;
		const target = isPost
			? sessionStore.systemState?.next_season_at
			: sessionStore.systemState?.season_end_at;
		if (!target) return isPost ? 'Post-Season' : null;
		const diffMs = new Date(target).getTime() - nowMs;
		if (!Number.isFinite(diffMs) || diffMs <= 0) {
			return isPost ? 'Post-Season' : 'Ending soon';
		}
		const days = Math.floor(diffMs / 86_400_000);
		const label = days > 0 ? `${days}d` : '<1d';
		return isPost ? `Next in ${label}` : `Ends in ${label}`;
	});

	const NAV_ITEMS = [
		{ label: 'Home', href: '/home', requiresAuth: false },
		{ label: 'Leagues', href: '/league', requiresAuth: true },
		{ label: 'Globals', href: '/globals', requiresAuth: false },
		{ label: 'Players', href: '/players', requiresAuth: false },
		{ label: 'Events', href: '/events', requiresAuth: false },
		{ label: 'Trades', href: '/trades', requiresAuth: true },
	];

	let loggingOut = $state(false);

	async function onLogout() {
		if (loggingOut) return;
		loggingOut = true;
		SoundManager.play('logout');
		onNavigate();
		try {
			await apiRequest('/api/auth/logout', { method: 'POST' });
		} catch {
			// ignore logout request errors
		}
		sessionStore.clear();
		window.location.assign('/login');
	}
</script>

{#snippet navLinks()}
	{#each NAV_ITEMS as item (item.href)}
		{const isLocked = $derived(item.requiresAuth && !sessionStore.userId)}
		{const isActive = $derived(
			!isLocked &&
				(page.url.pathname === item.href || page.url.pathname.startsWith(`${item.href}/`)),
		)}
		{#if isLocked}
			<span
				aria-disabled="true"
				title="Log in to access {item.label}"
				class="flex cursor-not-allowed items-center rounded-md px-3 py-2 text-sm font-bold text-white/25 select-none"
			>
				{item.label}
			</span>
		{:else}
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
		{/if}
	{/each}
{/snippet}

{#snippet navSeason()}
	<div class="flex items-center justify-between gap-2 px-1 text-xs">
		<span class="font-bold text-white/75">Season {toRoman(sessionStore.season)}</span>
		{#if sessionStore.isPostSeason}
			<span class="font-bold text-highlight tabular-nums">
				{seasonTimerText === 'Post-Season' ? 'Post-Season' : seasonTimerText}
			</span>
		{:else if seasonTimerText}
			<span class="text-white/50 tabular-nums">{seasonTimerText}</span>
		{/if}
	</div>
{/snippet}

{#snippet navUser()}
	{#if sessionStore.userId}
		<div class="flex items-center gap-2.5 border-t border-white/10 pt-3">
			<img
				src={getAvatarUrl(sessionStore.userId, sessionStore.avatarVersion)}
				alt={sessionStore.user || 'User avatar'}
				onerror={fallbackImg('/images/uni_placeholder.png')}
				class="size-8 shrink-0 rounded-md border border-white/20 object-cover"
			/>
			<span
				class="min-w-0 flex-1 truncate text-sm font-bold text-white"
				title={sessionStore.user || ''}
			>
				{sessionStore.user || ''}
			</span>
		</div>
	{:else}
		<div class="border-t border-white/10 pt-3">
			<a
				href="/login"
				onclick={() => {
					SoundManager.play('button');
					onNavigate();
				}}
				class="btn-a block w-full text-center"
			>
				Log In
			</a>
		</div>
	{/if}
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

		{#if sessionStore.userId}
			<button
				type="button"
				title="Logout"
				disabled={loggingOut}
				onclick={onLogout}
				class="btn-c flex size-9 items-center justify-center"
			>
				<img src="/icons/logout.svg" alt="Logout" class="size-6" />
			</button>
		{/if}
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

		<div class="flex flex-col gap-3">
			{@render navSeason()}
			{@render navUser()}
			{@render navActions()}
		</div>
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

			<div class="flex flex-col gap-3 px-2">
				{@render navSeason()}
				{@render navUser()}
				{@render navActions()}
			</div>
		</nav>
	</div>
{/if}
<!-- end of markup -->
