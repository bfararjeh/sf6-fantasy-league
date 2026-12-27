<script>
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { copyToClipboard, fallbackImg, getAvatarUrl } from '$lib/utils/misc.js';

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
	 *   onRefresh: () => Promise<void>,
	 *   onConfirm: (config: ConfirmConfig) => void
	 * }}
	 */
	let { league, team, onRefresh, onConfirm } = $props();

	let forfeitInput = $state('');
	let teamNameInput = $state('');
	let renameInput = $state('');
	let renameOpen = $state(false);
	let busy = $state(false);
	/** @type {'id' | 'link' | null} */
	let copiedKind = $state(null);
	/** @type {ReturnType<typeof setTimeout> | null} */
	let copyTimer = null;

	/** @type {InlineFeedback | null} */
	let orderFeedback = $state(null);
	/** @type {InlineFeedback | null} */
	let teamFeedback = $state(null);
	/** @type {InlineFeedback | null} */
	let settingsFeedback = $state(null);
	/** @type {InlineFeedback | null} */
	let forfeitFeedback = $state(null);

	/** @type {import('$lib/types.js').LeagueMember[]} */
	let orderedMembers = $state([]);

	let isOwner = $derived(league.league_owner === sessionStore.userId);
	let hasTeam = $derived(Boolean(team?.team_name));
	let leaguemates = $derived(league.leaguemates || []);
	let hasSavedOrder = $derived.by(() => {
		const mateIds = Object.fromEntries(leaguemates.map((m) => [m.user_id, true]));
		if (league.draft_order_user_ids?.length) {
			const seen = /** @type {Record<string, boolean>} */ ({});
			return (
				league.draft_order_user_ids.length === leaguemates.length &&
				league.draft_order_user_ids.every((uid) => {
					if (!mateIds[uid] || seen[uid]) return false;
					seen[uid] = true;
					return true;
				})
			);
		}
		return Boolean(league.draft_order?.length && league.draft_order.length === leaguemates.length);
	});
	let orderDirty = $derived.by(() => {
		if (league.draft_order_user_ids?.length) {
			const savedIds = league.draft_order_user_ids;
			if (savedIds.length !== orderedMembers.length) return true;
			return orderedMembers.some((m, i) => m.user_id !== savedIds[i]);
		}
		const saved = league.draft_order || [];
		if (saved.length !== orderedMembers.length) return true;
		return orderedMembers.some((m, i) => m.manager_name !== saved[i]);
	});

	/**
	 * @param {import('$lib/types.js').LeagueInfo} l
	 * @returns {import('$lib/types.js').LeagueMember[]}
	 */
	function resolveInitialOrder(l) {
		const mates = l.leaguemates || [];
		const byId = Object.fromEntries(mates.map((m) => [m.user_id, m]));
		const byName = Object.fromEntries(mates.map((m) => [m.manager_name, m]));
		/** @type {import('$lib/types.js').LeagueMember[]} */
		const result = [];
		/** @type {Record<string, boolean>} */
		const seen = {};

		if (l.draft_order_user_ids?.length) {
			for (const uid of l.draft_order_user_ids) {
				const m = byId[uid];
				if (m && !seen[m.user_id]) {
					seen[m.user_id] = true;
					result.push(m);
				}
			}
		} else if (l.draft_order?.length) {
			for (const name of l.draft_order) {
				const m = byName[name];
				if (m && !seen[m.user_id]) {
					seen[m.user_id] = true;
					result.push(m);
				}
			}
		}

		for (const m of mates) {
			if (!seen[m.user_id]) {
				seen[m.user_id] = true;
				result.push(m);
			}
		}
		return result;
	}

	/** @type {string | undefined} */
	let prevLid = undefined;
	/** @type {string | undefined} */
	let prevOrderSig = undefined;
	$effect(() => {
		const lid = league.league_id;
		const matesSig = (league.leaguemates || [])
			.map((m) => `${m.user_id}:${m.manager_name}`)
			.sort()
			.join(',');
		const savedSig = (league.draft_order_user_ids || league.draft_order || []).join(',');
		const orderSig = `${lid}|${matesSig}|${savedSig}`;
		const nextOrder = resolveInitialOrder(league);
		untrack(() => {
			if (prevOrderSig !== orderSig) {
				orderedMembers = nextOrder;
				prevOrderSig = orderSig;
			}
			if (prevLid !== undefined && prevLid !== lid) {
				forfeitInput = '';
				teamNameInput = '';
				renameInput = '';
				renameOpen = false;
				copiedKind = null;
				orderFeedback = null;
				teamFeedback = null;
				settingsFeedback = null;
				forfeitFeedback = null;
				if (copyTimer) {
					clearTimeout(copyTimer);
					copyTimer = null;
				}
			}
			prevLid = lid;
		});
	});

	$effect(() => {
		return () => {
			if (copyTimer) {
				clearTimeout(copyTimer);
				copyTimer = null;
			}
		};
	});

	$effect(() => {
		if (orderFeedback?.tone !== 'ok') return;
		const t = setTimeout(() => {
			orderFeedback = null;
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
		if (settingsFeedback?.tone !== 'ok') return;
		const t = setTimeout(() => {
			settingsFeedback = null;
		}, 3000);
		return () => clearTimeout(t);
	});

	$effect(() => {
		if (forfeitFeedback?.tone !== 'ok') return;
		const t = setTimeout(() => {
			forfeitFeedback = null;
		}, 3000);
		return () => clearTimeout(t);
	});

	/**
	 * @param {number} index
	 * @param {-1 | 1} delta
	 */
	function moveMember(index, delta) {
		const target = index + delta;
		if (target < 0 || target >= orderedMembers.length) return;
		const next = [...orderedMembers];
		[next[index], next[target]] = [next[target], next[index]];
		orderedMembers = next;
		orderFeedback = null;
		SoundManager.play('button');
	}

	function randomizeOrder() {
		const next = [...orderedMembers];
		if (next.length === 2) {
			[next[0], next[1]] = [next[1], next[0]];
		} else {
			for (let i = next.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[next[i], next[j]] = [next[j], next[i]];
			}
		}
		orderedMembers = next;
		orderFeedback = null;
		SoundManager.play('button');
	}

	/** @param {'id' | 'link'} kind */
	async function copyInvite(kind) {
		const text =
			kind === 'link'
				? `${window.location.origin}/league/new?join=${encodeURIComponent(league.league_id)}`
				: league.league_id;
		settingsFeedback = null;
		try {
			await copyToClipboard(text);
			SoundManager.play('button');
			copiedKind = kind;
			if (copyTimer) clearTimeout(copyTimer);
			copyTimer = setTimeout(() => {
				copiedKind = null;
			}, 2000);
		} catch {
			SoundManager.play('error');
			settingsFeedback = { text: 'Could not copy to clipboard.', tone: 'err' };
		}
	}

	function requestLeaveLeague() {
		SoundManager.play('button');
		settingsFeedback = null;
		onConfirm({
			title: 'Leave League',
			message: 'Are you sure you would like to leave your league?',
			confirmText: 'Leave',
			cancelText: 'Cancel',
			action: async () => {
				busy = true;
				try {
					await apiRequest('/api/league/leave', { method: 'POST' });
					SoundManager.play('success');
					await goto('/league', { invalidateAll: true });
				} catch (err) {
					SoundManager.play('error');
					const msg = err instanceof Error ? err.message : String(err);
					settingsFeedback = { text: `Failed to leave league: ${msg}`, tone: 'err' };
				} finally {
					busy = false;
				}
			},
		});
	}

	/** @param {import('$lib/types.js').LeagueMember} member */
	function requestKickMember(member) {
		SoundManager.play('prompt');
		orderFeedback = null;
		onConfirm({
			title: 'Kick Member',
			message: `Remove ${member.manager_name} from ${league.league_name || 'this league'}?`,
			confirmText: 'Kick',
			cancelText: 'Cancel',
			action: async () => {
				busy = true;
				try {
					await apiRequest('/api/league/kick', {
						method: 'POST',
						body: { target_user_id: member.user_id },
					});
					await onRefresh();
					SoundManager.play('success');
					orderFeedback = { text: `${member.manager_name} removed.`, tone: 'ok' };
				} catch (err) {
					SoundManager.play('error');
					const msg = err instanceof Error ? err.message : String(err);
					orderFeedback = { text: `Failed to kick member: ${msg}`, tone: 'err' };
				} finally {
					busy = false;
				}
			},
		});
	}

	async function saveDraftOrder() {
		if (!orderedMembers.length) return;
		const ordered_usernames = orderedMembers.map((m) => m.manager_name);
		busy = true;
		orderFeedback = null;
		try {
			await apiRequest('/api/league/draft-order', {
				method: 'POST',
				body: { ordered_usernames },
			});
			await onRefresh();
			SoundManager.play('success');
			orderFeedback = { text: 'Draft order saved.', tone: 'ok' };
		} catch (err) {
			SoundManager.play('error');
			const msg = err instanceof Error ? err.message : String(err);
			orderFeedback = { text: `Failed to save draft order: ${msg}`, tone: 'err' };
		} finally {
			busy = false;
		}
	}

	function requestBeginDraft() {
		SoundManager.play('prompt');
		orderFeedback = null;
		const message = league.forfeit
			? 'Beginning the draft locks the league, preventing members from leaving or joining and locking the forfeit. Continue?'
			: 'No forfeit has been set yet. Beginning the draft locks the league, preventing members from leaving or joining and locking the forfeit. Continue?';
		onConfirm({
			title: 'Begin Draft',
			message,
			confirmText: 'Begin Draft',
			cancelText: 'Cancel',
			action: async () => {
				busy = true;
				try {
					await apiRequest('/api/league/begin-draft', { method: 'POST' });
					await onRefresh();
					SoundManager.play('success');
				} catch (err) {
					SoundManager.play('error');
					const msg = err instanceof Error ? err.message : String(err);
					orderFeedback = { text: `Failed to begin draft: ${msg}`, tone: 'err' };
				} finally {
					busy = false;
				}
			},
		});
	}

	/** @param {SubmitEvent} [e] */
	async function setForfeit(e) {
		e?.preventDefault();
		const forfeit = forfeitInput.trim();
		if (!forfeit) {
			forfeitFeedback = { text: 'Please enter a forfeit.', tone: 'err' };
			return;
		}
		busy = true;
		forfeitFeedback = null;
		try {
			await apiRequest('/api/league/forfeit', { method: 'POST', body: { forfeit } });
			forfeitInput = '';
			await onRefresh();
			SoundManager.play('success');
			forfeitFeedback = { text: 'Forfeit updated.', tone: 'ok' };
		} catch (err) {
			SoundManager.play('error');
			const msg = err instanceof Error ? err.message : String(err);
			forfeitFeedback = { text: `Failed to set forfeit: ${msg}`, tone: 'err' };
		} finally {
			busy = false;
		}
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
</script>

<!-- markup -->
<section class="flex flex-col gap-6 lg:gap-8">
	<!-- Draft Order & Members -->
	<div class="flex flex-col gap-3 border-b border-white/10 pb-6 lg:pb-8">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<h2 class="text-xl font-bold lg:text-2xl">Draft Order ({leaguemates.length}/5)</h2>

			{#if isOwner}
				<div class="flex flex-wrap items-center gap-2">
					<button
						type="button"
						disabled={busy || orderedMembers.length < 2}
						onclick={randomizeOrder}
						class="cursor-pointer rounded-md border border-white/15 bg-card-bg px-3 py-1.5 text-xs font-bold text-white/80 transition-colors hover:border-white/40 hover:bg-base hover:text-white disabled:cursor-default disabled:opacity-40 lg:text-sm"
					>
						Randomize
					</button>
					<button
						type="button"
						disabled={busy || (!orderDirty && hasSavedOrder)}
						onclick={saveDraftOrder}
						class="btn-a px-3.5"
					>
						Save Order
					</button>
					<button
						type="button"
						disabled={busy || leaguemates.length < 2 || !hasSavedOrder || orderDirty}
						onclick={requestBeginDraft}
						class="btn-f px-3.5"
					>
						Begin Draft
					</button>
				</div>
			{/if}
		</div>

		<div class="flex flex-col gap-1.5 rounded-lg bg-tile-bg p-3 lg:p-4">
			{#each orderedMembers as member, i (member.user_id)}
				{const isMe = $derived(member.user_id === sessionStore.userId)}
				{const memberIsOwner = $derived(member.user_id === league.league_owner)}
				<div
					class="flex items-center gap-3 rounded-md px-3 py-2.5 lg:gap-4 lg:px-4 {isMe
						? 'bg-base'
						: 'bg-card-bg'}"
				>
					<span
						class="w-8 shrink-0 text-center text-sm font-bold text-white/70 tabular-nums lg:text-lg"
					>
						#{i + 1}
					</span>
					<img
						src={getAvatarUrl(member.user_id, isMe ? sessionStore.avatarVersion : 0)}
						alt={member.manager_name}
						onerror={fallbackImg('/images/uni_placeholder.png')}
						class="size-9 shrink-0 rounded-md object-cover lg:size-10"
					/>
					<div class="min-w-0 flex-1">
						<p class="truncate text-sm font-bold lg:text-lg" title={member.manager_name}>
							{member.manager_name}
						</p>
						{#if memberIsOwner}
							<p class="text-xs text-white/50">Owner</p>
						{/if}
					</div>

					{#if isOwner}
						<div class="flex shrink-0 items-center gap-1.5">
							{#if !memberIsOwner}
								<button
									type="button"
									disabled={busy}
									onclick={() => requestKickMember(member)}
									class="mr-1 cursor-pointer rounded-md border border-badge-red/60 px-2.5 py-1 text-xs font-bold text-forfeit transition-colors hover:bg-badge-red hover:text-white disabled:cursor-default disabled:opacity-40"
								>
									Kick
								</button>
							{/if}
							<button
								type="button"
								aria-label="Move {member.manager_name} up"
								disabled={busy || i === 0}
								onclick={() => moveMember(i, -1)}
								class="cursor-pointer rounded-md border border-white/15 bg-tile-bg p-1.5 transition-colors hover:border-white/40 hover:bg-base disabled:cursor-default disabled:opacity-30"
							>
								<img src="/icons/chevron_right.svg" alt="" class="size-3.5 -rotate-90 opacity-80" />
							</button>
							<button
								type="button"
								aria-label="Move {member.manager_name} down"
								disabled={busy || i === orderedMembers.length - 1}
								onclick={() => moveMember(i, 1)}
								class="cursor-pointer rounded-md border border-white/15 bg-tile-bg p-1.5 transition-colors hover:border-white/40 hover:bg-base disabled:cursor-default disabled:opacity-30"
							>
								<img src="/icons/chevron_right.svg" alt="" class="size-3.5 rotate-90 opacity-80" />
							</button>
						</div>
					{/if}
				</div>
			{/each}
		</div>

		<p
			aria-live="polite"
			class="flex h-10 items-center text-xs font-bold lg:text-sm {orderFeedback?.tone === 'err'
				? 'text-forfeit'
				: 'text-gain'}"
		>
			<span class="line-clamp-2" title={orderFeedback?.text || ''}>
				{orderFeedback?.text || ''}
			</span>
		</p>
	</div>

	<!-- Your Team & Lobby Controls -->
	<div class="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
		<div class="flex flex-col justify-between gap-4 rounded-lg bg-tile-bg p-4 lg:p-6">
			<div class="flex flex-col gap-3">
				<h2 class="text-xl font-bold lg:text-2xl">Your Team</h2>

				{#if hasTeam}
					<div class="flex flex-wrap items-center justify-between gap-3 rounded-md bg-card-bg p-4">
						<p class="min-w-0 text-lg font-bold wrap-break-word lg:text-xl">{team?.team_name}</p>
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
				{:else}
					<form onsubmit={createTeam} class="flex gap-2">
						<input
							id="early-team-name"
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
				{/if}
			</div>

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

		<div class="flex flex-col justify-between gap-4 rounded-lg bg-tile-bg p-4 lg:p-6">
			<div class="flex flex-col gap-5">
				<div class="flex flex-col gap-2">
					<h2 class="text-xl font-bold lg:text-2xl">Invite Friends</h2>
					<div class="flex flex-wrap gap-2">
						<button type="button" onclick={() => copyInvite('link')} class="btn-a px-4">
							{copiedKind === 'link' ? 'Copied Link!' : 'Copy Invite Link'}
						</button>
						<button
							type="button"
							onclick={() => copyInvite('id')}
							class="cursor-pointer rounded-md border border-white/15 bg-card-bg px-3.5 py-2 text-xs font-bold text-white/80 transition-colors hover:border-white/40 hover:bg-base hover:text-white lg:text-sm"
						>
							{copiedKind === 'id' ? 'Copied ID!' : 'Copy League ID'}
						</button>
					</div>
				</div>

				<div class="border-t border-white/10 pt-4">
					<button type="button" disabled={busy} onclick={requestLeaveLeague} class="btn-e w-full">
						Leave League
					</button>
				</div>
			</div>

			<p
				aria-live="polite"
				class="flex h-10 items-center justify-center text-center text-xs font-bold lg:text-sm {settingsFeedback?.tone ===
				'err'
					? 'text-forfeit'
					: 'text-gain'}"
			>
				<span class="line-clamp-2" title={settingsFeedback?.text || ''}>
					{settingsFeedback?.text || ''}
				</span>
			</p>
		</div>
	</div>

	{#if isOwner}
		<form onsubmit={setForfeit} class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
			<label for="forfeit-input" class="text-xl font-bold lg:text-2xl">Set Forfeit</label>
			<div class="flex gap-2">
				<input
					id="forfeit-input"
					type="text"
					placeholder={league.forfeit || 'Loser must...'}
					maxlength={64}
					bind:value={forfeitInput}
					disabled={busy}
					class="min-w-0 flex-1 rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
				/>
				<button type="submit" disabled={busy || !forfeitInput.trim()} class="btn-a shrink-0 px-4">
					Save
				</button>
			</div>
			<p
				aria-live="polite"
				class="flex h-10 items-center justify-center text-center text-xs font-bold lg:text-sm {forfeitFeedback?.tone ===
				'err'
					? 'text-forfeit'
					: 'text-gain'}"
			>
				<span class="line-clamp-2" title={forfeitFeedback?.text || ''}>
					{forfeitFeedback?.text || ''}
				</span>
			</p>
		</form>
	{/if}
</section>
<!-- end of markup -->
