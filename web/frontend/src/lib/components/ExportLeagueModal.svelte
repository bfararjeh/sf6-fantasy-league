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
		onclick={(e) => {
			if (e.target === e.currentTarget) {
				SoundManager.play('button');
				onClose();
			}
		}}
	>
		<div
			class="bg-[#0A0F2E] border border-[#2A2F5A] rounded-[8px] w-[980px] max-w-[95vw] max-h-[90vh] overflow-y-auto px-3 sm:px-[20px] py-[16px] flex flex-col gap-3"
		>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<button type="button" class="btn-f px-4" disabled={saving} onclick={downloadPng}>
					{saving ? 'Exporting...' : 'Save PNG'}
				</button>
				<h2 class="text-[24px] sm:text-[48px] font-bold text-white text-center">{leagueName}</h2>
				<button
					type="button"
					class="btn-e w-[90px]"
					onclick={() => {
						SoundManager.play('button');
						onClose();
					}}
				>
					Close
				</button>
			</div>

			<div class="overflow-x-auto">
				<div class="flex flex-col gap-[14px] min-w-[820px]">
					{#each rankedTeams as team (team.user_id || team.team_name)}
						{const rankColor = $derived(RANK_STYLES[team.rank] || '#FFFFFF')}
						<div
							class="bg-card-bg border border-[#2A2F5A] rounded-[8px] h-[160px] px-[12px] py-[8px] flex items-center gap-[12px]"
						>
							<img
								src={getAvatarUrl(team.user_id, sessionStore.avatarVersion)}
								alt={team.user_name}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="w-[120px] h-[120px] object-cover border-2 border-white rounded-[4px] shrink-0"
							/>
							<div class="flex flex-col justify-center gap-0.5 min-w-0 flex-1">
								<span class="text-[22px] font-bold truncate" style="color: {rankColor};">
									#{team.rank}
									{team.user_name}
								</span>
								<span class="text-[16px] text-[#AAAAAA] truncate">{team.team_name}</span>
								<span class="text-[16px] font-bold text-gain">{team.total_points} pts</span>
							</div>

							<div class="flex items-center gap-3 shrink-0">
								{#each Array(5) as _, i (i)}
									{const p = $derived(team.players?.[i])}
									<div class="flex flex-col items-center gap-0.5">
										{#if p}
											<img
												src={getPlayerUrl(p.player_name)}
												alt={p.player_name}
												onerror={fallbackImg('/images/uni_placeholder.png')}
												class="w-[100px] h-[100px] object-cover"
											/>
											<span class="text-[13px] text-[#CCCCCC] text-center w-[100px]">
												{p.points ?? 0}
											</span>
										{:else}
											<div
												class="w-[100px] h-[100px] border border-dashed border-[#444] bg-[#1A1F4D] text-[#555] flex items-center justify-center font-bold"
											>
												?
											</div>
											<span class="text-[13px] text-[#CCCCCC] w-[100px]">&nbsp;</span>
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
