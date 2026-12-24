<script>
	import {
		applyRanks,
		fallbackImg,
		getAvatarUrl,
		getPlayerUrl,
		RANK_STYLES,
	} from '$lib/utils/misc.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/**
	 * @type {{
	 *   open?: boolean,
	 *   standings?: import('$lib/types.js').StandingEntry[],
	 *   onClose?: () => void,
	 * }}
	 */
	let { open = false, standings = [], onClose = () => {} } = $props();

	let saving = $state(false);

	let leagueName = $derived(standings?.[0]?.league_name || 'League');
	let rankedTeams = $derived.by(() => {
		const sorted = [...(standings || [])].sort((a, b) => b.total_points - a.total_points);
		return applyRanks(sorted);
	});

	/**
	 * @param {string} src
	 * @param {string | null} fallback
	 * @returns {Promise<HTMLImageElement | null>}
	 */
	function loadImg(src, fallback) {
		return new Promise((resolve) => {
			const img = new Image();
			img.crossOrigin = 'anonymous';
			img.onload = () => resolve(img);
			img.onerror = () => {
				if (fallback && src !== fallback) {
					loadImg(fallback, null).then(resolve);
				} else {
					resolve(null);
				}
			};
			img.src = src;
		});
	}

	async function downloadPng() {
		if (saving || rankedTeams.length === 0) return;
		saving = true;
		SoundManager.play('button');

		try {
			const AVATAR_SIZE = 120;
			const PLAYER_SIZE = 100;
			const ROW_H = 160;
			const W = 980;
			const H = 100 + rankedTeams.length * (ROW_H + 14) + 40;

			const canvas = document.createElement('canvas');
			canvas.width = W;
			canvas.height = H;
			const ctx = canvas.getContext('2d');
			if (!ctx) return;

			ctx.fillStyle = '#0A0F2E';
			ctx.fillRect(0, 0, W, H);

			ctx.fillStyle = '#FFFFFF';
			ctx.font = 'bold 56px "Century Gothic", sans-serif';
			ctx.textAlign = 'center';
			ctx.fillText(leagueName, W / 2, 72);

			let y = 104;
			for (const team of rankedTeams) {
				const rankColor = RANK_STYLES[team.rank] || '#FFFFFF';

				// row frame
				ctx.fillStyle = '#090E2B';
				ctx.strokeStyle = '#2A2F5A';
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.roundRect(20, y, W - 40, ROW_H, 8);
				ctx.fill();
				ctx.stroke();

				// avatar
				const avImg = await loadImg(
					getAvatarUrl(team.user_id, sessionStore.avatarVersion),
					'/images/uni_placeholder.png',
				);
				const avX = 32;
				const avY = y + (ROW_H - AVATAR_SIZE) / 2;
				if (avImg) {
					ctx.drawImage(avImg, avX, avY, AVATAR_SIZE, AVATAR_SIZE);
				}
				ctx.strokeStyle = '#FFFFFF';
				ctx.lineWidth = 2;
				ctx.strokeRect(avX, avY, AVATAR_SIZE, AVATAR_SIZE);

				// text info
				ctx.textAlign = 'left';
				ctx.fillStyle = rankColor;
				ctx.font = 'bold 22px "Century Gothic", sans-serif';
				ctx.fillText(`#${team.rank}  ${team.user_name}`, 168, y + 58);

				ctx.fillStyle = '#AAAAAA';
				ctx.font = '16px "Century Gothic", sans-serif';
				ctx.fillText(team.team_name, 168, y + 86);

				ctx.fillStyle = '#3EA702';
				ctx.font = 'bold 16px "Century Gothic", sans-serif';
				ctx.fillText(`${team.total_points} pts`, 168, y + 114);

				const formerPts = (team.former_players || []).reduce((s, p) => s + (p.points || 0), 0);
				if (formerPts > 0) {
					ctx.fillStyle = '#AAAAAA';
					ctx.font = '13px "Century Gothic", sans-serif';
					ctx.fillText(`(+${formerPts} former pts)`, 168, y + 134);
				}

				// 5 players
				const players = team.players || [];
				let px = W - 20 - 12 - 5 * (PLAYER_SIZE + 12) + 12;
				for (let i = 0; i < 5; i++) {
					const py = y + 18;
					if (i < players.length) {
						const p = players[i];
						const pImg = await loadImg(getPlayerUrl(p.player_name), '/images/uni_placeholder.png');
						if (pImg) {
							ctx.drawImage(pImg, px, py, PLAYER_SIZE, PLAYER_SIZE);
						}
						ctx.fillStyle = '#CCCCCC';
						ctx.font = '13px "Century Gothic", sans-serif';
						ctx.textAlign = 'center';
						ctx.fillText(String(p.points ?? 0), px + PLAYER_SIZE / 2, py + PLAYER_SIZE + 18);
					} else {
						ctx.fillStyle = '#1A1F4D';
						ctx.fillRect(px, py, PLAYER_SIZE, PLAYER_SIZE);
						ctx.strokeStyle = '#444444';
						ctx.strokeRect(px, py, PLAYER_SIZE, PLAYER_SIZE);
						ctx.fillStyle = '#555555';
						ctx.font = 'bold 20px "Century Gothic", sans-serif';
						ctx.textAlign = 'center';
						ctx.fillText('?', px + PLAYER_SIZE / 2, py + PLAYER_SIZE / 2 + 7);
					}
					px += PLAYER_SIZE + 12;
				}

				y += ROW_H + 14;
			}

			const url = canvas.toDataURL('image/png');
			const a = document.createElement('a');
			a.href = url;
			a.download = `${leagueName}.png`;
			a.click();
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			SoundManager.play('error');
			sessionStore.setStatus(`Failed to export PNG: ${msg}`, 2);
		} finally {
			saving = false;
		}
	}
</script>

<!-- markup -->
{#if open}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) {
				SoundManager.play('button');
				onClose();
			}
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				SoundManager.play('button');
				onClose();
			}
		}}
	>
		<div
			class="flex max-h-[90vh] w-245 max-w-[95vw] flex-col gap-3 overflow-y-auto rounded-lg border border-[#2A2F5A] bg-[#0A0F2E] px-3 py-4 sm:px-5"
		>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<button type="button" class="btn-f px-4" disabled={saving} onclick={downloadPng}>
					{saving ? 'Exporting...' : 'Save PNG'}
				</button>
				<h2 class="text-center text-[24px] font-bold text-white sm:text-[48px]">{leagueName}</h2>
				<button
					type="button"
					class="btn-e w-22.5"
					onclick={() => {
						SoundManager.play('button');
						onClose();
					}}
				>
					Close
				</button>
			</div>

			<div class="overflow-x-auto">
				<div class="flex min-w-205 flex-col gap-3.5">
					{#each rankedTeams as team (team.user_id || team.team_name)}
						{const rankColor = $derived(RANK_STYLES[team.rank] || '#FFFFFF')}
						{const formerPts = $derived(
							(team.former_players || []).reduce((s, p) => s + (p.points || 0), 0),
						)}
						<div
							class="flex h-40 items-center gap-3 rounded-lg border border-[#2A2F5A] bg-card-bg px-3 py-2"
						>
							<img
								src={getAvatarUrl(team.user_id, sessionStore.avatarVersion)}
								alt={team.user_name}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="size-30 shrink-0 rounded-sm border-2 border-white object-cover"
							/>
							<div class="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
								<span class="truncate text-[22px] font-bold" style="color: {rankColor};">
									#{team.rank}
									{team.user_name}
								</span>
								<span class="truncate text-[16px] text-[#AAAAAA]">{team.team_name}</span>
								<span class="text-[16px] font-bold text-gain">{team.total_points} pts</span>
								{#if formerPts > 0}
									<span class="text-[13px] text-[#AAAAAA]">(+{formerPts} former pts)</span>
								{/if}
							</div>

							<div class="flex shrink-0 items-center gap-3">
								{#each Array(5) as _, i (i)}
									{const p = $derived(team.players?.[i])}
									<div class="flex flex-col items-center gap-0.5">
										{#if p}
											<img
												src={getPlayerUrl(p.player_name)}
												alt={p.player_name}
												onerror={fallbackImg('/images/uni_placeholder.png')}
												class="size-25 object-cover"
											/>
											<span class="w-25 text-center text-[13px] text-[#CCCCCC]">
												{p.points ?? 0}
											</span>
										{:else}
											<div
												class="flex size-25 items-center justify-center border border-dashed border-[#444] bg-[#1A1F4D] font-bold text-[#555]"
											>
												?
											</div>
											<span class="w-25 text-[13px] text-[#CCCCCC]">&nbsp;</span>
										{/if}
									</div>
								{/each}
							</div>
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
