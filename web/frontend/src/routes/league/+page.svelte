<script>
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

	let league = $state(data.league);
	let team = $state(data.team);
	let history = $state(data.history || []);
	let chat = $state(data.chat || []);
	let playersPool = $state(data.players || []);

	// inputs & UI state
	let joinLeagueId = $state('');
	let createLeagueName = $state('');
	let draftOrderInput = $state('');
	let forfeitInput = $state('');
	let teamNameInput = $state('');
	let chatInput = $state('');
	let pickSearch = $state('');
	let selectedPickName = $state('');

	let busy = $state(false);
	let ownerPanelOpen = $state(false);
	let pickerShowHistory = $state(false);
	let mobileInfoOpen = $state(false);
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
	let lastPickNotified = null;

	$effect(() => {
		league = data.league;
		team = data.team;
		history = data.history || [];
		chat = data.chat || [];
		playersPool = data.players || [];
	});

	async function refreshLeague() {
		/** @type {{ league: import('$lib/types.js').LeagueInfo | null, team: import('$lib/types.js').TeamInfo | null, history?: import('$lib/types.js').FeedEntry[], chat?: import('$lib/types.js').FeedEntry[] }} */
		const res = await apiRequest('/api/league');
		league = res.league;
		team = res.team;
		history = res.history || [];
		chat = res.chat || [];
	}

	$effect(() => {
		sessionStore.activeHelpKey = 'league';
		sessionStore.showRefreshButton = true;
		sessionStore.refreshHandler = refreshLeague;
	});

	// realtime listener
	$effect(() => {
		const lid = league?.league_id;
		const token = sessionStore.accessToken;
		if (!lid || !token) return;

		const listener = new RealtimeListener(token, lid, async (topic) => {
			if (topic === 'chat') {
				try {
					/** @type {{ chat?: import('$lib/types.js').FeedEntry[] }} */
					const res = await apiRequest('/api/league/chat');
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
		isLocked && !isDraftComplete && myUsername && myUsername === league?.next_pick,
	);

	$effect(() => {
		if (isMyPick && hasTeam && lastPickNotified !== league?.next_pick) {
			lastPickNotified = league?.next_pick || null;
			SoundManager.play('prompt');
		}
		if (!isMyPick) {
			pickerShowHistory = false;
		}
		if (!isOwner || isLocked) {
			ownerPanelOpen = false;
		}
	});

	let nextPickUserId = $derived.by(() => {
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

	let sortedPickNames = $derived.by(() => {
		const names = (playersPool || [])
			.map((p) => p.name)
			.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
		const q = pickSearch.trim().toLowerCase();
		if (!q) return names;
		return names.filter((n) => n.toLowerCase().includes(q));
	});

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
			await refreshLeague();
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
			await refreshLeague();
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
					await refreshLeague();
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

	async function pickPlayer() {
		if (!selectedPickName) {
			sessionStore.setStatus('Please select a player from the list.', 2);
			return;
		}
		const chosen = selectedPickName;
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
	 */
	async function openPostDraftStat(player) {
		postDraftShowFeed = false;
		selectedStatPlayer = player;
		const id = player.id;
		if (id in statTimelineCache) {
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
			statTimelineCache = {
				...statTimelineCache,
				[id]: res.timeline || [],
			};
			SoundManager.play('button');
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to load history: ${msg}`, 2);
		} finally {
			statLoading = false;
		}
	}
</script>

<!-- markup -->
<div class="flex-1 flex flex-col min-h-0">
	{#if !league}
		<!-- NO LEAGUE STATE -->
		<div class="flex-1 flex items-center justify-center px-4 sm:px-[50px] overflow-y-auto py-6">
			<div class="w-full max-w-[600px] flex flex-col gap-8 sm:gap-[50px]">
				<h1 class="text-[24px] sm:text-[32px] font-bold text-center">Create or Join a League!</h1>

				<div class="flex flex-col gap-[25px]">
					<form
						onsubmit={joinLeague}
						class="flex flex-col sm:flex-row sm:items-end justify-center gap-3"
					>
						<fieldset class="flex-1 border border-[#444] rounded-[4px] px-3 pb-3 pt-1">
							<legend class="px-1 text-[13px] text-white">Join League</legend>
							<input
								type="text"
								placeholder="League ID"
								bind:value={joinLeagueId}
								disabled={busy}
								class="sf-input w-full h-[32px]"
							/>
						</fieldset>
						<button type="submit" disabled={busy} class="btn-a w-full sm:w-[100px] mb-1">
							Join
						</button>
					</form>

					<form
						onsubmit={createLeague}
						class="flex flex-col sm:flex-row sm:items-end justify-center gap-3"
					>
						<fieldset class="flex-1 border border-[#444] rounded-[4px] px-3 pb-3 pt-1">
							<legend class="px-1 text-[13px] text-white">Create League</legend>
							<input
								type="text"
								placeholder="League Name"
								bind:value={createLeagueName}
								disabled={busy}
								class="sf-input w-full h-[32px]"
							/>
						</fieldset>
						<button type="submit" disabled={busy} class="btn-a w-full sm:w-[100px] mb-1">
							Create
						</button>
					</form>
				</div>
			</div>
		</div>
	{:else if !isDraftComplete}
		<!-- PRE-DRAFT / DRAFT STATE -->
		<div class="flex-1 flex flex-col min-h-0">
			<!-- pre-draft header -->
			<div
				class="h-auto py-3 px-4 sm:h-[84px] sm:py-0 sm:px-[30px] flex flex-col sm:flex-row items-center justify-between gap-2 sm:gap-5 shrink-0"
			>
				<h1 class="text-[24px] sm:text-[34px] font-bold truncate max-w-full sm:max-w-[400px]">
					{league.league_name}
				</h1>

				<div class="flex flex-col items-center gap-0.5 text-center">
					<span class="text-[12px] sm:text-[13px] font-bold text-[#BBBBBB]">
						Members: {leaguemates.length}/5
					</span>
					<span class="text-[12px] sm:text-[14px] text-[#888888]">
						{leaguemateNames.join(', ')}
					</span>
				</div>

				<span
					class="text-[11px] sm:text-[13px] text-[#888888] select-text text-center sm:text-right break-all"
				>
					{league.league_id}
				</span>
			</div>

			<div class="px-4 sm:px-[30px]">
				<div class="h-[2px] bg-[#444444]"></div>
			</div>

			<!-- roster bar -->
			{#if hasTeam}
				<div class="py-1.5 flex flex-col items-center gap-1 shrink-0 px-2">
					<div class="text-[18px] sm:text-[24px] font-bold text-white text-center">
						{team?.team_name}
					</div>
					<div class="flex items-center justify-center gap-1.5 sm:gap-3">
						{#each Array(5) as _, i (i)}
							{const p = $derived(team?.players?.[i])}
							{#if p}
								<div class="w-[56px] h-[56px] sm:w-[85px] sm:h-[85px] shrink-0">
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
									class="w-[56px] h-[56px] sm:w-[85px] sm:h-[85px] border-2 border-dashed border-[#555] bg-[#333] text-[#eee] flex items-center justify-center font-bold shrink-0"
								>
									?
								</div>
							{/if}
						{/each}
					</div>
				</div>
				<div class="px-4 sm:px-[30px]">
					<div class="h-[2px] bg-[#444444]"></div>
				</div>
			{/if}

			<!-- body: history/controls + sidebar -->
			<div class="flex-1 flex flex-col md:flex-row min-h-0">
				<!-- left area -->
				<div
					class="flex-1 flex flex-col min-h-0 px-3 sm:pl-[30px] sm:pr-[15px] py-[10px] gap-[8px]"
				>
					<!-- top toggle buttons -->
					<div class="flex items-center justify-end gap-2 min-h-[34px]">
						<button
							type="button"
							class="btn-a md:hidden w-[80px]"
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
								class="btn-a w-[100px]"
								onclick={() => {
									mobileInfoOpen = false;
									ownerPanelOpen = !ownerPanelOpen;
									SoundManager.play('button');
								}}
							>
								{ownerPanelOpen ? 'Close' : 'Settings'}
							</button>
						{/if}
						{#if isMyPick && hasTeam}
							<button
								type="button"
								class="btn-a w-[110px]"
								onclick={() => {
									mobileInfoOpen = false;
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
						class="flex-1 min-h-0 overflow-y-auto flex flex-col {mobileInfoOpen
							? 'hidden md:flex'
							: ''}"
					>
						{#if ownerPanelOpen && isOwner && !isLocked}
							<!-- owner controls -->
							<div
								class="flex-1 flex flex-col items-center justify-center gap-[15px] px-2 sm:px-[40px] py-[20px]"
							>
								<h2 class="text-[20px] sm:text-[24px] font-bold text-white">Owner Controls</h2>

								<div class="w-full max-w-[680px] flex flex-col sm:flex-row sm:items-end gap-3">
									<fieldset class="flex-1 border border-[#444] rounded-[4px] px-3 pb-3 pt-1">
										<legend class="px-1 text-[13px] text-white">Assign Draft Order</legend>
										<input
											type="text"
											placeholder="Alice, Bob, Charlie"
											bind:value={draftOrderInput}
											disabled={busy}
											onkeydown={(e) => e.key === 'Enter' && assignDraftOrder(e)}
											class="sf-input w-full h-[32px]"
										/>
									</fieldset>
									<div class="flex gap-2">
										<button
											type="button"
											disabled={busy}
											class="btn-a flex-1 sm:w-[100px] sm:mb-1"
											onclick={assignDraftOrder}
										>
											Set Order
										</button>
										<button
											type="button"
											disabled={busy}
											class="btn-a flex-1 sm:w-[110px] sm:mb-1"
											onclick={requestBeginDraft}
										>
											Begin Draft
										</button>
									</div>
								</div>

								<form
									onsubmit={setForfeit}
									class="w-full max-w-[680px] flex flex-col sm:flex-row sm:items-end gap-3"
								>
									<fieldset class="flex-1 border border-[#444] rounded-[4px] px-3 pb-3 pt-1">
										<legend class="px-1 text-[13px] text-white">Set Forfeit</legend>
										<input
											type="text"
											placeholder="Loser must..."
											bind:value={forfeitInput}
											disabled={busy}
											class="sf-input w-full h-[32px]"
										/>
									</fieldset>
									<button type="submit" disabled={busy} class="btn-a w-full sm:w-[100px] sm:mb-1">
										Submit
									</button>
								</form>
							</div>
						{:else if isMyPick && !hasTeam}
							<!-- team creator -->
							<form
								onsubmit={createTeam}
								class="flex-1 flex flex-col items-center justify-center gap-[20px] px-2 sm:px-[60px]"
							>
								<h2 class="text-[20px] sm:text-[24px] font-bold">Name your team!</h2>
								<div class="w-full max-w-[520px] flex flex-col sm:flex-row items-center gap-3">
									<div class="w-full sm:flex-1 border border-[#444] rounded-[4px] p-3">
										<input
											type="text"
											placeholder="My Team..."
											bind:value={teamNameInput}
											disabled={busy}
											class="sf-input w-full h-[32px]"
										/>
									</div>
									<button type="submit" disabled={busy} class="btn-a w-full sm:w-[100px]">
										Submit
									</button>
								</div>
							</form>
						{:else if isMyPick && hasTeam && !pickerShowHistory}
							<!-- draft picker -->
							<div
								class="flex-1 flex flex-col items-center justify-center gap-4 sm:gap-[18px] px-2 sm:px-[40px] py-[20px]"
							>
								<h2 class="text-[20px] sm:text-[24px] font-bold text-center">
									It's your turn to pick a player!
								</h2>

								<input
									type="text"
									placeholder="Search players..."
									bind:value={pickSearch}
									onkeydown={(e) => e.key === 'Enter' && pickPlayer()}
									class="sf-input w-full max-w-[220px] h-[30px]"
								/>

								<div
									class="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-[24px] w-full"
								>
									<div
										class="w-full max-w-[260px] sm:w-[220px] h-[160px] border border-[#444] rounded-[4px] overflow-y-auto bg-card-bg"
									>
										{#each sortedPickNames as pname (pname)}
											<button
												type="button"
												onclick={() => (selectedPickName = pname)}
												class="w-full text-left px-2.5 py-1 text-[14px] text-white cursor-pointer border-0 transition-colors {selectedPickName ===
												pname
													? 'bg-[#ad9665] text-primary-bg font-bold'
													: 'hover:bg-[#ad9665]/60'}"
											>
												{pname}
											</button>
										{/each}
									</div>

									<HoverImage
										src={selectedPickName
											? getPlayerUrl(selectedPickName)
											: '/images/uni_placeholder.png'}
										alt={selectedPickName || 'Preview'}
										size={160}
										borderColor="#BBBBBB"
										borderWidth={2}
									/>
								</div>

								<button
									type="button"
									disabled={busy}
									class="btn-a w-[120px] sm:w-[100px]"
									onclick={pickPlayer}
								>
									Pick
								</button>
							</div>
						{:else}
							<!-- scrollable history + chat feed -->
							<div class="flex-1 flex flex-col gap-0 py-1">
								{#each mergedFeed as row, i (`${row.ts}-${i}`)}
									<div class="flex items-start gap-[8px] px-[8px] py-[10px]">
										<span class="text-[16px] sm:text-[18px] text-[#555555] leading-none">•</span>
										<div
											class="flex-1 text-[14px] sm:text-[18px] text-[#888888] break-words leading-snug"
										>
											<!-- eslint-disable-next-line svelte/no-at-html-tags -->
											{@html row.html}
										</div>
										<span class="text-[11px] sm:text-[12px] text-[#555555] shrink-0 pt-1">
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
						class="{mobileInfoOpen ? 'hidden md:flex' : 'flex'} items-center gap-2 shrink-0"
					>
						<input
							type="text"
							placeholder="Send a message..."
							maxlength={128}
							bind:value={chatInput}
							class="sf-input flex-1 min-w-0 h-[34px]"
						/>
						<button type="submit" class="btn-a w-[70px] shrink-0">Send</button>
					</form>
				</div>

				<div class="hidden md:block w-[2px] bg-[#444444]"></div>

				<!-- right sidebar (drawer/panel on mobile) -->
				<aside
					class="{mobileInfoOpen
						? 'flex flex-1 overflow-y-auto'
						: 'hidden'} md:flex md:flex-none w-full md:w-[210px] p-[15px] flex-col gap-[12px] shrink-0"
				>
					<div class="text-[13px] font-bold text-white">Draft Order:</div>
					<div class="text-[14px] text-[#CCCCCC] break-words">
						{league.draft_order?.length ? league.draft_order.join(', ') : 'Not set'}
					</div>

					<div class="h-[1px] bg-[#444444]"></div>

					<div class="text-[13px] font-bold text-white">Forfeit:</div>
					<div class="text-[14px] font-bold text-forfeit break-words">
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
							<div class="text-[14px] font-bold text-[#88ff87] text-center">
								Next: {league.next_pick || '?'}
							</div>
						</div>
					{/if}

					<div class="h-[1px] bg-[#444444]"></div>

					{#if !isLocked && !isDraftComplete}
						<button type="button" disabled={busy} class="btn-e w-full" onclick={requestLeaveLeague}>
							Leave League
						</button>
					{/if}
				</aside>
			</div>
		</div>
	{:else}
		<!-- POST-DRAFT STATE -->
		<div class="flex-1 flex flex-col min-h-0">
			<!-- header strip -->
			<div
				class="h-auto py-2.5 px-4 sm:h-[60px] sm:py-0 sm:px-[30px] flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-2 sm:gap-[40px] shrink-0"
			>
				<h1 class="text-[18px] sm:text-[20px] font-bold">{league.league_name}</h1>
				<span
					class="text-[12px] sm:text-[13px] text-[#BBBBBB] truncate max-w-[200px] sm:max-w-none"
				>
					{leaguemateNames.join(', ')}
				</span>
				<div class="flex-1"></div>
				<span class="text-[12px] sm:text-[13px] font-bold text-forfeit">
					Forfeit: {league.forfeit || 'None'}
				</span>
				<button
					type="button"
					class="btn-a w-[80px]"
					onclick={() => {
						postDraftShowFeed = !postDraftShowFeed;
						SoundManager.play('button');
					}}
				>
					{postDraftShowFeed ? 'Stats' : 'Feed'}
				</button>
			</div>

			<div class="h-[2px] bg-[#444444]"></div>

			<!-- two column area (horizontal strip on mobile, left sidebar on md+) -->
			<div class="flex-1 flex flex-col md:flex-row min-h-0">
				<!-- portrait column -->
				<div
					class="w-full md:w-[140px] overflow-x-auto md:overflow-y-auto scrollbar-hidden p-2 sm:p-[10px] flex flex-row md:flex-col items-center gap-2 sm:gap-[10px] border-b-2 md:border-b-0 border-[#444444] shrink-0"
				>
					{#each team?.players || [] as player (`${player.id}-${player.joined_at}`)}
						<button
							type="button"
							onclick={() => openPostDraftStat(player)}
							class="w-[68px] h-[68px] md:w-[100px] md:h-[100px] border-2 border-[#BBBBBB] p-0 bg-transparent cursor-pointer shrink-0 overflow-hidden"
						>
							<img
								src={getPlayerUrl(player.id)}
								alt={player.id}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="w-full h-full object-cover"
							/>
						</button>
					{/each}

					{#if team?.inactive_players?.length}
						<button
							type="button"
							class="btn-a md:w-full px-2.5 md:mt-2 text-[12px] md:text-[13px] shrink-0 whitespace-nowrap"
							onclick={() => {
								formerExpanded = !formerExpanded;
								SoundManager.play('button');
							}}
						>
							{formerExpanded ? '▲ Former' : '▼ Former'}
						</button>

						{#if formerExpanded}
							<div
								class="flex flex-row md:flex-col items-center gap-2 sm:gap-[10px] md:w-full md:pt-2 md:border-t border-white/15 shrink-0"
							>
								{#each team.inactive_players as fp (`${fp.id}-${fp.joined_at}`)}
									<button
										type="button"
										onclick={() => openPostDraftStat(fp)}
										class="w-[68px] h-[68px] md:w-[100px] md:h-[100px] border-2 border-[#555555] p-0 bg-transparent cursor-pointer shrink-0 overflow-hidden"
									>
										<img
											src={getPlayerUrl(fp.id)}
											alt={fp.id}
											onerror={fallbackImg('/images/uni_placeholder.png')}
											class="w-full h-full object-cover grayscale"
										/>
									</button>
								{/each}
							</div>
						{/if}
					{/if}
				</div>

				<div class="hidden md:block w-[2px] bg-[#444444]"></div>

				<!-- right panel: feed or stats -->
				<div class="flex-1 flex flex-col min-h-0">
					{#if postDraftShowFeed}
						<div class="flex-1 flex flex-col min-h-0 px-3 sm:px-[15px] py-[10px] gap-[8px]">
							<h2 class="text-[18px] sm:text-[20px] font-bold text-white">{league.league_name}</h2>
							<div class="flex-1 overflow-y-auto flex flex-col py-1">
								{#each mergedFeed as row, i (`${row.ts}-${i}`)}
									<div class="flex items-start gap-[8px] px-[8px] py-[10px]">
										<span class="text-[16px] sm:text-[18px] text-[#555555] leading-none">•</span>
										<div
											class="flex-1 text-[14px] sm:text-[18px] text-[#888888] break-words leading-snug"
										>
											<!-- eslint-disable-next-line svelte/no-at-html-tags -->
											{@html row.html}
										</div>
										<span class="text-[11px] sm:text-[12px] text-[#555555] shrink-0 pt-1">
											{formatUtcTimestamp(row.ts, 'feed')}
										</span>
									</div>
								{/each}
							</div>
							<form onsubmit={sendChat} class="flex items-center gap-2 shrink-0">
								<input
									type="text"
									placeholder="Send a message..."
									maxlength={128}
									bind:value={chatInput}
									class="sf-input flex-1 min-w-0 h-[34px]"
								/>
								<button type="submit" class="btn-a w-[70px] shrink-0">Send</button>
							</form>
						</div>
					{:else}
						<div class="flex-1 overflow-y-auto px-4 sm:px-[30px] py-4 sm:py-[20px]">
							{#if !selectedStatPlayer}
								<div class="h-full flex items-center justify-center text-[16px] text-[#AAAAAA]">
									Select a player to view their stats.
								</div>
							{:else if statLoading}
								<div class="h-full flex items-center justify-center text-[13px] text-[#AAAAAA]">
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
									timeline={statTimelineCache[selectedStatPlayer.id] || []}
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
		class="h-[30px] flex items-center justify-center text-[16px] font-bold shrink-0"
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
