<script>
	import { untrack } from 'svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, getAvatarUrl, getFlagUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/**
	 * @typedef {{
	 *   title: string,
	 *   message: string,
	 *   confirmText: string,
	 *   cancelText: string,
	 *   cancelMessage?: string,
	 *   action: () => Promise<void>
	 * }} ConfirmConfig
	 */

	/** @typedef {{ text: string, tone: 'ok' | 'err' }} InlineFeedback */

	/**
	 * @type {{
	 *   league: import('$lib/types.js').LeagueInfo,
	 *   team: import('$lib/types.js').TeamInfo | null,
	 *   playersPool: import('$lib/types.js').PlayerRow[],
	 *   takenPlayers: string[],
	 *   draftBoard: import('$lib/types.js').DraftBoardEntry[],
	 *   onRefresh: () => Promise<void>,
	 *   onConfirm: (config: ConfirmConfig) => void
	 * }}
	 */
	let { league, team, playersPool, takenPlayers, draftBoard, onRefresh, onConfirm } = $props();

	let teamNameInput = $state('');
	let renameInput = $state('');
	let renameOpen = $state(false);
	let pickSearch = $state('');
	let selectedPickName = $state('');
	let busy = $state(false);

	/** @type {InlineFeedback | null} */
	let draftFeedback = $state(null);
	/** @type {InlineFeedback | null} */
	let teamFeedback = $state(null);
	/** @type {InlineFeedback | null} */
	let pickFeedback = $state(null);
	/** @type {{ player: string } | null} */
	let pickToast = $state(null);

	/** @type {string | null} */
	let lastPickTurnKey = null;

	let myUserId = $derived(sessionStore.userId);
	let myUsername = $derived(sessionStore.user);
	let isOwner = $derived(league.league_owner === myUserId);
	let hasTeam = $derived(Boolean(team?.team_name));
	let myPlayers = $derived(
		[...(team?.players || [])].sort(
			(a, b) => (Date.parse(a.joined_at) || 0) - (Date.parse(b.joined_at) || 0),
		),
	);
	let leaguemates = $derived(league.leaguemates || []);

	let isMyPick = $derived(
		Boolean(
			league.next_pick_user_id
				? myUserId && league.next_pick_user_id === myUserId
				: myUsername && myUsername === league.next_pick,
		),
	);

	let totalPicks = $derived(leaguemates.length * 5);
	let pickNumber = $derived(Math.min(takenPlayers.length + 1, Math.max(totalPicks, 1)));
	let currentRound = $derived(
		leaguemates.length ? Math.min(5, Math.floor(takenPlayers.length / leaguemates.length) + 1) : 1,
	);

	let pickTurnKey = $derived(
		isMyPick && hasTeam
			? `${league.league_id || ''}:${takenPlayers.length}:${league.next_pick_user_id || league.next_pick || ''}`
			: null,
	);

	/** @type {string | undefined} */
	let prevLid = undefined;
	$effect(() => {
		const lid = league.league_id;
		if (prevLid !== undefined && prevLid !== lid) {
			untrack(() => {
				teamNameInput = '';
				renameInput = '';
				renameOpen = false;
				pickSearch = '';
				selectedPickName = '';
				lastPickTurnKey = null;
				draftFeedback = null;
				teamFeedback = null;
				pickFeedback = null;
				pickToast = null;
			});
		}
		prevLid = lid;
	});

	$effect(() => {
		if (selectedPickName && takenPlayers.includes(selectedPickName)) {
			selectedPickName = '';
		}
	});

	$effect(() => {
		if (pickTurnKey && lastPickTurnKey !== pickTurnKey) {
			lastPickTurnKey = pickTurnKey;
			SoundManager.play('prompt');
		} else if (!isMyPick) {
			lastPickTurnKey = null;
		}
	});

	$effect(() => {
		if (draftFeedback?.tone !== 'ok') return;
		const t = setTimeout(() => {
			draftFeedback = null;
		}, 3000);
		return () => clearTimeout(t);
	});

	$effect(() => {
		if (teamFeedback?.tone !== 'ok') return;
		const t = setTimeout(() => {
			teamFeedback = null;
		}, 3000);
		return () => clearTimeout(t);
	});

	$effect(() => {
		if (pickFeedback?.tone !== 'ok') return;
		const t = setTimeout(() => {
			pickFeedback = null;
		}, 3000);
		return () => clearTimeout(t);
	});

	$effect(() => {
		if (!pickToast) return;
		const t = setTimeout(() => {
			pickToast = null;
		}, 3000);
		return () => clearTimeout(t);
	});

	let nextPickUserId = $derived.by(() => {
		if (league.next_pick_user_id) return String(league.next_pick_user_id);
		const found = leaguemates.find((m) => m.manager_name === league.next_pick);
		return found ? String(found.user_id) : null;
	});

	let draftBoardOrdered = $derived.by(() => {
		const orderIds = league.draft_order_user_ids || [];
		if (orderIds.length) {
			/** @type {Record<string, import('$lib/types.js').DraftBoardEntry>} */
			const byId = Object.fromEntries(draftBoard.map((entry) => [entry.user_id, entry]));
			const ordered = orderIds
				.map((uid) => {
					const found = byId[uid];
					if (found) return found;
					const mate = leaguemates.find((m) => m.user_id === uid);
					return mate
						? { user_id: mate.user_id, manager_name: mate.manager_name, team_name: null, picks: [] }
						: null;
				})
				.filter(
					/** @param {import('$lib/types.js').DraftBoardEntry | null} e @returns {e is import('$lib/types.js').DraftBoardEntry} */
					(e) => Boolean(e),
				);
			if (ordered.length) return ordered;
		}

		const orderNames = league.draft_order || [];
		if (!orderNames.length) return draftBoard;
		/** @type {Record<string, boolean>} */
		const usedUserIds = {};
		const ordered = orderNames
			.map((name) => {
				if (!name) return null;
				const found = draftBoard.find(
					(entry) => entry.manager_name === name && !usedUserIds[entry.user_id],
				);
				if (found) {
					usedUserIds[found.user_id] = true;
					return found;
				}
				const mate = leaguemates.find((m) => m.manager_name === name && !usedUserIds[m.user_id]);
				if (mate) {
					usedUserIds[mate.user_id] = true;
					return {
						user_id: mate.user_id,
						manager_name: mate.manager_name,
						team_name: null,
						picks: [],
					};
				}
				return null;
			})
			.filter(
				/** @param {import('$lib/types.js').DraftBoardEntry | null} e @returns {e is import('$lib/types.js').DraftBoardEntry} */
				(e) => Boolean(e),
			);
		return ordered.length ? ordered : draftBoard;
	});

	let sortedPickPlayers = $derived.by(() => {
		const takenLookup = Object.fromEntries(takenPlayers.map((name) => [name, true]));
		const q = pickSearch.trim().toLowerCase();
		return (playersPool || [])
			.filter((p) => !takenLookup[p.name] && (!q || p.name.toLowerCase().includes(q)))
			.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
	});

	let selectedPickPlayer = $derived(
		(playersPool || []).find((p) => p.name === selectedPickName) || null,
	);

	function requestResetDraft() {
		SoundManager.play('prompt');
		draftFeedback = null;
		onConfirm({
			title: 'Reset Draft',
			message:
				'Resetting the unfinished draft clears all drafted picks in this league and unlocks the lobby. Continue?',
			confirmText: 'Reset Draft',
			cancelText: 'Cancel',
			action: async () => {
				busy = true;
				try {
					await apiRequest('/api/league/reset-draft', { method: 'POST' });
					selectedPickName = '';
					await onRefresh();
					SoundManager.play('success');
				} catch (err) {
					SoundManager.play('error');
					const msg = err instanceof Error ? err.message : String(err);
					draftFeedback = { text: `Failed to reset draft: ${msg}`, tone: 'err' };
				} finally {
					busy = false;
				}
			},
		});
	}

	/** @param {SubmitEvent} [e] */
	async function createTeam(e) {
		e?.preventDefault();
		const team_name = teamNameInput.trim();
		if (!team_name) {
			teamFeedback = { text: 'Please enter a team name.', tone: 'err' };
			return;
		}
		busy = true;
		teamFeedback = null;
		try {
			await apiRequest('/api/team/create', { method: 'POST', body: { team_name } });
			teamNameInput = '';
			await onRefresh();
			SoundManager.play('success');
			teamFeedback = { text: 'Team created.', tone: 'ok' };
		} catch (err) {
			SoundManager.play('error');
			const msg = err instanceof Error ? err.message : String(err);
			teamFeedback = { text: `Failed to create team: ${msg}`, tone: 'err' };
		} finally {
			busy = false;
		}
	}

	/** @param {SubmitEvent} [e] */
	async function renameTeam(e) {
		e?.preventDefault();
		const team_name = renameInput.trim();
		if (!team_name) {
			teamFeedback = { text: 'Please enter a new team name.', tone: 'err' };
			return;
		}
		busy = true;
		teamFeedback = null;
		try {
			await apiRequest('/api/team/rename', { method: 'POST', body: { team_name } });
			renameOpen = false;
			renameInput = '';
			await onRefresh();
			SoundManager.play('success');
			teamFeedback = { text: 'Team renamed.', tone: 'ok' };
		} catch (err) {
			SoundManager.play('error');
			const msg = err instanceof Error ? err.message : String(err);
			teamFeedback = { text: `Failed to rename team: ${msg}`, tone: 'err' };
		} finally {
			busy = false;
		}
	}

	/** @param {string} chosen */
	async function pickPlayer(chosen) {
		if (busy || !chosen) return;
		busy = true;
		pickFeedback = null;
		try {
			await apiRequest('/api/team/pick', {
				method: 'POST',
				body: { player_name: chosen },
			});
			pickSearch = '';
			selectedPickName = '';
			await onRefresh();
			SoundManager.play('success');
			draftFeedback = { text: `Drafted ${chosen}!`, tone: 'ok' };
			pickToast = { player: chosen };
		} catch (err) {
			SoundManager.play('error');
			const msg = err instanceof Error ? err.message : String(err);
			pickFeedback = { text: `Failed to pick player: ${msg}`, tone: 'err' };
		} finally {
			busy = false;
		}
	}

	function requestPickPlayer() {
		if (busy) return;
		if (!selectedPickName) {
			pickFeedback = { text: 'Please select a player.', tone: 'err' };
			return;
		}
		const chosen = selectedPickName;
		pickFeedback = null;
		SoundManager.play('prompt');
		onConfirm({
			title: 'Confirm Draft Pick',
			message: `Draft ${chosen} onto ${team?.team_name || 'your team'}?`,
			confirmText: 'Draft Player',
			cancelText: 'Cancel',
			action: async () => {
				await pickPlayer(chosen);
			},
		});
	}
</script>

<!-- markup -->
<section class="flex flex-col gap-6 lg:gap-8">
	<!-- On the Clock + Draft Pick Workspace -->
	<div class="flex flex-col gap-4 border-b border-white/10 pb-6 lg:gap-6 lg:pb-8">
		<div class="flex flex-col gap-3">
			<div class="flex flex-wrap items-center justify-between gap-4">
				<div class="flex min-w-0 items-center gap-3 lg:gap-4">
					{#if nextPickUserId}
						<img
							src={getAvatarUrl(
								nextPickUserId,
								nextPickUserId === myUserId ? sessionStore.avatarVersion : 0,
							)}
							alt={league.next_pick || ''}
							onerror={fallbackImg('/images/uni_placeholder.png')}
							class="size-12 shrink-0 rounded-md border-2 object-cover lg:size-14 {isMyPick
								? 'border-white'
								: 'border-white/20'}"
						/>
					{/if}

					<div class="min-w-0">
						<h2 class="truncate text-xl font-bold lg:text-2xl">
							{isMyPick ? 'Your Pick' : `${league.next_pick || '-'} is picking`}
						</h2>
						<p class="text-xs text-white/60 lg:text-sm">
							Round {currentRound} of 5 - Pick {pickNumber} of {totalPicks}
						</p>
					</div>
				</div>

				{#if isOwner}
					<button type="button" disabled={busy} onclick={requestResetDraft} class="btn-e px-3.5">
						Reset Draft
					</button>
				{/if}
			</div>

			<p
				aria-live="polite"
				class="flex h-10 items-center text-xs font-bold lg:text-sm {draftFeedback?.tone === 'err'
					? 'text-forfeit'
					: 'text-gain'}"
			>
				<span class="line-clamp-2" title={draftFeedback?.text || ''}>
					{draftFeedback?.text || ''}
				</span>
			</p>
		</div>

		{#if isMyPick}
			{#if !hasTeam}
				<div class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
					<h2 class="text-xl font-bold lg:text-2xl">Create Team</h2>
					<form onsubmit={createTeam} class="flex gap-2">
						<input
							type="text"
							placeholder="Team name"
							maxlength={24}
							bind:value={teamNameInput}
							disabled={busy}
							class="min-w-0 flex-1 rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
						/>
						<button
							type="submit"
							disabled={busy || !teamNameInput.trim()}
							class="btn-a shrink-0 px-4"
						>
							Create Team
						</button>
					</form>

					<p
						aria-live="polite"
						class="flex h-10 items-center justify-center text-center text-xs font-bold lg:text-sm {teamFeedback?.tone ===
						'err'
							? 'text-forfeit'
							: 'text-gain'}"
					>
						<span class="line-clamp-2" title={teamFeedback?.text || ''}>
							{teamFeedback?.text || ''}
						</span>
					</p>
				</div>
			{:else}
				<div class="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
					<div class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:col-span-2">
						<input
							type="text"
							placeholder="Search players..."
							bind:value={pickSearch}
							onkeydown={(e) => {
								if (e.key === 'Enter') {
									e.preventDefault();
									if (sortedPickPlayers.length > 0) {
										selectedPickName = sortedPickPlayers[0].name;
										pickFeedback = null;
										SoundManager.play('button');
									}
								}
							}}
							class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none"
						/>

						{#if sortedPickPlayers.length === 0}
							<p class="flex h-80 items-center justify-center text-sm text-white/50 lg:h-96">
								No players found.
							</p>
						{:else}
							<div
								class="grid h-80 grid-cols-1 content-start gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:h-96 lg:grid-cols-3"
							>
								{#each sortedPickPlayers as p (p.name)}
									{const selected = $derived(selectedPickName === p.name)}
									<button
										type="button"
										aria-pressed={selected}
										onclick={() => {
											selectedPickName = p.name;
											pickFeedback = null;
											SoundManager.play('button');
										}}
										class="flex cursor-pointer items-center gap-2.5 rounded-md border-2 p-2 text-left transition-colors {selected
											? 'border-white bg-base'
											: 'border-transparent bg-card-bg hover:bg-base/60'}"
									>
										<img
											src={getPlayerUrl(p.name)}
											alt={p.name}
											onerror={fallbackImg('/images/uni_placeholder.png')}
											class="size-10 shrink-0 rounded object-cover"
										/>
										<div class="min-w-0 flex-1">
											<p class="truncate text-sm font-bold" title={p.name}>{p.name}</p>
											<p class="truncate text-2xs text-white/60">{p.region}</p>
										</div>
									</button>
								{/each}
							</div>
						{/if}
					</div>

					<div class="flex flex-col justify-between gap-4 rounded-lg bg-tile-bg p-4 lg:p-5">
						<div class="flex flex-1 flex-col items-center justify-center gap-3 text-center">
							<img
								src={selectedPickName
									? getPlayerUrl(selectedPickName)
									: '/images/uni_placeholder.png'}
								alt={selectedPickName || 'Selected player'}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="size-28 shrink-0 rounded-md border-2 object-cover lg:size-36 {selectedPickName
									? 'border-white'
									: 'border-white/15 opacity-50'}"
							/>

							<div class="flex h-16 w-full flex-col items-center justify-center gap-1">
								{#if selectedPickPlayer}
									<p
										class="max-w-full truncate text-xl font-bold lg:text-2xl"
										title={selectedPickPlayer.name}
									>
										{selectedPickPlayer.name}
									</p>
									<div class="flex items-center gap-2 text-xs text-white/70 lg:text-sm">
										<span>{selectedPickPlayer.region}</span>
										<img
											src={getFlagUrl(selectedPickPlayer.region)}
											alt={selectedPickPlayer.region}
											onerror={fallbackImg('/icons/flags/placeholder.png')}
											class="h-3.5 w-5 object-contain"
										/>
									</div>
								{:else}
									<p class="text-sm text-white/50">Select a player</p>
								{/if}
							</div>
						</div>

						<div class="flex flex-col gap-2">
							<p
								aria-live="polite"
								class="flex h-10 items-center justify-center text-center text-xs font-bold {pickFeedback?.tone ===
								'err'
									? 'text-forfeit'
									: 'text-gain'}"
							>
								<span class="line-clamp-2" title={pickFeedback?.text || ''}>
									{pickFeedback?.text || ''}
								</span>
							</p>
							<button
								type="button"
								disabled={busy || !selectedPickName}
								onclick={requestPickPlayer}
								class="btn-a w-full"
							>
								Draft {selectedPickName || 'Player'}
							</button>
						</div>
					</div>
				</div>
			{/if}
		{/if}
	</div>

	<!-- Your Roster -->
	{#if hasTeam || !isMyPick}
		<div class="flex flex-col gap-3 border-b border-white/10 pb-6 lg:pb-8">
			{#if hasTeam}
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h2 class="text-xl font-bold wrap-break-word lg:text-2xl">{team?.team_name}</h2>
					<button
						type="button"
						disabled={busy}
						onclick={() => {
							renameInput = team?.team_name || '';
							renameOpen = !renameOpen;
							teamFeedback = null;
							SoundManager.play('button');
						}}
						class="cursor-pointer rounded-md border border-white/15 bg-tile-bg px-3 py-1.5 text-xs font-bold text-white/80 transition-colors hover:border-white/40 hover:bg-base hover:text-white lg:text-sm"
					>
						{renameOpen ? 'Cancel' : 'Rename'}
					</button>
				</div>

				{#if renameOpen}
					<form onsubmit={renameTeam} class="flex gap-2">
						<input
							type="text"
							placeholder="New team name"
							maxlength={24}
							bind:value={renameInput}
							disabled={busy}
							class="min-w-0 flex-1 rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
						/>
						<button
							type="submit"
							disabled={busy || !renameInput.trim()}
							class="btn-a shrink-0 px-4"
						>
							Save
						</button>
					</form>
				{/if}

				<p
					aria-live="polite"
					class="flex h-10 items-center text-xs font-bold lg:text-sm {teamFeedback?.tone === 'err'
						? 'text-forfeit'
						: 'text-gain'}"
				>
					<span class="line-clamp-2" title={teamFeedback?.text || ''}>
						{teamFeedback?.text || ''}
					</span>
				</p>

				<div class="flex flex-wrap justify-center gap-3 lg:grid lg:grid-cols-5 lg:gap-4">
					{#each Array(5) as _, i (i)}
						{const p = $derived(myPlayers[i])}
						{#if p}
							<div
								class="flex w-24 flex-col items-center gap-2 rounded-lg bg-tile-bg p-2 sm:w-28 lg:w-auto lg:p-3"
							>
								<img
									src={getPlayerUrl(p.id)}
									alt={p.id}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="aspect-square w-full rounded-md object-cover"
								/>
								<p class="w-full truncate text-center text-xs font-bold lg:text-sm" title={p.id}>
									{p.id}
								</p>
							</div>
						{:else}
							<div
								class="flex w-24 flex-col items-center gap-2 rounded-lg border border-dashed border-white/15 bg-card-bg/60 p-2 sm:w-28 lg:w-auto lg:p-3"
							>
								<div
									class="flex aspect-square w-full items-center justify-center text-sm font-bold text-white/30"
								>
									#{i + 1}
								</div>
								<p class="text-xs text-white/30 lg:text-sm">Open</p>
							</div>
						{/if}
					{/each}
				</div>
			{:else}
				<div class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
					<h2 class="text-xl font-bold lg:text-2xl">Your Team</h2>
					<form onsubmit={createTeam} class="flex gap-2">
						<input
							id="draft-early-team-name"
							type="text"
							placeholder="Team name"
							maxlength={24}
							bind:value={teamNameInput}
							disabled={busy}
							class="min-w-0 flex-1 rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
						/>
						<button
							type="submit"
							disabled={busy || !teamNameInput.trim()}
							class="btn-a shrink-0 px-4"
						>
							Create Team
						</button>
					</form>

					<p
						aria-live="polite"
						class="flex h-10 items-center justify-center text-center text-xs font-bold lg:text-sm {teamFeedback?.tone ===
						'err'
							? 'text-forfeit'
							: 'text-gain'}"
					>
						<span class="line-clamp-2" title={teamFeedback?.text || ''}>
							{teamFeedback?.text || ''}
						</span>
					</p>
				</div>
			{/if}
		</div>
	{/if}

	<!-- Draft Board -->
	<div class="flex flex-col gap-3">
		<h2 class="text-xl font-bold lg:text-2xl">Draft Board</h2>

		<div class="flex flex-col gap-2 rounded-lg bg-tile-bg p-3 lg:p-4">
			{#each draftBoardOrdered as entry, i (entry.user_id)}
				{const isTurn = $derived(entry.user_id === nextPickUserId)}
				<div
					class="flex flex-col gap-3 rounded-md border p-3 lg:flex-row lg:items-center lg:gap-4 lg:px-4 {isTurn
						? 'border-white/40 bg-base'
						: 'border-transparent bg-card-bg'}"
				>
					<div class="flex min-w-0 items-center gap-3 lg:w-56 lg:shrink-0">
						<span
							class="w-6 shrink-0 text-center text-xs font-bold text-white/60 tabular-nums lg:text-sm"
						>
							#{i + 1}
						</span>
						<img
							src={getAvatarUrl(
								entry.user_id,
								entry.user_id === myUserId ? sessionStore.avatarVersion : 0,
							)}
							alt={entry.manager_name}
							onerror={fallbackImg('/images/uni_placeholder.png')}
							class="size-9 shrink-0 rounded-md object-cover"
						/>
						<div class="min-w-0">
							<p class="truncate text-sm font-bold" title={entry.manager_name}>
								{entry.manager_name}
							</p>
							{#if entry.team_name}
								<p class="truncate text-xs text-white/60" title={entry.team_name}>
									{entry.team_name}
								</p>
							{/if}
						</div>
					</div>

					<div class="grid flex-1 grid-cols-5 gap-2">
						{#each Array(5) as _, slotIdx (slotIdx)}
							{const pick = $derived(entry.picks?.[slotIdx])}
							{#if pick}
								<div class="flex min-w-0 flex-col items-center gap-1">
									<img
										src={getPlayerUrl(pick.player_name)}
										alt={pick.player_name}
										title={pick.player_name}
										onerror={fallbackImg('/images/uni_placeholder.png')}
										class="aspect-square w-full max-w-14 rounded object-cover"
									/>
									<span
										class="w-full truncate text-center text-2xs font-bold"
										title={pick.player_name}
									>
										{pick.player_name}
									</span>
								</div>
							{:else}
								<div class="flex min-w-0 flex-col items-center gap-1">
									<div
										class="aspect-square w-full max-w-14 rounded border border-dashed border-white/15 bg-tile-bg/60"
									></div>
									<span class="text-2xs text-white/30">-</span>
								</div>
							{/if}
						{/each}
					</div>
				</div>
			{/each}
		</div>
	</div>
</section>

{#if pickToast}
	<div
		role="status"
		aria-live="polite"
		class="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-center lg:hidden"
	>
		<div
			class="flex max-w-full items-center gap-2.5 rounded-lg border border-gain/50 bg-card-bg px-4 py-2.5 shadow-xl"
		>
			<img
				src={getPlayerUrl(pickToast.player)}
				alt={pickToast.player}
				onerror={fallbackImg('/images/uni_placeholder.png')}
				class="size-7 shrink-0 rounded object-cover"
			/>
			<p class="truncate text-sm font-bold text-gain">Drafted {pickToast.player}!</p>
		</div>
	</div>
{/if}
<!-- end of markup -->
