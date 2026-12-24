<script>
	import { untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import HoverImage from '$lib/components/HoverImage.svelte';
	import PlayerStatCard from '$lib/components/PlayerStatCard.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { RealtimeListener } from '$lib/controllers/realtimeListener.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import {
		escapeHtml,
		fallbackImg,
		FEED_COLOURS,
		formatLeagueMsg,
		formatUtcTimestamp,
		getAvatarUrl,
		getPlayerUrl,
	} from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	let league = $derived(data.league);
	let team = $derived(data.team);
	let history = $derived(data.history || []);
	let chat = $derived(data.chat || []);
	let playersPool = $derived(data.players || []);
	let takenPlayers = $derived(data.taken_players || []);
	let draftBoard = $derived(data.draft_board || []);
	let loadError = $derived(data.loadError || null);

	// inputs & UI state
	let joinLeagueId = $state('');
	let createLeagueName = $state('');
	let draftOrderInput = $state('');
	let forfeitInput = $state('');
	let teamNameInput = $state('');
	let renameInput = $state('');
	let renameOpen = $state(false);
	let chatInput = $state('');
	let pickSearch = $state('');
	let selectedPickName = $state('');

	let busy = $state(false);
	let ownerPanelOpen = $state(false);
	let pickerShowHistory = $state(false);
	let showDraftBoard = $state(false);
	let mobileInfoOpen = $state(false);
	let createJoinMode = $state(false);
	let postDraftShowFeed = $state(true);
	let formerExpanded = $state(false);
	/** @type {import('$lib/types.js').TeamPlayerSummary | null} */
	let selectedStatPlayer = $state(null);
	/** @type {Record<string, import('$lib/types.js').TimelineEntry[]>} */
	let statTimelineCache = $state({});
	let statLoading = $state(false);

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

	/** @type {string | null} */
	let lastPickTurnKey = null;
	let leagueRefreshSeq = 0;

	async function refreshLeague() {
		const seq = ++leagueRefreshSeq;
		const reqLid = sessionStore.activeLeagueId ?? null;
		/** @type {{ league: import('$lib/types.js').LeagueInfo | null, team: import('$lib/types.js').TeamInfo | null, history?: import('$lib/types.js').FeedEntry[], chat?: import('$lib/types.js').FeedEntry[], taken_players?: string[], draft_board?: import('$lib/types.js').DraftBoardEntry[], leagues?: import('$lib/types.js').LeagueSummary[] }} */
		const res = await apiRequest('/api/league');
		if (seq !== leagueRefreshSeq || (reqLid && sessionStore.activeLeagueId !== reqLid)) return;
		loadError = null;
		league = res.league;
		team = res.team;
		history = res.history || [];
		chat = res.chat || [];
		takenPlayers = res.taken_players || [];
		draftBoard = res.draft_board || [];
		if (res.leagues) {
			sessionStore.setLeagues(res.leagues, res.league?.league_id ?? null);
		}
		if (selectedPickName && takenPlayers.includes(selectedPickName)) {
			selectedPickName = '';
		}
	}

	let currentLeagueId = $derived(league?.league_id ?? null);
	let wantsNewLeague = $derived(page.url.searchParams.get('new') === '1');
	let showingLeagueCreation = $derived(!league || wantsNewLeague || createJoinMode);

	/** @type {string | null | undefined} */
	let prevLeagueId = undefined;
	$effect(() => {
		const lid = sessionStore.activeLeagueId;
		if (prevLeagueId !== undefined && prevLeagueId !== lid) {
			untrack(() => {
				createJoinMode = false;
				ownerPanelOpen = false;
				showDraftBoard = false;
				pickerShowHistory = false;
				mobileInfoOpen = false;
				renameOpen = false;
				renameInput = '';
				selectedStatPlayer = null;
				selectedPickName = '';
				pickSearch = '';
				draftOrderInput = '';
				forfeitInput = '';
				teamNameInput = '';
				chatInput = '';
				formerExpanded = false;
				postDraftShowFeed = true;
				lastPickTurnKey = null;
				confirmModal.open = false;
			});
		}
		prevLeagueId = lid;
	});

	$effect(() => {
		if (selectedPickName && takenPlayers.includes(selectedPickName)) {
			selectedPickName = '';
		}
	});

	$effect(() => {
		sessionStore.activeHelpKey = 'league';
		sessionStore.showRefreshButton = true;
		sessionStore.refreshHandler = refreshLeague;
	});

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

	let myUserId = $derived(sessionStore.userId);
	let myUsername = $derived(sessionStore.user);
	let isOwner = $derived(league?.league_owner === myUserId);
	let isLocked = $derived(Boolean(league?.locked));
	let isDraftComplete = $derived(Boolean(league?.draft_complete));
	let hasTeam = $derived(Boolean(team?.team_name));
	let leaguemates = $derived(league?.leaguemates || []);
	let leaguemateNames = $derived(leaguemates.map((m) => m.manager_name));

	let isMyPick = $derived(
		isLocked &&
			!isDraftComplete &&
			Boolean(
				league?.next_pick_user_id
					? myUserId && league.next_pick_user_id === myUserId
					: myUsername && myUsername === league?.next_pick,
			),
	);

	let pickTurnKey = $derived(
		isMyPick && hasTeam
			? `${league?.league_id || ''}:${takenPlayers.length}:${league?.next_pick_user_id || league?.next_pick || ''}`
			: null,
	);

	$effect(() => {
		if (pickTurnKey && lastPickTurnKey !== pickTurnKey) {
			lastPickTurnKey = pickTurnKey;
			SoundManager.play('prompt');
		} else if (!isMyPick) {
			lastPickTurnKey = null;
			pickerShowHistory = false;
		}
		if (!isOwner || isLocked) {
			ownerPanelOpen = false;
		}
		if (!isLocked || isDraftComplete) {
			showDraftBoard = false;
		}
		if (isDraftComplete) {
			renameOpen = false;
		}
	});

	let draftBoardOrdered = $derived.by(() => {
		const orderIds = league?.draft_order_user_ids || [];
		if (orderIds.length) {
			const byId = new Map(draftBoard.map((entry) => [entry.user_id, entry]));
			const ordered = orderIds
				.map((uid) => {
					const found = byId.get(uid);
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

		const orderNames = league?.draft_order || [];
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

	let nextPickUserId = $derived.by(() => {
		if (league?.next_pick_user_id) return String(league.next_pick_user_id);
		const found = leaguemates.find((m) => m.manager_name === league?.next_pick);
		return found ? String(found.user_id) : null;
	});

	let mergedFeed = $derived.by(() => {
		/** @type {{ ts: string, html: string }[]} */
		const items = [];
		for (const entry of history) {
			items.push({
				ts: entry.created_at || '',
				html: formatLeagueMsg(entry.message || '', leaguemates),
			});
		}
		for (const entry of chat) {
			const html = `<span style="color:${FEED_COLOURS['1']};">${escapeHtml(entry.sender || '')}:</span> <span style="color:#FFFFFF;">${escapeHtml(entry.message || '')}</span>`;
			items.push({
				ts: entry.created_at || '',
				html,
			});
		}
		items.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
		return items;
	});

	let sortedPickPlayers = $derived.by(() => {
		const takenSet = new Set(takenPlayers);
		const q = pickSearch.trim().toLowerCase();
		return (playersPool || [])
			.filter((p) => !takenSet.has(p.name) && (!q || p.name.toLowerCase().includes(q)))
			.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
	});

	let selectedPickPlayer = $derived(
		(playersPool || []).find((p) => p.name === selectedPickName) || null,
	);

	// -- ACTIONS --

	/** @param {SubmitEvent} [e] */
	async function createLeague(e) {
		e?.preventDefault();
		const name = createLeagueName.trim();
		createLeagueName = '';
		if (!name) {
			sessionStore.setStatus('Please enter a league name.', 2);
			return;
		}
		busy = true;
		sessionStore.setStatus('Creating League...', 0);
		try {
			await apiRequest('/api/league/create', { method: 'POST', body: { league_name: name } });
			createJoinMode = false;
			if (page.url.searchParams.has('new') || page.url.searchParams.has('league_id')) {
				await goto('/league', { invalidateAll: true });
			} else {
				await invalidateAll();
			}
			sessionStore.setStatus('League created successfully!', 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to create league: ${msg}`, 2);
		} finally {
			busy = false;
		}
	}

	/** @param {SubmitEvent} [e] */
	async function joinLeague(e) {
		e?.preventDefault();
		const lid = joinLeagueId.trim();
		joinLeagueId = '';
		if (!lid) {
			sessionStore.setStatus('Please enter a league ID.', 2);
			return;
		}
		busy = true;
		sessionStore.setStatus('Joining League...', 0);
		try {
			await apiRequest('/api/league/join', { method: 'POST', body: { league_id: lid } });
			createJoinMode = false;
			if (page.url.searchParams.has('new') || page.url.searchParams.has('league_id')) {
				await goto('/league', { invalidateAll: true });
			} else {
				await invalidateAll();
			}
			sessionStore.setStatus('League joined successfully!', 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to join league: ${msg}`, 2);
		} finally {
			busy = false;
		}
	}

	function requestLeaveLeague() {
		SoundManager.play('button');
		confirmModal = {
			open: true,
			title: 'Leave League',
			message: 'Are you sure you would like to leave your league?',
			confirmText: 'Leave',
			cancelText: 'Cancel',
			cancelMessage: 'Leave cancelled.',
			action: async () => {
				busy = true;
				sessionStore.setStatus('Leaving League...', 0);
				try {
					await apiRequest('/api/league/leave', { method: 'POST' });
					if (page.url.searchParams.has('new') || page.url.searchParams.has('league_id')) {
						await goto('/league', { invalidateAll: true });
					} else {
						await invalidateAll();
					}
					sessionStore.setStatus('League left successfully!', 1);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					sessionStore.setStatus(`Failed to leave league: ${msg}`, 2);
				} finally {
					busy = false;
				}
			},
		};
	}

	/**
	 * @param {import('$lib/types.js').LeagueMember} member
	 */
	function requestKickMember(member) {
		SoundManager.play('prompt');
		confirmModal = {
			open: true,
			title: 'Kick Member',
			message: `Remove ${member.manager_name} from ${league?.league_name || 'this league'}?`,
			confirmText: 'Kick',
			cancelText: 'Cancel',
			cancelMessage: '',
			action: async () => {
				busy = true;
				sessionStore.setStatus(`Removing ${member.manager_name}...`, 0);
				try {
					await apiRequest('/api/league/kick', {
						method: 'POST',
						body: { target_user_id: member.user_id },
					});
					await refreshLeague();
					sessionStore.setStatus(`${member.manager_name} has been removed from the league.`, 1);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					sessionStore.setStatus(`Failed to kick member: ${msg}`, 2);
				} finally {
					busy = false;
				}
			},
		};
	}

	/** @param {Event} [e] */
	async function assignDraftOrder(e) {
		e?.preventDefault();
		const raw = draftOrderInput.trim();
		if (!raw) {
			sessionStore.setStatus('Please enter a list of usernames.', 2);
			return;
		}
		const ordered_usernames = raw.split(',').map((s) => s.trim());
		busy = true;
		sessionStore.setStatus('Assigning draft order...', 0);
		try {
			await apiRequest('/api/league/draft-order', {
				method: 'POST',
				body: { ordered_usernames },
			});
			await refreshLeague();
			sessionStore.setStatus('Draft order assigned successfully!', 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to assign draft order: ${msg}`, 2);
		} finally {
			busy = false;
		}
	}

	function requestBeginDraft() {
		SoundManager.play('prompt');
		confirmModal = {
			open: true,
			title: 'Begin Draft',
			message:
				'Beginning the draft will lock your league, preventing any member leaving or joining, and preventing the changing of the forfeit. Continue?',
			confirmText: 'Begin draft',
			cancelText: 'Cancel',
			cancelMessage: 'Draft cancelled.',
			action: async () => {
				busy = true;
				sessionStore.setStatus('Beginning draft...', 0);
				try {
					await apiRequest('/api/league/begin-draft', { method: 'POST' });
					await refreshLeague();
					sessionStore.setStatus('Draft started successfully!', 1);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					sessionStore.setStatus(`Failed to begin draft: ${msg}`, 2);
				} finally {
					busy = false;
				}
			},
		};
	}

	function requestResetDraft() {
		SoundManager.play('prompt');
		confirmModal = {
			open: true,
			title: 'Reset Draft',
			message:
				'Resetting the unfinished draft will clear all drafted picks in this league and unlock the lobby. Continue?',
			confirmText: 'Reset Draft',
			cancelText: 'Cancel',
			cancelMessage: 'Draft reset cancelled.',
			action: async () => {
				busy = true;
				sessionStore.setStatus('Resetting draft...', 0);
				try {
					await apiRequest('/api/league/reset-draft', { method: 'POST' });
					selectedPickName = '';
					await refreshLeague();
					sessionStore.setStatus('Draft reset! Lobby is unlocked.', 1);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					sessionStore.setStatus(`Failed to reset draft: ${msg}`, 2);
				} finally {
					busy = false;
				}
			},
		};
	}

	/** @param {SubmitEvent} [e] */
	async function setForfeit(e) {
		e?.preventDefault();
		const forfeit = forfeitInput.trim();
		forfeitInput = '';
		if (!forfeit) {
			sessionStore.setStatus('Please enter a forfeit.', 2);
			return;
		}
		busy = true;
		try {
			await apiRequest('/api/league/forfeit', { method: 'POST', body: { forfeit } });
			await refreshLeague();
			sessionStore.setStatus('Forfeit set!', 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to set forfeit: ${msg}`, 2);
		} finally {
			busy = false;
		}
	}

	/** @param {SubmitEvent} [e] */
	async function createTeam(e) {
		e?.preventDefault();
		const team_name = teamNameInput.trim();
		teamNameInput = '';
		if (!team_name) {
			sessionStore.setStatus('Please enter a team name.', 2);
			return;
		}
		busy = true;
		sessionStore.setStatus('Creating team...', 0);
		try {
			await apiRequest('/api/team/create', { method: 'POST', body: { team_name } });
			await refreshLeague();
			sessionStore.setStatus('Team created successfully!', 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to create team: ${msg}`, 2);
		} finally {
			busy = false;
		}
	}

	/** @param {SubmitEvent} [e] */
	async function renameTeam(e) {
		e?.preventDefault();
		const team_name = renameInput.trim();
		if (!team_name) {
			sessionStore.setStatus('Please enter a new team name.', 2);
			return;
		}
		busy = true;
		sessionStore.setStatus('Renaming team...', 0);
		try {
			await apiRequest('/api/team/rename', { method: 'POST', body: { team_name } });
			renameOpen = false;
			renameInput = '';
			await refreshLeague();
			sessionStore.setStatus('Team renamed successfully!', 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to rename team: ${msg}`, 2);
		} finally {
			busy = false;
		}
	}

	/**
	 * @param {string} chosen
	 */
	async function pickPlayer(chosen) {
		if (busy || !chosen) return;
		pickSearch = '';
		busy = true;
		sessionStore.setStatus('Picking player...', 0);
		try {
			await apiRequest('/api/team/pick', {
				method: 'POST',
				body: { player_name: chosen },
			});
			selectedPickName = '';
			await refreshLeague();
			sessionStore.setStatus(`Welcome ${chosen} to ${team?.team_name || 'your team'}!`, 1);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to pick player: ${msg}`, 2);
		} finally {
			busy = false;
		}
	}

	function requestPickPlayer() {
		if (busy) return;
		if (!selectedPickName) {
			sessionStore.setStatus('Please select a player from the list.', 2);
			return;
		}
		const chosen = selectedPickName;
		SoundManager.play('prompt');
		confirmModal = {
			open: true,
			title: 'Confirm Draft Pick',
			message: `Draft ${chosen} onto ${team?.team_name || 'your team'}? This pick is permanent unless the league owner resets the draft.`,
			confirmText: 'Draft Player',
			cancelText: 'Cancel',
			cancelMessage: '',
			action: async () => {
				await pickPlayer(chosen);
			},
		};
	}

	/** @param {SubmitEvent} [e] */
	async function sendChat(e) {
		e?.preventDefault();
		const message = chatInput.trim();
		chatInput = '';
		if (!message) return;

		try {
			await apiRequest('/api/league/chat', {
				method: 'POST',
				body: { message, username: myUsername },
			});
			/** @type {{ chat?: import('$lib/types.js').FeedEntry[] }} */
			const res = await apiRequest('/api/league/chat');
			chat = res.chat || [];
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to send message: ${msg}`, 2);
		}
	}

	/**
	 * @param {import('$lib/types.js').TeamPlayerSummary} player
	 * @returns {string}
	 */
	function getStatCacheKey(player) {
		return `${player.id}|${player.joined_at}|${player.left_at || ''}`;
	}

	let statTimelineSeq = 0;

	/**
	 * @param {import('$lib/types.js').TeamPlayerSummary} player
	 */
	async function openPostDraftStat(player) {
		const seq = ++statTimelineSeq;
		postDraftShowFeed = false;
		selectedStatPlayer = player;
		const id = player.id;
		const cacheKey = getStatCacheKey(player);
		if (cacheKey in statTimelineCache) {
			statLoading = false;
			SoundManager.play('button');
			return;
		}
		statLoading = true;
		try {
			/** @type {string[]} */
			const queryParts = [];
			if (player.joined_at) queryParts.push(`joined_at=${encodeURIComponent(player.joined_at)}`);
			if (player.left_at) queryParts.push(`left_at=${encodeURIComponent(player.left_at)}`);
			const qs = queryParts.length ? `?${queryParts.join('&')}` : '';
			/** @type {{ timeline?: import('$lib/types.js').TimelineEntry[] }} */
			const res = await apiRequest(`/api/events/player-timeline/${encodeURIComponent(id)}${qs}`);
			if (seq !== statTimelineSeq) return;
			statTimelineCache = {
				...statTimelineCache,
				[cacheKey]: res.timeline || [],
			};
			SoundManager.play('button');
		} catch (err) {
			if (seq !== statTimelineSeq) return;
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to load history: ${msg}`, 2);
		} finally {
			if (seq === statTimelineSeq) {
				statLoading = false;
			}
		}
	}
</script>

<!-- markup -->
<div class="flex min-h-0 flex-1 flex-col">
	{#if loadError}
		<div class="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
			<p class="max-w-120 text-[16px] text-[#FFD700]">{loadError}</p>
			<button
				type="button"
				class="btn-a px-5"
				onclick={() => {
					SoundManager.play('button');
					invalidateAll();
				}}
			>
				Retry
			</button>
		</div>
	{:else if !league || showingLeagueCreation}
		<!-- CREATE / JOIN LEAGUE STATE -->
		<div class="flex flex-1 items-center justify-center overflow-y-auto px-4 py-6 sm:px-12.5">
			<div class="flex w-full max-w-150 flex-col gap-8 sm:gap-12.5">
				<div class="flex flex-col items-center gap-2">
					<h1 class="text-center text-[24px] font-bold sm:text-[32px]">Create or Join a League!</h1>
					{#if league}
						<button
							type="button"
							class="btn-a px-4 text-[13px]"
							onclick={async () => {
								SoundManager.play('button');
								createJoinMode = false;
								if (wantsNewLeague) {
									await goto('/league');
								}
							}}
						>
							Back to {league.league_name}
						</button>
					{/if}
				</div>

				<div class="flex flex-col gap-6.25">
					<form
						onsubmit={joinLeague}
						class="flex flex-col justify-center gap-3 sm:flex-row sm:items-end"
					>
						<fieldset class="flex-1 rounded-sm border border-[#444] px-3 pt-1 pb-3">
							<legend class="px-1 text-[13px] text-white">Join League</legend>
							<input
								type="text"
								placeholder="League ID"
								bind:value={joinLeagueId}
								disabled={busy}
								class="sf-input h-8 w-full"
							/>
						</fieldset>
						<button type="submit" disabled={busy} class="btn-a mb-1 w-full sm:w-25"> Join </button>
					</form>

					<form
						onsubmit={createLeague}
						class="flex flex-col justify-center gap-3 sm:flex-row sm:items-end"
					>
						<fieldset class="flex-1 rounded-sm border border-[#444] px-3 pt-1 pb-3">
							<legend class="px-1 text-[13px] text-white">Create League</legend>
							<input
								type="text"
								placeholder="League Name"
								bind:value={createLeagueName}
								disabled={busy}
								class="sf-input h-8 w-full"
							/>
						</fieldset>
						<button type="submit" disabled={busy} class="btn-a mb-1 w-full sm:w-25">
							Create
						</button>
					</form>
				</div>
			</div>
		</div>
	{:else if !isDraftComplete}
		<!-- PRE-DRAFT / DRAFT STATE -->
		<div class="flex min-h-0 flex-1 flex-col">
			<!-- pre-draft header -->
			<div
				class="flex h-auto shrink-0 flex-col items-center justify-between gap-2 px-4 py-3 sm:h-21 sm:flex-row sm:gap-5 sm:px-7.5 sm:py-0"
			>
				<h1 class="max-w-full truncate text-[24px] font-bold sm:max-w-100 sm:text-[34px]">
					{league.league_name}
				</h1>

				<div class="flex flex-col items-center gap-0.5 text-center">
					<span class="text-[12px] font-bold text-[#BBBBBB] sm:text-[13px]">
						Members: {leaguemates.length}/5
					</span>
					<span class="text-[12px] text-[#888888] sm:text-[14px]">
						{leaguemateNames.join(', ')}
					</span>
				</div>

				<span
					class="text-center text-[11px] break-all text-[#888888] select-text sm:text-right sm:text-[13px]"
				>
					{league.league_id}
				</span>
			</div>

			<div class="px-4 sm:px-7.5">
				<div class="h-0.5 bg-[#444444]"></div>
			</div>

			<!-- roster bar -->
			{#if hasTeam}
				<div class="flex shrink-0 flex-col items-center gap-1 px-2 py-1.5">
					<div class="flex flex-wrap items-center justify-center gap-2">
						<div class="text-center text-[18px] font-bold text-white sm:text-[24px]">
							{team?.team_name}
						</div>
						{#if !isDraftComplete}
							<button
								type="button"
								class="btn-a px-2.5 py-0.5 text-[12px]"
								onclick={() => {
									renameInput = team?.team_name || '';
									renameOpen = !renameOpen;
									SoundManager.play('button');
								}}
							>
								{renameOpen ? 'Cancel' : 'Rename'}
							</button>
						{/if}
					</div>
					{#if renameOpen && !isDraftComplete}
						<form onsubmit={renameTeam} class="flex w-full max-w-85 items-center gap-2 py-1">
							<input
								type="text"
								placeholder="New team name..."
								bind:value={renameInput}
								disabled={busy}
								class="sf-input h-7.5 min-w-0 flex-1"
							/>
							<button type="submit" disabled={busy} class="btn-f shrink-0 px-3 text-[12px]">
								Save
							</button>
						</form>
					{/if}
					<div class="flex items-center justify-center gap-1.5 sm:gap-3">
						{#each Array(5) as _, i (i)}
							{const p = $derived(team?.players?.[i])}
							{#if p}
								<div class="size-14 shrink-0 sm:size-21.25">
									<HoverImage
										src={getPlayerUrl(p.id)}
										alt={p.id}
										size={85}
										borderColor="#BBBBBB"
										borderWidth={2}
									/>
								</div>
							{:else}
								<div
									class="flex size-14 shrink-0 items-center justify-center border-2 border-dashed border-[#555] bg-[#333] font-bold text-[#eee] sm:size-21.25"
								>
									?
								</div>
							{/if}
						{/each}
					</div>
				</div>
				<div class="px-4 sm:px-7.5">
					<div class="h-0.5 bg-[#444444]"></div>
				</div>
			{:else if !isMyPick}
				<!-- Pre-draft / waiting team creator so managers can name their team anytime before draft completes -->
				<form
					onsubmit={createTeam}
					class="flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-[#444444] px-4 py-2"
				>
					<span class="text-[13px] font-bold text-[#CCCCCC]">Name your team early:</span>
					<input
						type="text"
						placeholder="My Team..."
						bind:value={teamNameInput}
						disabled={busy}
						class="sf-input h-7.5 w-48"
					/>
					<button type="submit" disabled={busy} class="btn-a px-3 text-[12px]">Create Team</button>
				</form>
			{/if}

			<!-- body: history/controls + sidebar -->
			<div class="flex min-h-0 flex-1 flex-col md:flex-row">
				<!-- left area -->
				<div class="flex min-h-0 flex-1 flex-col gap-2 px-3 py-2.5 sm:pr-3.75 sm:pl-7.5">
					<!-- top toggle buttons -->
					<div class="flex min-h-8.5 items-center justify-end gap-2">
						<button
							type="button"
							class="btn-a w-20 md:hidden"
							onclick={() => {
								mobileInfoOpen = !mobileInfoOpen;
								SoundManager.play('button');
							}}
						>
							{mobileInfoOpen ? 'Feed' : 'Info'}
						</button>
						{#if isOwner && !isLocked}
							<button
								type="button"
								class="btn-a w-25"
								onclick={() => {
									mobileInfoOpen = false;
									ownerPanelOpen = !ownerPanelOpen;
									SoundManager.play('button');
								}}
							>
								{ownerPanelOpen ? 'Close' : 'Settings'}
							</button>
						{:else if isOwner && isLocked && !isDraftComplete}
							<button
								type="button"
								disabled={busy}
								class="btn-e w-27.5"
								onclick={requestResetDraft}
							>
								Reset Draft
							</button>
						{/if}
						{#if isLocked && !isDraftComplete}
							<button
								type="button"
								class="btn-a w-27.5"
								onclick={() => {
									mobileInfoOpen = false;
									showDraftBoard = !showDraftBoard;
									SoundManager.play('button');
								}}
							>
								{showDraftBoard ? 'Back' : 'Draft Board'}
							</button>
						{/if}
						{#if isMyPick && hasTeam}
							<button
								type="button"
								class="btn-a w-27.5"
								onclick={() => {
									mobileInfoOpen = false;
									showDraftBoard = false;
									pickerShowHistory = !pickerShowHistory;
									SoundManager.play('button');
								}}
							>
								{pickerShowHistory ? 'Pick Player' : 'View History'}
							</button>
						{/if}
					</div>

					<!-- center stack -->
					<div
						class="flex min-h-0 flex-1 flex-col overflow-y-auto {mobileInfoOpen
							? 'hidden md:flex'
							: ''}"
					>
						{#if showDraftBoard && isLocked && !isDraftComplete}
							<!-- live draft board -->
							<div class="flex flex-1 flex-col gap-3 p-2 sm:p-4">
								<h2 class="text-center text-[20px] font-bold text-white sm:text-[24px]">
									Live Draft Board
								</h2>
								<div class="flex flex-col gap-3">
									{#each draftBoardOrdered as entry (entry.user_id)}
										{const isTurn = $derived(entry.user_id === nextPickUserId)}
										<div
											class="flex flex-col gap-2 rounded-md border p-3 {isTurn
												? 'border-[#88ff87] bg-[#13261d]'
												: 'border-[#333355] bg-card-bg'}"
										>
											<div class="flex items-center justify-between gap-2">
												<div class="flex items-center gap-2">
													<span class="font-bold text-white">{entry.manager_name}</span>
													{#if entry.team_name}
														<span class="text-[12px] text-[#AAAAAA]">({entry.team_name})</span>
													{/if}
												</div>
												{#if isTurn}
													<span class="text-[12px] font-bold text-[#88ff87]">Picking Now</span>
												{/if}
											</div>
											<div class="grid grid-cols-5 gap-2">
												{#each Array(5) as _, slotIdx (slotIdx)}
													{const pick = $derived(entry.picks?.[slotIdx])}
													{#if pick}
														<div
															class="flex flex-col items-center gap-1 rounded-sm border border-[#444] bg-[#0d122d] p-1"
														>
															<img
																src={getPlayerUrl(pick.player_name)}
																alt={pick.player_name}
																onerror={fallbackImg('/images/uni_placeholder.png')}
																class="size-10 object-cover sm:size-12"
															/>
															<span class="w-full truncate text-center text-[10px] text-[#CCCCCC]">
																{pick.player_name}
															</span>
														</div>
													{:else}
														<div
															class="flex h-16 items-center justify-center rounded-sm border border-dashed border-[#444] bg-[#14193d] text-[12px] text-[#666]"
														>
															—
														</div>
													{/if}
												{/each}
											</div>
										</div>
									{/each}
								</div>
							</div>
						{:else if ownerPanelOpen && isOwner && !isLocked}
							<!-- owner controls -->
							<div
								class="flex flex-1 flex-col items-center justify-center gap-3.75 px-2 py-5 sm:px-10"
							>
								<h2 class="text-[20px] font-bold text-white sm:text-[24px]">Owner Controls</h2>

								<div class="flex w-full max-w-170 flex-col gap-3 sm:flex-row sm:items-end">
									<fieldset class="flex-1 rounded-sm border border-[#444] px-3 pt-1 pb-3">
										<legend class="px-1 text-[13px] text-white">Assign Draft Order</legend>
										<input
											type="text"
											placeholder="Alice, Bob, Charlie"
											bind:value={draftOrderInput}
											disabled={busy}
											onkeydown={(e) => e.key === 'Enter' && assignDraftOrder(e)}
											class="sf-input h-8 w-full"
										/>
									</fieldset>
									<div class="flex gap-2">
										<button
											type="button"
											disabled={busy}
											class="btn-a flex-1 sm:mb-1 sm:w-25"
											onclick={assignDraftOrder}
										>
											Set Order
										</button>
										<button
											type="button"
											disabled={busy}
											class="btn-a flex-1 sm:mb-1 sm:w-27.5"
											onclick={requestBeginDraft}
										>
											Begin Draft
										</button>
									</div>
								</div>

								<form
									onsubmit={setForfeit}
									class="flex w-full max-w-170 flex-col gap-3 sm:flex-row sm:items-end"
								>
									<fieldset class="flex-1 rounded-sm border border-[#444] px-3 pt-1 pb-3">
										<legend class="px-1 text-[13px] text-white">Set Forfeit</legend>
										<input
											type="text"
											placeholder="Loser must..."
											bind:value={forfeitInput}
											disabled={busy}
											class="sf-input h-8 w-full"
										/>
									</fieldset>
									<button type="submit" disabled={busy} class="btn-a w-full sm:mb-1 sm:w-25">
										Submit
									</button>
								</form>

								{#if leaguemates.some((m) => m.user_id !== league?.league_owner)}
									<div
										class="flex w-full max-w-170 flex-col gap-2 rounded-sm border border-[#444] p-3"
									>
										<div class="text-[13px] font-bold text-white">Lobby Members</div>
										<div class="flex flex-wrap gap-2">
											{#each leaguemates.filter((m) => m.user_id !== league?.league_owner) as member (member.user_id)}
												<div
													class="flex items-center gap-2 rounded-sm border border-[#333] bg-card-bg px-2.5 py-1 text-[13px]"
												>
													<span>{member.manager_name}</span>
													<button
														type="button"
														disabled={busy}
														onclick={() => requestKickMember(member)}
														class="btn-e px-2 py-0.5 text-[11px]"
													>
														Kick
													</button>
												</div>
											{/each}
										</div>
									</div>
								{/if}
							</div>
						{:else if isMyPick && !hasTeam}
							<!-- team creator -->
							<form
								onsubmit={createTeam}
								class="flex flex-1 flex-col items-center justify-center gap-5 px-2 sm:px-15"
							>
								<h2 class="text-[20px] font-bold sm:text-[24px]">Name your team!</h2>
								<div class="flex w-full max-w-130 flex-col items-center gap-3 sm:flex-row">
									<div class="w-full rounded-sm border border-[#444] p-3 sm:flex-1">
										<input
											type="text"
											placeholder="My Team..."
											bind:value={teamNameInput}
											disabled={busy}
											class="sf-input h-8 w-full"
										/>
									</div>
									<button type="submit" disabled={busy} class="btn-a w-full sm:w-25">
										Submit
									</button>
								</div>
							</form>
						{:else if isMyPick && hasTeam && !pickerShowHistory}
							<!-- draft picker -->
							<div
								class="flex flex-1 flex-col items-center justify-center gap-4 px-2 py-5 sm:gap-4.5 sm:px-10"
							>
								<h2 class="text-center text-[20px] font-bold sm:text-[24px]">
									It's your turn to pick a player!
								</h2>

								<input
									type="text"
									placeholder="Search players..."
									bind:value={pickSearch}
									onkeydown={(e) => {
										if (e.key === 'Enter') {
											e.preventDefault();
											if (sortedPickPlayers.length > 0) {
												selectedPickName = sortedPickPlayers[0].name;
												SoundManager.play('button');
											}
										}
									}}
									class="sf-input h-7.5 w-full max-w-55"
								/>

								<div
									class="flex w-full flex-col items-center justify-center gap-4 sm:flex-row sm:gap-6"
								>
									<div
										class="h-40 w-full max-w-65 overflow-y-auto rounded-sm border border-[#444] bg-card-bg sm:w-55"
									>
										{#each sortedPickPlayers as p (p.name)}
											<button
												type="button"
												onclick={() => (selectedPickName = p.name)}
												class="flex w-full cursor-pointer items-center justify-between gap-2 border-0 px-2.5 py-1 text-left text-[14px] text-white transition-colors {selectedPickName ===
												p.name
													? 'bg-[#ad9665] font-bold text-primary-bg'
													: 'hover:bg-[#ad9665]/60'}"
											>
												<span class="truncate">{p.name}</span>
												<span class="shrink-0 text-[12px] opacity-80">
													{p.cum_points ?? 0} pts
												</span>
											</button>
										{/each}
									</div>

									<div class="flex flex-col items-center gap-1.5">
										<HoverImage
											src={selectedPickName
												? getPlayerUrl(selectedPickName)
												: '/images/uni_placeholder.png'}
											alt={selectedPickName || 'Preview'}
											size={160}
											borderColor="#BBBBBB"
											borderWidth={2}
										/>
										{#if selectedPickPlayer}
											<span class="text-center text-[13px] text-[#BBBBBB]">
												{selectedPickPlayer.region} • {selectedPickPlayer.cum_points ?? 0} pts
											</span>
										{/if}
									</div>
								</div>

								<button
									type="button"
									disabled={busy || !selectedPickName}
									class="btn-a w-30 sm:w-25"
									onclick={requestPickPlayer}
								>
									Pick
								</button>
							</div>
						{:else}
							<!-- scrollable history + chat feed -->
							<div class="flex flex-1 flex-col gap-0 py-1">
								{#each mergedFeed as row, i (`${row.ts}-${i}`)}
									<div class="flex items-start gap-2 px-2 py-2.5">
										<span class="text-[16px] leading-none text-[#555555] sm:text-[18px]">•</span>
										<div class="flex-1 text-sm/snug wrap-break-word text-[#888888] sm:text-[18px]">
											<!-- eslint-disable-next-line svelte/no-at-html-tags -->
											{@html row.html}
										</div>
										<span class="shrink-0 pt-1 text-[11px] text-[#555555] sm:text-[12px]">
											{formatUtcTimestamp(row.ts, 'feed')}
										</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>

					<!-- chat input row -->
					<form
						onsubmit={sendChat}
						class="{mobileInfoOpen ? 'hidden md:flex' : 'flex'} shrink-0 items-center gap-2"
					>
						<input
							type="text"
							placeholder="Send a message..."
							maxlength={128}
							bind:value={chatInput}
							class="sf-input h-8.5 min-w-0 flex-1"
						/>
						<button type="submit" class="btn-a w-17.5 shrink-0">Send</button>
					</form>
				</div>

				<div class="hidden w-0.5 bg-[#444444] md:block"></div>

				<!-- right sidebar (drawer/panel on mobile) -->
				<aside
					class="{mobileInfoOpen
						? 'flex flex-1 overflow-y-auto'
						: 'hidden'} w-full shrink-0 flex-col gap-3 p-3.75 md:flex md:w-52.5 md:flex-none"
				>
					<div class="text-[13px] font-bold text-white">Draft Order:</div>
					<div class="text-[14px] wrap-break-word text-[#CCCCCC]">
						{league.draft_order?.length ? league.draft_order.join(', ') : 'Not set'}
					</div>

					<div class="h-px bg-[#444444]"></div>

					<div class="text-[13px] font-bold text-white">Forfeit:</div>
					<div class="text-[14px] font-bold wrap-break-word text-forfeit">
						{league.forfeit || 'Not yet set.'}
					</div>

					<div class="flex-1"></div>

					{#if isLocked}
						<div class="flex flex-col items-center gap-2">
							{#if nextPickUserId}
								<HoverImage
									src={getAvatarUrl(nextPickUserId, sessionStore.avatarVersion)}
									alt={league.next_pick}
									size={86}
									borderColor="#88ff87"
									borderWidth={2}
								/>
							{/if}
							<div class="text-center text-[14px] font-bold text-[#88ff87]">
								Next: {league.next_pick || '?'}
							</div>
						</div>
					{/if}

					<div class="h-px bg-[#444444]"></div>

					<div class="flex flex-col gap-2">
						{#if !isLocked && !isDraftComplete}
							<button
								type="button"
								disabled={busy}
								class="btn-e w-full"
								onclick={requestLeaveLeague}
							>
								Leave League
							</button>
						{/if}
						<button
							type="button"
							class="btn-a w-full text-[12px]"
							onclick={() => {
								createJoinMode = true;
								SoundManager.play('button');
							}}
						>
							+ Create / Join League
						</button>
					</div>
				</aside>
			</div>
		</div>
	{:else}
		<!-- POST-DRAFT STATE -->
		<div class="flex min-h-0 flex-1 flex-col">
			<!-- header strip -->
			<div
				class="flex h-auto shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:h-15 sm:flex-nowrap sm:gap-10 sm:px-7.5 sm:py-0"
			>
				<h1 class="text-[18px] font-bold sm:text-[20px]">{league.league_name}</h1>
				<span class="max-w-50 truncate text-[12px] text-[#BBBBBB] sm:max-w-none sm:text-[13px]">
					{leaguemateNames.join(', ')}
				</span>
				<div class="flex-1"></div>
				<span class="text-[12px] font-bold text-forfeit sm:text-[13px]">
					Forfeit: {league.forfeit || 'None'}
				</span>
				<button
					type="button"
					class="btn-a w-20"
					onclick={() => {
						postDraftShowFeed = !postDraftShowFeed;
						SoundManager.play('button');
					}}
				>
					{postDraftShowFeed ? 'Stats' : 'Feed'}
				</button>
			</div>

			<div class="h-0.5 bg-[#444444]"></div>

			<!-- two column area (horizontal strip on mobile, left sidebar on md+) -->
			<div class="flex min-h-0 flex-1 flex-col md:flex-row">
				<!-- portrait column -->
				<div
					class="scrollbar-hidden flex w-full shrink-0 flex-row items-center gap-2 overflow-x-auto border-b-2 border-[#444444] p-2 sm:gap-2.5 sm:p-2.5 md:w-35 md:flex-col md:overflow-y-auto md:border-b-0"
				>
					{#each team?.players || [] as player (`${player.id}-${player.joined_at}`)}
						<button
							type="button"
							onclick={() => openPostDraftStat(player)}
							class="size-17 shrink-0 cursor-pointer overflow-hidden border-2 border-[#BBBBBB] bg-transparent p-0 md:size-25"
						>
							<img
								src={getPlayerUrl(player.id)}
								alt={player.id}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="size-full object-cover"
							/>
						</button>
					{/each}

					{#if team?.inactive_players?.length}
						<button
							type="button"
							class="btn-a shrink-0 px-2.5 text-[12px] whitespace-nowrap md:mt-2 md:w-full md:text-[13px]"
							onclick={() => {
								formerExpanded = !formerExpanded;
								SoundManager.play('button');
							}}
						>
							{formerExpanded ? '▲ Former' : '▼ Former'}
						</button>

						{#if formerExpanded}
							<div
								class="flex shrink-0 flex-row items-center gap-2 border-white/15 sm:gap-2.5 md:w-full md:flex-col md:border-t md:pt-2"
							>
								{#each team.inactive_players as fp (`${fp.id}-${fp.joined_at}`)}
									<button
										type="button"
										onclick={() => openPostDraftStat(fp)}
										class="size-17 shrink-0 cursor-pointer overflow-hidden border-2 border-[#555555] bg-transparent p-0 md:size-25"
									>
										<img
											src={getPlayerUrl(fp.id)}
											alt={fp.id}
											onerror={fallbackImg('/images/uni_placeholder.png')}
											class="size-full object-cover grayscale"
										/>
									</button>
								{/each}
							</div>
						{/if}
					{/if}
				</div>

				<div class="hidden w-0.5 bg-[#444444] md:block"></div>

				<!-- right panel: feed or stats -->
				<div class="flex min-h-0 flex-1 flex-col">
					{#if postDraftShowFeed}
						<div class="flex min-h-0 flex-1 flex-col gap-2 px-3 py-2.5 sm:px-3.75">
							<h2 class="text-[18px] font-bold text-white sm:text-[20px]">{league.league_name}</h2>
							<div class="flex flex-1 flex-col overflow-y-auto py-1">
								{#each mergedFeed as row, i (`${row.ts}-${i}`)}
									<div class="flex items-start gap-2 px-2 py-2.5">
										<span class="text-[16px] leading-none text-[#555555] sm:text-[18px]">•</span>
										<div class="flex-1 text-sm/snug wrap-break-word text-[#888888] sm:text-[18px]">
											<!-- eslint-disable-next-line svelte/no-at-html-tags -->
											{@html row.html}
										</div>
										<span class="shrink-0 pt-1 text-[11px] text-[#555555] sm:text-[12px]">
											{formatUtcTimestamp(row.ts, 'feed')}
										</span>
									</div>
								{/each}
							</div>
							<form onsubmit={sendChat} class="flex shrink-0 items-center gap-2">
								<input
									type="text"
									placeholder="Send a message..."
									maxlength={128}
									bind:value={chatInput}
									class="sf-input h-8.5 min-w-0 flex-1"
								/>
								<button type="submit" class="btn-a w-17.5 shrink-0">Send</button>
							</form>
						</div>
					{:else}
						<div class="flex-1 overflow-y-auto p-4 sm:px-7.5 sm:py-5">
							{#if !selectedStatPlayer}
								<div class="flex h-full items-center justify-center text-[16px] text-[#AAAAAA]">
									Select a player to view their stats.
								</div>
							{:else if statLoading}
								<div class="flex h-full items-center justify-center text-[13px] text-[#AAAAAA]">
									<Spinner size={40} />
								</div>
							{:else}
								<PlayerStatCard
									name={selectedStatPlayer.id}
									region={selectedStatPlayer.region}
									points={selectedStatPlayer.points ?? 0}
									joinedAt={selectedStatPlayer.joined_at}
									leftAt={selectedStatPlayer.left_at}
									showTenure={true}
									timeline={statTimelineCache[getStatCacheKey(selectedStatPlayer)] || []}
									showEventList={false}
								/>
							{/if}
						</div>
					{/if}
				</div>
			</div>
		</div>
	{/if}

	<!-- bottom status bar -->
	<div
		class="flex h-7.5 shrink-0 items-center justify-center text-[16px] font-bold"
		style="color: {sessionStore.statusCode === 1
			? '#00ff0d'
			: sessionStore.statusCode === 2
				? '#FFD700'
				: '#FFFFFF'};"
	>
		{sessionStore.statusMessage}
	</div>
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
