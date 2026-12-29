<script>
	import { goto, invalidateAll } from '$app/navigation';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import LeagueDraft from './LeagueDraft.svelte';
	import LeagueFeedChat from './LeagueFeedChat.svelte';
	import LeagueLobby from './LeagueLobby.svelte';
	import LeagueOverview from './LeagueOverview.svelte';
	import LeagueSwitcher from './LeagueSwitcher.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { RealtimeListener } from '$lib/controllers/realtimeListener.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	let league = $derived(data.league);
	let team = $derived(data.team);
	let history = $derived(data.history || []);
	let chat = $derived(data.chat || []);
	let playersPool = $derived(data.players || []);
	let takenPlayers = $derived(data.taken_players || []);
	let draftBoard = $derived(data.draft_board || []);
	let standings = $derived(data.standings || []);
	let loadError = $derived(data.loadError || null);
	let pageLeagues = $derived(data.leagues?.length ? data.leagues : null);
	let allLeagues = $derived(pageLeagues || sessionStore.leagues);

	/**
	 * @type {{
	 *   open: boolean,
	 *   title: string,
	 *   message: string,
	 *   confirmText: string,
	 *   cancelText: string,
	 *   action: (() => Promise<void>) | null,
	 *   cancelMessage: string,
	 * }}
	 */
	let confirmModal = $state({
		open: false,
		title: '',
		message: '',
		confirmText: 'Confirm',
		cancelText: 'Cancel',
		action: null,
		cancelMessage: '',
	});

	/**
	 * @param {{
	 *   title: string,
	 *   message: string,
	 *   confirmText: string,
	 *   cancelText: string,
	 *   cancelMessage?: string,
	 *   action: () => Promise<void>
	 * }} config
	 */
	function openConfirm(config) {
		confirmModal = {
			open: true,
			title: config.title,
			message: config.message,
			confirmText: config.confirmText,
			cancelText: config.cancelText,
			cancelMessage: config.cancelMessage || '',
			action: config.action,
		};
	}

	let currentLeagueId = $derived(league?.league_id ?? null);
	let isLocked = $derived(Boolean(league?.locked));
	let isDraftComplete = $derived(Boolean(league?.draft_complete));
	let leaguemates = $derived(league?.leaguemates || []);
	let leaguemateNames = $derived(leaguemates.map((m) => m.manager_name));

	let leagueRefreshSeq = 0;

	$effect(() => {
		void data.league?.league_id;
		leagueRefreshSeq++;
	});

	async function refreshLeague() {
		const seq = ++leagueRefreshSeq;
		const reqLid = currentLeagueId;
		const res = await apiRequest('/api/league');
		if (seq !== leagueRefreshSeq || currentLeagueId !== reqLid) return;

		const nextLid = res.league?.league_id ?? null;
		if (reqLid && nextLid !== reqLid) {
			const target = nextLid ? `/league?league_id=${encodeURIComponent(nextLid)}` : '/league';
			await goto(target, { invalidateAll: true, replaceState: true });
			return;
		}

		loadError = null;
		league = res.league;
		team = res.team;
		history = res.history || [];
		chat = res.chat || [];
		takenPlayers = res.taken_players || [];
		draftBoard = res.draft_board || [];
		standings = res.standings || [];
		playersPool = res.players || [];
		if (res.leagues) {
			pageLeagues = res.leagues;
			sessionStore.setLeagues(res.leagues, nextLid);
		}
	}

	/** @param {string} targetId */
	async function switchLeague(targetId) {
		if (!targetId || targetId === currentLeagueId) return;
		SoundManager.play('loaded');
		await goto(`/league?league_id=${encodeURIComponent(targetId)}`, { invalidateAll: true });
	}

	// realtime listener
	$effect(() => {
		const lid = currentLeagueId;
		const token = sessionStore.accessToken;
		if (!lid || !token) return;

		const listener = new RealtimeListener(token, lid, async (topic) => {
			if (currentLeagueId !== lid) return;
			if (topic === 'chat') {
				try {
					/** @type {{ chat?: import('$lib/types.js').FeedEntry[] }} */
					const res = await apiRequest('/api/league/chat');
					if (currentLeagueId !== lid) return;
					chat = res.chat || [];
				} catch {
					// ignore transient chat errors
				}
			} else {
				try {
					await refreshLeague();
				} catch {
					// ignore transient refresh errors
				}
			}
		});
		listener.start();
		return () => listener.stop();
	});
</script>

<!-- markup -->
<div class="mb-10 flex flex-col gap-6 p-4 lg:gap-8 lg:p-6">
	{#if allLeagues.length > 0 || league}
		<header
			class="flex flex-col gap-4 border-b border-white/10 pb-6 lg:flex-row lg:items-start lg:justify-between lg:gap-8 lg:pb-8"
		>
			<div class="flex min-w-0 flex-1 flex-col gap-2">
				{#if league}
					<h1 class="text-2xl font-bold wrap-break-word lg:text-4xl 2xl:text-5xl">
						{league.league_name}
					</h1>
					<div class="flex flex-col gap-1 text-xs lg:text-sm">
						<p class="wrap-break-word text-white/70">
							<span class="font-bold text-white/90">Members:</span>
							{leaguemateNames.join(', ')}
						</p>
						<p class="wrap-break-word text-white/70">
							<span class="font-bold text-white/90">Forfeit:</span>
							<span class={league.forfeit ? 'text-forfeit' : 'text-white/50'}>
								{league.forfeit || 'Not yet set.'}
							</span>
						</p>
						{#if !isDraftComplete}
							<p class="break-all text-white/50">League ID: {league.league_id}</p>
						{/if}
					</div>
				{:else}
					<h1 class="text-2xl font-bold lg:text-4xl 2xl:text-5xl">Leagues</h1>
				{/if}
			</div>

			<div class="shrink-0 lg:pt-1">
				<LeagueSwitcher leagues={allLeagues} {currentLeagueId} onSelect={switchLeague} />
			</div>
		</header>
	{/if}

	{#if loadError}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-12 text-center">
			<p class="text-sm text-forfeit lg:text-lg">{loadError}</p>
			<button
				type="button"
				class="btn-a px-6"
				onclick={() => {
					SoundManager.play('button');
					invalidateAll();
				}}
			>
				Retry
			</button>
		</section>
	{:else if !league}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-14 text-center">
			<img src="/images/logo.png" alt="No leagues" class="size-20 object-contain lg:size-24" />
			{#if sessionStore.isPostSeason}
				<h1 class="text-xl font-bold text-highlight lg:text-3xl">
					Season {sessionStore.season} Post-Season
				</h1>
				<p class="text-xs text-white/70 lg:text-sm">
					Creating and joining leagues is closed until Season {sessionStore.season + 1} begins.
				</p>
				<a href="/globals" class="btn-a px-6" onclick={() => SoundManager.play('button')}>
					View Global Leaderboards
				</a>
			{:else}
				<h1 class="text-xl font-bold lg:text-3xl">No Leagues Yet</h1>
				<p class="text-xs text-white/60 lg:text-sm">
					Create a league with friends or join an existing one with a league ID.
				</p>
				<a href="/league/new" class="btn-a px-6" onclick={() => SoundManager.play('button')}>
					Create or Join a League
				</a>
			{/if}
		</section>
	{:else}
		{#if !isLocked && !isDraftComplete}
			<LeagueLobby {league} {team} onRefresh={refreshLeague} onConfirm={openConfirm} />
		{:else if !isDraftComplete}
			<LeagueDraft
				{league}
				{team}
				{playersPool}
				{takenPlayers}
				{draftBoard}
				onRefresh={refreshLeague}
				onConfirm={openConfirm}
			/>
		{:else}
			<LeagueOverview {league} {team} {standings} />
		{/if}

		<hr class="border-white/10" />

		<LeagueFeedChat
			leagueId={currentLeagueId}
			{leaguemates}
			{history}
			{chat}
			onChatUpdate={(entries) => {
				chat = entries;
			}}
		/>
	{/if}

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

<ConfirmModal
	open={confirmModal.open}
	title={confirmModal.title}
	message={confirmModal.message}
	confirmText={confirmModal.confirmText}
	cancelText={confirmModal.cancelText}
	onConfirm={async () => {
		const fn = confirmModal.action;
		confirmModal.open = false;
		if (fn) await fn();
	}}
	onCancel={() => {
		const msg = confirmModal.cancelMessage;
		confirmModal.open = false;
		if (msg) sessionStore.setStatus(msg, 2);
	}}
/>
<!-- end of markup -->
