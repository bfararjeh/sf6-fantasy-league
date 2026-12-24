<script>
	import { onMount } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { BANNER_FLAVOUR } from '$lib/data/texts.js';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let refreshCooldown = $state(false);
	let switching = $state(false);
	let flavour = $state(BANNER_FLAVOUR[0]);

	onMount(() => {
		flavour = BANNER_FLAVOUR[Math.floor(Math.random() * BANNER_FLAVOUR.length)];
	});

	let bannerConfig = $derived.by(() => {
		const msg = sessionStore.systemState?.banner_message;
		const updatedAt = sessionStore.systemState?.updated_at;
		const isFresh =
			msg && updatedAt && Date.now() - new Date(updatedAt).getTime() < 3 * 24 * 60 * 60 * 1000;

		if (isFresh) {
			if (msg.slice(0, 6) === 'Scores') {
				return {
					text: msg,
					bg: '#ffc933',
					color: '#C55900',
				};
			}
			return {
				text: msg,
				bg: '#551aff',
				color: '#FFFFFF',
			};
		}

		return {
			text: flavour,
			bg: '#141f60',
			color: '#888888',
		};
	});

	async function onRefresh() {
		if (refreshCooldown || !sessionStore.refreshHandler) return;
		refreshCooldown = true;
		SoundManager.play('button');
		sessionStore.refreshPending = true;
		sessionStore.setStatus('Refreshing...', 0);

		try {
			await sessionStore.refreshHandler();
			sessionStore.setStatus('Refreshed!', 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Refresh failed: ${msg}`, 2);
		} finally {
			sessionStore.refreshPending = false;
			setTimeout(() => {
				refreshCooldown = false;
			}, 5000);
		}
	}

	async function onLogout() {
		SoundManager.play('logout');
		try {
			await apiRequest('/api/auth/logout', { method: 'POST' });
		} catch {
			// ignore logout request errors
		}
		sessionStore.clear();
		await goto('/login');
	}

	/**
	 * Switches the active league cookie or opens the create/join screen.
	 *
	 * @param {Event & { currentTarget: HTMLSelectElement }} e
	 */
	async function onLeagueChange(e) {
		const selectEl = e.currentTarget;
		const val = selectEl.value;
		SoundManager.play('button');
		if (val === '__new__') {
			selectEl.value = sessionStore.activeLeagueId || '';
			await goto('/league?new=1');
			return;
		}
		if (!val || val === sessionStore.activeLeagueId || switching) return;
		switching = true;
		try {
			await apiRequest('/api/active-league', {
				method: 'POST',
				body: { league_id: val },
			});
			sessionStore.activeLeagueId = val;
			if (page.url.searchParams.has('league_id') || page.url.searchParams.has('new')) {
				const nextUrl = new URL(page.url);
				nextUrl.searchParams.delete('league_id');
				nextUrl.searchParams.delete('new');
				await goto(`${nextUrl.pathname}${nextUrl.search}`, { invalidateAll: true });
			} else {
				await invalidateAll();
			}
		} catch (err) {
			selectEl.value = sessionStore.activeLeagueId || '';
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to switch league: ${msg}`, 2);
		} finally {
			switching = false;
		}
	}
</script>

<!-- markup -->
<header
	class="flex min-h-13 w-full shrink-0 items-center gap-1.5 p-2 sm:min-h-15 sm:gap-2.5 sm:p-2.5"
>
	<div
		class="line-clamp-2 min-w-0 flex-1 rounded-md px-2.5 py-1.5 text-[11px] leading-snug font-medium sm:line-clamp-none sm:px-3 sm:py-2 sm:text-[13px]"
		style="background-color: {bannerConfig.bg}; color: {bannerConfig.color};"
	>
		{bannerConfig.text}
	</div>

	{#if sessionStore.leagues.length > 0}
		<select
			aria-label="Active league"
			value={sessionStore.activeLeagueId || ''}
			disabled={switching}
			onchange={onLeagueChange}
			class="sf-input h-8.5 max-w-36 shrink-0 cursor-pointer text-[12px] sm:h-10 sm:max-w-48 sm:text-[13px]"
		>
			{#each sessionStore.leagues as l (l.league_id)}
				<option value={l.league_id}>{l.league_name}</option>
			{/each}
			<option value="__new__">+ Create / Join</option>
		</select>
	{/if}

	{#if sessionStore.showRefreshButton}
		<button
			type="button"
			title="Refresh"
			disabled={refreshCooldown}
			onclick={onRefresh}
			class="btn-b flex size-8.5 shrink-0 items-center justify-center sm:size-10"
		>
			<img src="/icons/refresh.svg" alt="Refresh" class="size-6 sm:size-8" />
		</button>
	{/if}

	<button
		type="button"
		title="Help"
		onclick={() => {
			SoundManager.play('button');
			sessionStore.helpOpen = true;
		}}
		class="btn-b flex size-8.5 shrink-0 items-center justify-center sm:size-10"
	>
		<img src="/icons/help.svg" alt="Help" class="size-6 sm:size-8" />
	</button>

	<button
		type="button"
		title="Settings"
		onclick={() => {
			SoundManager.play('button');
			sessionStore.settingsOpen = true;
		}}
		class="btn-b flex size-8.5 shrink-0 items-center justify-center sm:size-10"
	>
		<img src="/icons/settings.svg" alt="Settings" class="size-6 sm:size-8" />
	</button>

	<button
		type="button"
		title="Logout"
		onclick={onLogout}
		class="btn-c flex size-8.5 shrink-0 items-center justify-center sm:size-10"
	>
		<img src="/icons/logout.svg" alt="Logout" class="size-6 sm:size-8" />
	</button>
</header>
<!-- end of markup -->
