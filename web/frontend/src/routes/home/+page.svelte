<script>
	import { invalidateAll } from '$app/navigation';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import NotificationsPanel from '$lib/components/NotificationsPanel.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import {
		fallbackImg,
		formatCountdown,
		formatEventTier,
		formatUtcTimestamp,
		getAvatarUrl,
		getPlayerUrl,
		isCapcomCupTier,
	} from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	let leagues = $derived(data.leagues || []);
	let topTeams = $derived(data.top_worldwide?.top_teams || []);
	let nextEvent = $derived(data.next_event);
	let lastEvent = $derived(data.last_event);
	let activeTradeWindow = $derived(data.active_trade_window);
	let nextTradeWindow = $derived(data.next_trade_window);
	let notifications = $derived(data.notifications || []);
	let lastEventWinner = $derived(lastEvent?.standings?.[0] || null);

	$effect(() => {
		sessionStore.setNotifications(notifications);
	});

	/**
	 * @param {number | null | undefined} rank
	 * @returns {string}
	 */
	function rankColor(rank) {
		if (rank === 1) return 'text-rank-gold';
		if (rank === 2) return 'text-rank-silver';
		if (rank === 3) return 'text-rank-bronze';
		return 'text-white/70';
	}

	const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

	let isPostSeason = $derived(sessionStore.isPostSeason);
	let seasonEndAt = $derived(sessionStore.systemState?.season_end_at || null);
	let nextSeasonAt = $derived(sessionStore.systemState?.next_season_at || null);
	let seasonCountdownTarget = $derived(isPostSeason ? nextSeasonAt : seasonEndAt);

	let nowMs = $state(Date.now());
	/** @type {string | null} */
	let refreshedTradeTarget = null;
	$effect(() => {
		if (!activeTradeWindow && !nextTradeWindow && !seasonCountdownTarget && !isPostSeason) return;
		const id = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
		return () => clearInterval(id);
	});

	let seasonEndRemainingMs = $derived(seasonEndAt ? new Date(seasonEndAt).getTime() - nowMs : null);
	let nextSeasonRemainingMs = $derived(
		nextSeasonAt ? new Date(nextSeasonAt).getTime() - nowMs : null,
	);
	let showSeasonClosingTile = $derived(
		!isPostSeason &&
			seasonEndRemainingMs !== null &&
			Number.isFinite(seasonEndRemainingMs) &&
			seasonEndRemainingMs > 0 &&
			seasonEndRemainingMs <= SIXTY_DAYS_MS,
	);
	let seasonCountdown = $derived.by(() => {
		const target = isPostSeason ? nextSeasonAt : seasonEndAt;
		if (!target) return '';
		return formatCountdown(Math.floor((new Date(target).getTime() - nowMs) / 1000));
	});

	let tradeCountdownTarget = $derived(
		activeTradeWindow?.end_date || nextTradeWindow?.start_date || null,
	);
	let tradeCountdown = $derived.by(() => {
		if (!tradeCountdownTarget) return '';
		return formatCountdown(Math.floor((new Date(tradeCountdownTarget).getTime() - nowMs) / 1000));
	});

	$effect(() => {
		if (!tradeCountdownTarget) return;
		const targetMs = new Date(tradeCountdownTarget).getTime();
		if (
			Number.isFinite(targetMs) &&
			nowMs >= targetMs &&
			refreshedTradeTarget !== tradeCountdownTarget
		) {
			refreshedTradeTarget = tradeCountdownTarget;
			invalidateAll();
		}
	});

	/** @type {HTMLInputElement | null} */
	let fileInput = $state(null);
	let uploading = $state(false);
	let modalOpen = $state(false);
	let modalMessage = $state('');

	/** @param {Event & { currentTarget: HTMLInputElement }} e */
	async function uploadAvatar(e) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file) return;

		uploading = true;
		const formData = new FormData();
		formData.append('avatar', file);

		try {
			await apiRequest('/api/auth/avatar', {
				method: 'POST',
				body: formData,
				isFormData: true,
			});
			sessionStore.bumpAvatarVersion();
			modalMessage = 'Avatar updated successfully!';
			modalOpen = true;
			SoundManager.play('success');
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			modalMessage = `Avatar update failed: ${msg}`;
			modalOpen = true;
			SoundManager.play('error');
		} finally {
			uploading = false;
		}
	}
</script>

<!-- markup -->
<div class="mb-10 flex flex-col gap-6 p-4 lg:gap-8 lg:p-6">
	<!-- top row -->
	{#if sessionStore.userId}
		<div class="flex flex-col items-center gap-6 lg:flex-row lg:items-stretch lg:gap-10 2xl:gap-14">
			<div class="flex flex-col items-center gap-4">
				<img
					src={getAvatarUrl(sessionStore.userId, sessionStore.avatarVersion)}
					alt={sessionStore.user || 'User avatar'}
					onerror={fallbackImg('/images/uni_placeholder.png')}
					class="size-48 rounded-md border-3 border-white object-cover lg:size-52 2xl:size-64"
				/>

				<input
					bind:this={fileInput}
					type="file"
					accept=".png,.jpg,.jpeg,.webp,.bmp"
					class="hidden"
					onchange={uploadAvatar}
				/>

				<button
					type="button"
					disabled={uploading}
					class="btn-a px-4"
					onclick={() => {
						SoundManager.play('prompt');
						fileInput?.click();
					}}
				>
					{uploading ? 'Uploading...' : 'Change Avatar'}
				</button>
			</div>

			<div class="flex min-w-0 flex-1 flex-col justify-center gap-2 text-center lg:text-left">
				<h1 class="text-2xl font-bold wrap-break-word lg:text-4xl 2xl:text-5xl">
					Welcome back, {sessionStore.user || ''}.
				</h1>
				<p class="text-xs break-all text-white/70 lg:text-sm">
					User ID: {sessionStore.userId}
				</p>
			</div>

			<NotificationsPanel variant="desktop" {notifications} />
		</div>
	{:else}
		<div
			class="flex flex-col items-center justify-between gap-4 border-b border-white/10 pb-6 text-center sm:flex-row sm:text-left lg:pb-8"
		>
			<div class="flex min-w-0 flex-col items-center gap-4 sm:flex-row">
				<img
					src="/images/logo.png"
					alt="Fantasy SF6"
					class="size-24 shrink-0 object-contain md:hidden"
				/>
				<div class="min-w-0">
					<h1 class="text-4xl font-bold wrap-break-word lg:text-5xl 2xl:text-6xl">Fantasy SF6</h1>
					<p class="mt-1 text-xs text-white/70 lg:text-sm">
						Draft players, compete with your friends, and collect the most points before Capcom Cup
						to win!
					</p>
				</div>
			</div>

			<div class="flex shrink-0 items-center gap-3">
				<a href="/login" class="btn-a px-5" onclick={() => SoundManager.play('loaded')}>Log In</a>
				<a href="/signup" class="btn-a px-5" onclick={() => SoundManager.play('loaded')}>Sign Up</a>
			</div>
		</div>
	{/if}

	{#if data.loadError}
		<p
			class="rounded-lg border border-badge-red bg-card-bg px-4 py-3 text-center text-sm text-forfeit"
		>
			{data.loadError}
		</p>
	{/if}

	<!-- tiles -->
	<div class="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
		{#if isPostSeason}
			<div
				class="flex flex-col items-center gap-4 rounded-xl border border-rank-gold/50 bg-tile-bg p-5 text-center lg:col-span-2 lg:p-6"
			>
				<h2 class="text-2xl font-bold text-highlight lg:text-3xl 2xl:text-4xl">
					Season {sessionStore.season} Complete
				</h2>
				<p class="max-w-2xl text-xs text-white/75 lg:text-sm">
					The results are in! Check your final rankings within your league before Season {sessionStore.season +
						1} begins.
				</p>

				{#if nextSeasonRemainingMs !== null && nextSeasonRemainingMs > 0 && nextSeasonAt}
					<div class="flex flex-col items-center gap-1.5">
						<p
							class="rounded-lg bg-btn-primary px-4 py-1.5 text-xl font-bold text-white tabular-nums lg:text-2xl 2xl:text-3xl"
						>
							{seasonCountdown}
						</p>
						<p class="text-xs text-white/60 lg:text-sm">
							Season {sessionStore.season + 1} begins {formatUtcTimestamp(
								nextSeasonAt,
								'longMonthDayTime',
							)}
						</p>
					</div>
				{/if}

				<div class="flex flex-wrap items-center justify-center gap-3 pt-1">
					{#if sessionStore.userId && leagues.length > 0}
						<a
							href="/league"
							class="btn-a px-5 text-center"
							onclick={() => SoundManager.play('loaded')}
						>
							Go to My Leagues
						</a>
					{/if}
					<a
						href="/globals"
						class="btn-a px-5 text-center"
						onclick={() => SoundManager.play('loaded')}
					>
						View Global Leaderboards
					</a>
				</div>
			</div>
		{:else if showSeasonClosingTile && seasonEndAt}
			<div
				class="flex flex-col items-center gap-4 rounded-xl border border-badge-red/60 bg-tile-bg p-5 text-center lg:col-span-2 lg:p-6"
			>
				<h2 class="text-2xl font-bold lg:text-3xl 2xl:text-4xl">
					Season {sessionStore.season} Ends Soon
				</h2>
				<p
					class="rounded-lg bg-badge-red px-4 py-1.5 text-xl font-bold text-white tabular-nums lg:text-2xl 2xl:text-3xl"
				>
					{seasonCountdown}
				</p>
				<p class="text-xs text-white/70 lg:text-sm">
					Season {sessionStore.season} ends on {formatUtcTimestamp(seasonEndAt, 'monthDayYear')}
					with Capcom Cup!
				</p>
				<a
					href="/events"
					class="btn-a px-5 text-center"
					onclick={() => SoundManager.play('loaded')}
				>
					View Remaining Events
				</a>
			</div>
		{/if}

		<!-- event tile -->
		<div
			class="flex min-h-64 flex-col gap-4 rounded-xl border border-gray-700 bg-tile-bg p-4 lg:min-h-80 lg:p-6"
		>
			<h2 class="text-center text-2xl font-bold lg:text-3xl 2xl:text-4xl">Next Event</h2>

			{#if nextEvent}
				<div
					class="flex flex-1 flex-col items-center justify-center gap-4 text-center lg:flex-row lg:gap-6 lg:text-left"
				>
					<img
						src={nextEvent.image_url}
						alt={nextEvent.name}
						onerror={fallbackImg('/images/event_placeholder.png')}
						class="size-28 object-contain lg:size-36 2xl:size-40"
					/>

					<div class="flex min-w-0 flex-col gap-1 lg:gap-2">
						<p
							class="line-clamp-2 text-lg font-bold wrap-break-word lg:text-xl"
							title={nextEvent.name}
						>
							{nextEvent.name}
						</p>
						<p class="text-xs text-white/70 lg:text-sm">
							{formatUtcTimestamp(nextEvent.start_weekend, 'monthDayYear')} -
							{formatUtcTimestamp(nextEvent.end_date, 'monthDayYear')}
						</p>
						<p
							class="text-xs lg:text-sm {isCapcomCupTier(nextEvent.tier)
								? 'font-bold text-rank-gold'
								: 'text-white/50'}"
						>
							{formatEventTier(nextEvent.tier)}
						</p>
					</div>
				</div>
			{:else}
				<div class="flex flex-1 flex-col items-center justify-center gap-2 text-center">
					<img src="/images/logo.png" alt="Season over" class="size-20 object-contain lg:size-24" />
					<p class="text-lg font-bold lg:text-xl">Season Over</p>
					<p class="text-xs text-white/70 lg:text-sm">
						No upcoming events remaining for Season {sessionStore.season}.
					</p>
				</div>
			{/if}

			<a href="/events" class="btn-a text-center" onclick={() => SoundManager.play('loaded')}>
				Go to Events
			</a>
		</div>

		<!-- trade tile -->
		<div
			class="flex min-h-64 flex-col gap-4 rounded-xl border border-gray-700 bg-tile-bg p-4 lg:min-h-80 lg:p-6"
		>
			<h2 class="text-center text-2xl font-bold lg:text-3xl 2xl:text-4xl">Next Trade Window</h2>

			{#if activeTradeWindow}
				<div class="flex flex-1 flex-col items-center justify-center gap-2 text-center">
					<p class="text-lg font-bold text-gain lg:text-xl">Live!</p>
					<p
						class="rounded-lg bg-gain px-3 py-1 text-xl font-bold text-white lg:text-2xl 2xl:text-3xl"
					>
						{tradeCountdown}
					</p>
					<p class="text-xs text-white/70 lg:text-sm">
						Closes {formatUtcTimestamp(activeTradeWindow.end_date, 'longMonthDayTime')}
					</p>
				</div>
			{:else if nextTradeWindow}
				<div class="flex flex-1 flex-col items-center justify-center gap-2 text-center">
					<p
						class="rounded-lg bg-badge-red px-3 py-1 text-xl font-bold text-white lg:text-2xl 2xl:text-3xl"
					>
						{tradeCountdown}
					</p>
					<p class="text-sm font-bold lg:text-lg 2xl:text-xl">
						{formatUtcTimestamp(nextTradeWindow.start_date, 'monthDayYear')} -
						{formatUtcTimestamp(nextTradeWindow.end_date, 'monthDayYear')}
					</p>
					<p class="text-xs text-white/70 lg:text-sm">
						Opens {formatUtcTimestamp(nextTradeWindow.start_date, 'longMonthDayTime')}
					</p>
				</div>
			{:else}
				<div class="flex flex-1 flex-col items-center justify-center gap-2 text-center">
					<img
						src="/images/logo.png"
						alt="No trade windows"
						class="size-20 object-contain lg:size-24"
					/>
					<p class="text-lg font-bold lg:text-xl">No Upcoming Trade Windows</p>
					<p class="text-xs text-white/70 lg:text-sm">
						No trade windows remaining for Season {sessionStore.season}.
					</p>
				</div>
			{/if}

			{#if sessionStore.userId}
				<a href="/trades" class="btn-a text-center" onclick={() => SoundManager.play('loaded')}>
					Go to Trades
				</a>
			{:else}
				<a href="/login" class="btn-a text-center" onclick={() => SoundManager.play('loaded')}>
					Log In to Trade
				</a>
			{/if}
		</div>

		{#if sessionStore.userId}
			<!-- leagues tile -->
			<div
				class="flex min-h-64 flex-col gap-6 rounded-xl border border-gray-700 bg-tile-bg p-4 lg:col-span-2 lg:min-h-112 lg:p-6"
			>
				<h2 class="py-2 text-center text-3xl font-bold lg:text-5xl 2xl:text-6xl">My Leagues</h2>

				{#if leagues.length > 0}
					<div class="flex flex-1 flex-col gap-3">
						{#each leagues as league (league.league_id)}
							<div
								class="flex flex-col gap-4 rounded-lg bg-card-bg p-4 lg:grid lg:grid-cols-4 lg:items-center lg:gap-6 lg:p-6"
							>
								<div class="flex min-w-0 items-start justify-between gap-4 lg:flex-col lg:gap-2">
									<div class="min-w-0">
										<p
											class="truncate text-lg font-bold lg:text-xl"
											title={league.team_name || 'No Team Yet'}
										>
											{league.team_name || 'No Team Yet'}
										</p>
										<p class="truncate text-xs text-white/70 lg:text-sm" title={league.league_name}>
											{league.league_name}
										</p>
									</div>

									<div class="shrink-0 text-right lg:text-left">
										{#if league.draft_complete && league.rank !== null}
											<p class="text-lg font-bold lg:text-xl {rankColor(league.rank)}">
												#{league.rank}
												<span class="text-xs font-normal text-white/50 lg:text-sm">
													/ {league.team_count}
												</span>
											</p>
											<p class="text-sm font-bold text-gain lg:text-lg">
												{league.total_points} pts
											</p>
										{:else}
											<p class="text-xs text-white/70 lg:text-sm">
												{league.locked ? 'Draft in progress' : 'Unranked'}
											</p>
											<p class="text-xs text-white/50 lg:text-sm">
												{league.member_count}
												{league.member_count === 1 ? 'member' : 'members'}
											</p>
										{/if}
									</div>
								</div>

								{#if league.players.length > 0}
									<div class="@container lg:col-span-2">
										<div
											class="mx-auto flex flex-wrap justify-center gap-3 {league.players.length ===
											5
												? 'roster-five'
												: ''}"
										>
											{#each league.players as player (player.player_name)}
												<div
													class="flex w-20 shrink-0 flex-col items-center gap-1 lg:w-24 2xl:w-32"
												>
													<img
														src={getPlayerUrl(player.player_name)}
														alt={player.player_name}
														title={player.player_name}
														onerror={fallbackImg('/images/uni_placeholder.png')}
														class="size-20 rounded-md border border-white/30 object-cover lg:size-24 2xl:size-32"
													/>
													<p
														class="w-full truncate text-center text-xs font-bold lg:text-sm"
														title={player.player_name}
													>
														{player.player_name}
													</p>
												</div>
											{/each}
										</div>
									</div>
								{:else}
									<p class="text-center text-xs text-white/50 lg:col-span-2 lg:text-sm">
										{league.locked ? 'Draft in progress' : 'Waiting for draft'}
									</p>
								{/if}

								<div class="flex justify-center lg:justify-end">
									<a
										href="/league?league_id={league.league_id}"
										class="btn-a w-full px-4 text-center lg:w-auto"
										onclick={() => SoundManager.play('loaded')}
									>
										Go to League
									</a>
								</div>
							</div>
						{/each}
					</div>
				{:else}
					<div class="flex flex-1 flex-col items-center justify-center gap-2 text-center">
						<img
							src="/images/logo.png"
							alt="No leagues"
							class="size-20 object-contain lg:size-24"
						/>
						<p class="text-lg font-bold lg:text-xl">You Have No Leagues</p>
						<p class="text-xs text-white/70 lg:text-sm">
							Create a league or join an existing one to start drafting.
						</p>
					</div>

					<a href="/league" class="btn-a text-center" onclick={() => SoundManager.play('loaded')}>
						Go to Leagues
					</a>
				{/if}
			</div>
		{/if}

		<!-- last event tile -->
		<div
			class="flex min-h-64 flex-col gap-6 rounded-xl border border-gray-700 bg-tile-bg p-4 lg:col-span-2 lg:min-h-112 lg:p-6"
		>
			<h2 class="py-2 text-center text-3xl font-bold lg:text-5xl 2xl:text-6xl">Last Event</h2>

			{#if lastEvent}
				<div class="flex flex-1 flex-col gap-6">
					<div class="flex flex-col items-center gap-6 border-b border-white/10 pb-6 text-center">
						<div class="flex min-w-0 flex-col items-center gap-4 lg:flex-row lg:gap-6 lg:text-left">
							<img
								src={lastEvent.event.image_url}
								alt={lastEvent.event.name}
								onerror={fallbackImg('/images/event_placeholder.png')}
								class="size-28 shrink-0 object-contain lg:size-36 2xl:size-40"
							/>

							<div class="flex min-w-0 flex-col gap-1 lg:gap-2">
								<p
									class="line-clamp-2 text-2xl font-bold wrap-break-word lg:text-3xl 2xl:text-4xl"
									title={lastEvent.event.name}
								>
									{lastEvent.event.name}
								</p>
								<p class="text-xs text-white/70 lg:text-sm">
									{formatUtcTimestamp(lastEvent.event.start_weekend, 'monthDayYear')} -
									{formatUtcTimestamp(lastEvent.event.end_date, 'monthDayYear')}
								</p>
								<p
									class="text-xs lg:text-sm {isCapcomCupTier(lastEvent.event.tier)
										? 'font-bold text-rank-gold'
										: 'text-white/50'}"
								>
									{formatEventTier(lastEvent.event.tier)}
								</p>
							</div>
						</div>

						{#if lastEventWinner}
							<div class="flex min-w-0 flex-col items-center gap-2 text-center">
								<img
									src={getPlayerUrl(lastEventWinner.player)}
									alt={lastEventWinner.player}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="glow-rank-gold size-36 shrink-0 rounded-md border-2 border-rank-gold object-cover lg:size-52 2xl:size-64"
								/>
								<p
									class="max-w-full truncate text-xl font-bold lg:text-3xl"
									title={lastEventWinner.player}
								>
									{lastEventWinner.player}
								</p>
								<p class="text-sm font-bold text-gain lg:text-xl">
									+{lastEventWinner.points} pts
								</p>
							</div>
						{/if}
					</div>

					{#if lastEvent.standings.length > 0}
						{#if lastEvent.standings.length > 1}
							<div class="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
								{#each lastEvent.standings.slice(1, 4) as row (`${row.rank}-${row.player}`)}
									<div class="flex items-center gap-4 rounded-lg bg-card-bg p-4 lg:p-5">
										<span
											class="w-8 shrink-0 text-center text-xl font-bold lg:text-2xl {rankColor(
												row.rank,
											)}"
										>
											#{row.rank}
										</span>
										<img
											src={getPlayerUrl(row.player)}
											alt={row.player}
											onerror={fallbackImg('/images/uni_placeholder.png')}
											class="size-14 shrink-0 rounded-md border border-white/30 object-cover lg:size-16 2xl:size-20"
										/>
										<div class="min-w-0">
											<p class="truncate text-sm font-bold lg:text-lg" title={row.player}>
												{row.player}
											</p>
											<p class="text-xs font-bold text-gain lg:text-sm">+{row.points} pts</p>
										</div>
									</div>
								{/each}
							</div>
						{/if}

						{#if lastEvent.standings.length > 4}
							<div
								class="grid grid-cols-1 gap-x-8 rounded-lg bg-card-bg px-4 py-2 sm:grid-cols-2 lg:grid-cols-3 lg:px-6 lg:py-3"
							>
								{#each lastEvent.standings.slice(4, 16) as row (`${row.rank}-${row.player}`)}
									<div
										class="flex items-center justify-between gap-3 border-b border-white/10 py-2.5"
									>
										<div class="flex min-w-0 items-center gap-3">
											<span class="w-7 shrink-0 text-xs font-bold text-white/50 lg:text-sm">
												#{row.rank}
											</span>
											<img
												src={getPlayerUrl(row.player)}
												alt={row.player}
												onerror={fallbackImg('/images/uni_placeholder.png')}
												class="size-8 shrink-0 rounded object-cover"
											/>
											<span class="truncate text-xs font-bold lg:text-sm" title={row.player}>
												{row.player}
											</span>
										</div>
										<span class="shrink-0 text-xs font-bold text-gain lg:text-sm">
											+{row.points} pts
										</span>
									</div>
								{/each}
							</div>
						{/if}
					{:else}
						<p class="flex-1 text-center text-sm text-white/50">
							No standings recorded for this event.
						</p>
					{/if}
				</div>

				<a
					href="/events?event_id={lastEvent.event.id}"
					class="btn-a truncate text-center"
					title="Go to {lastEvent.event.name}"
					onclick={() => SoundManager.play('loaded')}
				>
					Go to {lastEvent.event.name}
				</a>
			{:else}
				<div class="flex flex-1 flex-col items-center justify-center gap-2 text-center">
					<img
						src="/images/logo.png"
						alt="No completed events"
						class="size-20 object-contain lg:size-24"
					/>
					<p class="text-lg font-bold lg:text-xl">No Completed Events Yet</p>
					<p class="text-xs text-white/70 lg:text-sm">
						Results will appear here after the first tournament finishes.
					</p>
				</div>

				<a href="/events" class="btn-a text-center" onclick={() => SoundManager.play('loaded')}>
					Go to Events
				</a>
			{/if}
		</div>

		<!-- top worldwide tile -->
		<div
			class="flex min-h-64 flex-col gap-6 rounded-xl border border-gray-700 bg-tile-bg p-4 lg:col-span-2 lg:min-h-112 lg:p-6"
		>
			<h2 class="py-2 text-center text-3xl font-bold lg:text-5xl 2xl:text-6xl">
				Global Leaderboards
			</h2>

			{#if topTeams.length > 0}
				<div class="flex flex-1 flex-col justify-center gap-3">
					{#each topTeams.slice(0, 3) as team (team.team_id)}
						<div
							class="flex items-center justify-between gap-3 rounded-lg bg-card-bg p-4 lg:gap-6 lg:p-6"
						>
							<div class="flex min-w-0 items-center gap-3 lg:gap-6">
								<span
									class="w-8 shrink-0 text-center text-xl font-bold lg:w-10 lg:text-2xl 2xl:w-12 2xl:text-3xl {rankColor(
										team.rank,
									)}"
								>
									#{team.rank}
								</span>
								<img
									src={getAvatarUrl(
										team.user_id,
										team.user_id === sessionStore.userId ? sessionStore.avatarVersion : 0,
									)}
									alt={team.username}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="size-12 shrink-0 rounded-md border border-white/30 object-cover lg:size-16 2xl:size-24"
								/>
								<div class="min-w-0">
									<p
										class="truncate text-sm font-bold lg:text-lg 2xl:text-xl"
										title={team.teamname}
									>
										{team.teamname}
									</p>
									<p
										class="truncate text-xs text-white/70 lg:text-sm"
										title="{team.username}{team.league_name ? ` - ${team.league_name}` : ''}"
									>
										{team.username}{team.league_name ? ` - ${team.league_name}` : ''}
									</p>
								</div>
							</div>
							<p class="shrink-0 text-sm font-bold text-gain lg:text-lg">{team.total_points} pts</p>
						</div>
					{/each}
				</div>
			{:else}
				<div class="flex flex-1 flex-col items-center justify-center gap-2 text-center">
					<img
						src="/images/logo.png"
						alt="No global standings"
						class="size-20 object-contain lg:size-24"
					/>
					<p class="text-lg font-bold lg:text-xl">No Global Standings Yet</p>
					<p class="text-xs text-white/70 lg:text-sm">
						Standings will appear once leagues finish drafting for Season {sessionStore.season}.
					</p>
				</div>
			{/if}

			<a href="/globals" class="btn-a text-center" onclick={() => SoundManager.play('loaded')}>
				Go to Leaderboards
			</a>
		</div>
	</div>
</div>

<ConfirmModal
	open={modalOpen}
	title="Change Avatar"
	message={modalMessage}
	confirmText="OK"
	showCancel={false}
	onConfirm={() => {
		modalOpen = false;
	}}
/>
<!-- end of markup -->
