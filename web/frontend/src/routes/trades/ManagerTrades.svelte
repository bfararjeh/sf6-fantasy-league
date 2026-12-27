<script>
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, formatUtcTimestamp, getAvatarUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   myUserId?: string | null,
	 *   myTeamPlayers?: import('$lib/types.js').StandingPlayer[],
	 *   standings?: import('$lib/types.js').StandingEntry[],
	 *   incomingRequests?: import('$lib/types.js').TradeRequest[],
	 *   outgoingRequests?: import('$lib/types.js').TradeRequest[],
	 *   tradesRemaining?: number,
	 *   busy?: boolean,
	 *   feedback?: { text: string, tone: 'ok' | 'err', scope?: string } | null,
	 *   onCreateOffer: (
	 *     mate: import('$lib/types.js').StandingEntry,
	 *     myPlayerName: string,
	 *     theirPlayerName: string,
	 *     note: string | null,
	 *     onSent: () => void,
	 *   ) => void,
	 *   onAccept: (r: import('$lib/types.js').TradeRequest) => void,
	 *   onReject: (r: import('$lib/types.js').TradeRequest) => void,
	 *   onCancel: (r: import('$lib/types.js').TradeRequest) => void,
	 * }}
	 */
	let {
		myUserId = null,
		myTeamPlayers = [],
		standings = [],
		incomingRequests = [],
		outgoingRequests = [],
		tradesRemaining = 0,
		busy = false,
		feedback = null,
		onCreateOffer,
		onAccept,
		onReject,
		onCancel,
	} = $props();

	let composerOpen = $state(false);
	let selectedMateId = $state(/** @type {string | null} */ (null));
	let selectedMyName = $state('');
	let selectedTheirName = $state('');
	let note = $state('');

	let otherManagers = $derived(standings.filter((m) => m.user_id !== myUserId));
	let selectedMate = $derived(otherManagers.find((m) => m.user_id === selectedMateId) || null);

	$effect(() => {
		if (selectedMateId && !selectedMate) {
			selectedMateId = null;
			selectedTheirName = '';
		}
	});

	$effect(() => {
		if (selectedMyName && !myTeamPlayers.some((p) => p.player_name === selectedMyName)) {
			selectedMyName = '';
		}
	});

	$effect(() => {
		if (
			selectedTheirName &&
			!(selectedMate?.players || []).some((p) => p.player_name === selectedTheirName)
		) {
			selectedTheirName = '';
		}
	});

	/**
	 * @param {string} userId
	 * @returns {string}
	 */
	function getUsername(userId) {
		return standings.find((s) => s.user_id === userId)?.user_name || 'Unknown';
	}

	function resetComposer() {
		composerOpen = false;
		selectedMateId = null;
		selectedMyName = '';
		selectedTheirName = '';
		note = '';
	}
</script>

<!-- markup -->
<div class="flex flex-col gap-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 class="text-xl font-bold lg:text-2xl">Trade Offers</h2>

		<button
			type="button"
			disabled={busy || (!composerOpen && (tradesRemaining === 0 || otherManagers.length === 0))}
			class={composerOpen
				? 'cursor-pointer rounded-md border border-white/15 bg-tile-bg px-4 py-2 text-xs font-bold text-white/80 transition-colors hover:border-white/40 hover:bg-base hover:text-white lg:text-sm'
				: 'btn-a px-4'}
			onclick={() => {
				SoundManager.play('button');
				if (composerOpen) {
					resetComposer();
				} else {
					composerOpen = true;
				}
			}}
		>
			{composerOpen ? 'Cancel' : 'New Offer'}
		</button>
	</div>

	{#if composerOpen}
		<section class="flex flex-col gap-5 rounded-lg bg-tile-bg p-4 lg:p-6">
			<div class="flex flex-col gap-3">
				<h3 class="text-sm font-bold text-white/80 lg:text-lg">1. Select Trade Partner</h3>
				<div class="flex flex-wrap gap-3">
					{#each otherManagers as mate (mate.user_id)}
						{const isSelected = $derived(selectedMateId === mate.user_id)}
						<button
							type="button"
							aria-pressed={isSelected}
							onclick={() => {
								if (isSelected) {
									selectedMateId = null;
									selectedTheirName = '';
								} else {
									selectedMateId = mate.user_id;
									selectedTheirName = '';
								}
								SoundManager.play('button');
							}}
							class="flex cursor-pointer items-center gap-3 rounded-md border-2 px-3 py-2 text-left transition-colors {isSelected
								? 'border-white bg-base'
								: 'border-transparent bg-card-bg hover:bg-base/60'}"
						>
							<img
								src={getAvatarUrl(
									mate.user_id,
									mate.user_id === myUserId ? sessionStore.avatarVersion : 0,
								)}
								alt={mate.user_name}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="size-10 shrink-0 rounded-md object-cover"
							/>
							<div class="min-w-0">
								<p class="truncate text-sm font-bold">{mate.user_name}</p>
								<p class="truncate text-xs text-white/60">{mate.team_name}</p>
							</div>
						</button>
					{/each}
				</div>
			</div>

			{#if selectedMate}
				<div class="flex flex-col gap-3 border-t border-white/10 pt-5">
					<h3 class="text-sm font-bold text-white/80 lg:text-lg">2. You Give (Your Roster)</h3>
					<div class="flex flex-wrap justify-center gap-3 lg:grid lg:grid-cols-5 lg:gap-4">
						{#each myTeamPlayers as player (player.player_name)}
							{const sel = $derived(selectedMyName === player.player_name)}
							<button
								type="button"
								aria-pressed={sel}
								onclick={() => {
									selectedMyName = sel ? '' : player.player_name;
									SoundManager.play('button');
								}}
								class="flex w-24 cursor-pointer flex-col items-center gap-2 rounded-md border-2 p-2 text-center transition-colors sm:w-28 lg:w-auto lg:p-3 {sel
									? 'border-white bg-base'
									: 'border-transparent bg-card-bg hover:bg-base/60'}"
							>
								<img
									src={getPlayerUrl(player.player_name)}
									alt={player.player_name}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="aspect-square w-full rounded object-cover"
								/>
								<div class="w-full">
									<p class="truncate text-xs font-bold lg:text-sm" title={player.player_name}>
										{player.player_name}
									</p>
									<p class="text-xs font-bold text-gain tabular-nums">
										{player.points ?? 0} pts
									</p>
								</div>
							</button>
						{/each}
					</div>
				</div>

				<div class="flex flex-col gap-3 border-t border-white/10 pt-5">
					<h3 class="text-sm font-bold text-white/80 lg:text-lg">
						3. You Get ({selectedMate.user_name}'s Roster)
					</h3>
					<div class="flex flex-wrap justify-center gap-3 lg:grid lg:grid-cols-5 lg:gap-4">
						{#each selectedMate.players || [] as player (player.player_name)}
							{const sel = $derived(selectedTheirName === player.player_name)}
							<button
								type="button"
								aria-pressed={sel}
								onclick={() => {
									selectedTheirName = sel ? '' : player.player_name;
									SoundManager.play('button');
								}}
								class="flex w-24 cursor-pointer flex-col items-center gap-2 rounded-md border-2 p-2 text-center transition-colors sm:w-28 lg:w-auto lg:p-3 {sel
									? 'border-white bg-base'
									: 'border-transparent bg-card-bg hover:bg-base/60'}"
							>
								<img
									src={getPlayerUrl(player.player_name)}
									alt={player.player_name}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="aspect-square w-full rounded object-cover"
								/>
								<div class="w-full">
									<p class="truncate text-xs font-bold lg:text-sm" title={player.player_name}>
										{player.player_name}
									</p>
									<p class="text-xs font-bold text-gain tabular-nums">
										{player.points ?? 0} pts
									</p>
								</div>
							</button>
						{/each}
					</div>
				</div>

				<div class="flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center">
					<input
						type="text"
						maxlength={120}
						placeholder="Optional trade note..."
						bind:value={note}
						disabled={busy}
						class="min-w-0 flex-1 rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
					/>
					<button
						type="button"
						class="btn-f shrink-0 px-5"
						disabled={busy || !selectedMyName || !selectedTheirName}
						onclick={() => {
							if (selectedMate && selectedMyName && selectedTheirName) {
								onCreateOffer(
									selectedMate,
									selectedMyName,
									selectedTheirName,
									note.trim() || null,
									resetComposer,
								);
							}
						}}
					>
						Send Offer
					</button>
				</div>
			{/if}

			<p
				aria-live="polite"
				class="flex h-10 items-center justify-center text-center text-xs font-bold lg:text-sm {feedback?.scope ===
				'composer'
					? feedback.tone === 'err'
						? 'text-forfeit'
						: 'text-gain'
					: ''}"
			>
				<span class="line-clamp-2" title={feedback?.scope === 'composer' ? feedback.text : ''}>
					{feedback?.scope === 'composer' ? feedback.text : ''}
				</span>
			</p>
		</section>
	{/if}

	<div class="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
		<!-- Incoming -->
		<section class="flex flex-col gap-4 rounded-lg bg-tile-bg p-4 lg:p-6">
			<h3 class="text-lg font-bold lg:text-xl">Incoming ({incomingRequests.length})</h3>

			{#if incomingRequests.length === 0}
				<p class="py-8 text-center text-sm text-white/50">No incoming requests.</p>
			{:else}
				<div class="flex flex-col gap-3">
					{#each incomingRequests as r (r.request_id)}
						<div class="flex flex-col gap-3 rounded-md bg-card-bg p-4">
							<div class="flex items-center justify-between gap-3">
								<div class="flex min-w-0 items-center gap-2.5">
									<img
										src={getAvatarUrl(
											r.initiator_id,
											r.initiator_id === myUserId ? sessionStore.avatarVersion : 0,
										)}
										alt={getUsername(r.initiator_id)}
										onerror={fallbackImg('/images/uni_placeholder.png')}
										class="size-8 shrink-0 rounded object-cover"
									/>
									<span class="truncate text-sm font-bold">
										From {getUsername(r.initiator_id)}
									</span>
								</div>
								<span class="shrink-0 text-xs text-white/45 tabular-nums">
									{formatUtcTimestamp(r.created_at, 'trade')}
								</span>
							</div>

							<div class="grid grid-cols-2 gap-3">
								<div
									class="flex flex-col items-center gap-1.5 rounded bg-tile-bg p-2.5 text-center"
								>
									<span class="text-2xs font-bold text-gain">You Get</span>
									<img
										src={getPlayerUrl(r.initiator_player)}
										alt={r.initiator_player}
										onerror={fallbackImg('/images/uni_placeholder.png')}
										class="size-14 rounded-md object-cover lg:size-16"
									/>
									<span class="w-full truncate text-xs font-bold lg:text-sm">
										{r.initiator_player}
									</span>
								</div>

								<div
									class="flex flex-col items-center gap-1.5 rounded bg-tile-bg p-2.5 text-center"
								>
									<span class="text-2xs font-bold text-forfeit">You Give</span>
									<img
										src={getPlayerUrl(r.receiver_player)}
										alt={r.receiver_player}
										onerror={fallbackImg('/images/uni_placeholder.png')}
										class="size-14 rounded-md object-cover lg:size-16"
									/>
									<span class="w-full truncate text-xs font-bold lg:text-sm">
										{r.receiver_player}
									</span>
								</div>
							</div>

							{#if r.note}
								<p class="rounded bg-tile-bg px-3 py-2 text-xs text-white/75">
									"{r.note}"
								</p>
							{/if}

							<div class="flex gap-2">
								<button
									type="button"
									disabled={busy || tradesRemaining === 0}
									class="btn-f flex-1"
									onclick={() => onAccept(r)}
								>
									Accept
								</button>
								<button
									type="button"
									disabled={busy}
									class="btn-e flex-1"
									onclick={() => onReject(r)}
								>
									Reject
								</button>
							</div>
						</div>
					{/each}
				</div>
			{/if}

			<p
				aria-live="polite"
				class="mt-auto flex h-10 items-center justify-center text-center text-xs font-bold lg:text-sm {feedback?.scope ===
				'incoming'
					? feedback.tone === 'err'
						? 'text-forfeit'
						: 'text-gain'
					: ''}"
			>
				<span class="line-clamp-2" title={feedback?.scope === 'incoming' ? feedback.text : ''}>
					{feedback?.scope === 'incoming' ? feedback.text : ''}
				</span>
			</p>
		</section>

		<!-- Outgoing -->
		<section class="flex flex-col gap-4 rounded-lg bg-tile-bg p-4 lg:p-6">
			<h3 class="text-lg font-bold lg:text-xl">Outgoing ({outgoingRequests.length})</h3>

			{#if outgoingRequests.length === 0}
				<p class="py-8 text-center text-sm text-white/50">No outgoing requests.</p>
			{:else}
				<div class="flex flex-col gap-3">
					{#each outgoingRequests as r (r.request_id)}
						<div class="flex flex-col gap-3 rounded-md bg-card-bg p-4">
							<div class="flex items-center justify-between gap-3">
								<div class="flex min-w-0 items-center gap-2.5">
									<img
										src={getAvatarUrl(
											r.receiver_id,
											r.receiver_id === myUserId ? sessionStore.avatarVersion : 0,
										)}
										alt={getUsername(r.receiver_id)}
										onerror={fallbackImg('/images/uni_placeholder.png')}
										class="size-8 shrink-0 rounded object-cover"
									/>
									<span class="truncate text-sm font-bold">
										To {getUsername(r.receiver_id)}
									</span>
								</div>
								<span class="shrink-0 text-xs text-white/45 tabular-nums">
									{formatUtcTimestamp(r.created_at, 'trade')}
								</span>
							</div>

							<div class="grid grid-cols-2 gap-3">
								<div
									class="flex flex-col items-center gap-1.5 rounded bg-tile-bg p-2.5 text-center"
								>
									<span class="text-2xs font-bold text-forfeit">You Give</span>
									<img
										src={getPlayerUrl(r.initiator_player)}
										alt={r.initiator_player}
										onerror={fallbackImg('/images/uni_placeholder.png')}
										class="size-14 rounded-md object-cover lg:size-16"
									/>
									<span class="w-full truncate text-xs font-bold lg:text-sm">
										{r.initiator_player}
									</span>
								</div>

								<div
									class="flex flex-col items-center gap-1.5 rounded bg-tile-bg p-2.5 text-center"
								>
									<span class="text-2xs font-bold text-gain">You Get</span>
									<img
										src={getPlayerUrl(r.receiver_player)}
										alt={r.receiver_player}
										onerror={fallbackImg('/images/uni_placeholder.png')}
										class="size-14 rounded-md object-cover lg:size-16"
									/>
									<span class="w-full truncate text-xs font-bold lg:text-sm">
										{r.receiver_player}
									</span>
								</div>
							</div>

							{#if r.note}
								<p class="rounded bg-tile-bg px-3 py-2 text-xs text-white/75">
									"{r.note}"
								</p>
							{/if}

							<button
								type="button"
								disabled={busy}
								class="btn-e w-full"
								onclick={() => onCancel(r)}
							>
								Cancel Offer
							</button>
						</div>
					{/each}
				</div>
			{/if}

			<p
				aria-live="polite"
				class="mt-auto flex h-10 items-center justify-center text-center text-xs font-bold lg:text-sm {feedback?.scope ===
				'outgoing'
					? feedback.tone === 'err'
						? 'text-forfeit'
						: 'text-gain'
					: ''}"
			>
				<span class="line-clamp-2" title={feedback?.scope === 'outgoing' ? feedback.text : ''}>
					{feedback?.scope === 'outgoing' ? feedback.text : ''}
				</span>
			</p>
		</section>
	</div>
</div>
<!-- end of markup -->
