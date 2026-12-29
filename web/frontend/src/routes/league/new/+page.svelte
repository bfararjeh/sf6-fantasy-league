<script>
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let joinLeagueId = $state('');
	let createLeagueName = $state('');
	let activeAction = $state(/** @type {'join' | 'create' | null} */ (null));
	let busy = $derived(activeAction !== null);

	$effect(() => {
		const joinParam = page.url.searchParams.get('join');
		if (joinParam) {
			joinLeagueId = joinParam;
		}
	});

	/** @param {SubmitEvent} [e] */
	async function joinLeague(e) {
		e?.preventDefault();
		const lid = joinLeagueId.trim();
		if (!lid) {
			sessionStore.setStatus('Please enter a league ID.', 2);
			return;
		}
		activeAction = 'join';
		sessionStore.setStatus('Joining league...', 0);
		try {
			await apiRequest('/api/league/join', { method: 'POST', body: { league_id: lid } });
			await goto(`/league?league_id=${encodeURIComponent(lid)}`, { invalidateAll: true });
			sessionStore.setStatus('League joined successfully!', 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to join league: ${msg}`, 2);
		} finally {
			activeAction = null;
		}
	}

	/** @param {SubmitEvent} [e] */
	async function createLeague(e) {
		e?.preventDefault();
		const name = createLeagueName.trim();
		if (!name) {
			sessionStore.setStatus('Please enter a league name.', 2);
			return;
		}
		activeAction = 'create';
		sessionStore.setStatus('Creating league...', 0);
		try {
			/** @type {{ league_id?: string }} */
			const res = await apiRequest('/api/league/create', {
				method: 'POST',
				body: { league_name: name },
			});
			const target = res?.league_id
				? `/league?league_id=${encodeURIComponent(res.league_id)}`
				: '/league';
			await goto(target, { invalidateAll: true });
			sessionStore.setStatus('League created successfully!', 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to create league: ${msg}`, 2);
		} finally {
			activeAction = null;
		}
	}
</script>

<!-- markup -->
<div class="mb-10 flex flex-col gap-6 p-4 lg:gap-8 lg:p-6">
	<header
		class="flex flex-col gap-4 border-b border-white/10 pb-6 lg:flex-row lg:items-center lg:justify-between lg:pb-8"
	>
		<div class="flex flex-col gap-1">
			<h1 class="text-2xl font-bold lg:text-4xl 2xl:text-5xl">New League</h1>
			<p class="text-xs text-white/60 lg:text-sm">
				Start a new league or join one with an invite ID.
			</p>
		</div>

		{#if sessionStore.leagues.length > 0}
			<a
				href="/league"
				onclick={() => SoundManager.play('button')}
				class="flex w-fit items-center gap-1.5 text-xs font-bold text-white/70 transition-colors hover:text-white lg:text-sm"
			>
				<img src="/icons/chevron_right.svg" alt="" class="size-4 rotate-180 opacity-70" />
				<span>Back to Leagues</span>
			</a>
		{/if}
	</header>

	{#if sessionStore.isPostSeason}
		<p
			class="rounded-lg border border-highlight/40 bg-tile-bg px-4 py-3 text-center text-xs font-bold text-highlight lg:text-sm"
		>
			Season {sessionStore.season} is in the post-season. Creating or joining leagues will reopen in Season
			{sessionStore.season + 1}.
		</p>
	{/if}

	<div class="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
		<form
			onsubmit={createLeague}
			class="flex flex-col justify-between gap-6 rounded-lg bg-tile-bg p-5 lg:p-8"
		>
			<div class="flex flex-col gap-4">
				<div class="flex flex-col gap-1">
					<h2 class="text-xl font-bold lg:text-2xl">Create a League</h2>
					<p class="text-xs text-white/60 lg:text-sm">
						Up to 5 managers can draft and compete across the CPT season.
					</p>
				</div>

				<div class="flex flex-col gap-1.5">
					<label for="create-league-name" class="text-xs font-bold text-white/80 lg:text-sm">
						League Name
					</label>
					<input
						id="create-league-name"
						type="text"
						placeholder="Enter league name"
						maxlength={24}
						bind:value={createLeagueName}
						disabled={busy}
						class="rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
					/>
				</div>
			</div>

			<button type="submit" disabled={busy || !createLeagueName.trim()} class="btn-a w-full">
				{activeAction === 'create' ? 'Creating...' : 'Create League'}
			</button>
		</form>

		<form
			onsubmit={joinLeague}
			class="flex flex-col justify-between gap-6 rounded-lg bg-tile-bg p-5 lg:p-8"
		>
			<div class="flex flex-col gap-4">
				<div class="flex flex-col gap-1">
					<h2 class="text-xl font-bold lg:text-2xl">Join a League</h2>
					<p class="text-xs text-white/60 lg:text-sm">
						Paste the League ID shared by the league owner.
					</p>
				</div>

				<div class="flex flex-col gap-1.5">
					<label for="join-league-id" class="text-xs font-bold text-white/80 lg:text-sm">
						League ID
					</label>
					<input
						id="join-league-id"
						type="text"
						placeholder="Enter league ID"
						bind:value={joinLeagueId}
						disabled={busy}
						class="rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
					/>
				</div>
			</div>

			<button type="submit" disabled={busy || !joinLeagueId.trim()} class="btn-a w-full">
				{activeAction === 'join' ? 'Joining...' : 'Join League'}
			</button>
		</form>
	</div>

	<p
		aria-live="polite"
		class="flex h-10 items-center justify-center text-center text-xs font-bold lg:text-sm {sessionStore.statusCode ===
		1
			? 'text-gain'
			: sessionStore.statusCode === 2
				? 'text-forfeit'
				: 'text-white/70'}"
	>
		<span class="line-clamp-2" title={sessionStore.statusMessage}>
			{sessionStore.statusMessage}
		</span>
	</p>
</div>
<!-- end of markup -->
