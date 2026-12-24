<script>
	import { fallbackImg, getPlayerUrl } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   players?: import('$lib/types.js').PlayerRow[],
	 *   selected?: import('$lib/types.js').PlayerRow | null,
	 *   onSelect?: (player: import('$lib/types.js').PlayerRow) => void,
	 *   onHover?: (player: import('$lib/types.js').PlayerRow | null) => void,
	 * }}
	 */
	let { players = [], selected = null, onSelect = () => {}, onHover = () => {} } = $props();

	/** @type {HTMLDivElement | null} */
	let containerEl = $state(null);
	let containerW = $state(700);
	let currentIndex = $state(0);
	let targetIndex = $state(0);
	/** @type {number | null} */
	let dragStartX = $state(null);
	let dragDelta = $state(0);
	/** @type {number | null} */
	let animId = null;
	/** @type {ReturnType<typeof setTimeout> | null} */
	let selectTimer = null;
	let suppressClick = false;

	$effect(() => {
		return () => {
			if (animId !== null) {
				cancelAnimationFrame(animId);
				animId = null;
			}
			if (selectTimer !== null) {
				clearTimeout(selectTimer);
				selectTimer = null;
			}
		};
	});

	let frozen = $derived(selected !== null);
	let visibleSlots = $derived(containerW < 480 ? 3 : containerW < 720 ? 5 : 7);
	let halfSlots = $derived(Math.floor(visibleSlots / 2));
	let cardW = $derived(Math.max(80, Math.floor(containerW / visibleSlots)));

	// reset when player list changes (e.g. search filter)
	/** @type {import('$lib/types.js').PlayerRow[] | null} */
	let prevListRef = null;
	$effect(() => {
		if (players !== prevListRef) {
			prevListRef = players;
			targetIndex = 0;
			currentIndex = 0;
			onHover(players[0] || null);
		}
	});

	$effect(() => {
		if (!containerEl || typeof ResizeObserver === 'undefined') return;
		const ro = new ResizeObserver((entries) => {
			for (const entry of entries) {
				if (entry.contentRect.width > 0) {
					containerW = entry.contentRect.width;
				}
			}
		});
		ro.observe(containerEl);
		return () => ro.disconnect();
	});

	function startAnim() {
		if (animId !== null) return;
		const step = () => {
			const n = players.length;
			if (n === 0) {
				animId = null;
				return;
			}
			let diff = targetIndex - currentIndex;
			if (n > visibleSlots) {
				if (diff > n / 2) diff -= n;
				else if (diff < -n / 2) diff += n;
			}
			if (Math.abs(diff) < 0.01) {
				currentIndex = targetIndex;
				animId = null;
			} else {
				currentIndex += diff * 0.2;
				if (n > visibleSlots) {
					currentIndex = ((currentIndex % n) + n) % n;
				}
				animId = requestAnimationFrame(step);
			}

			const rounded = Math.round(currentIndex);
			const nearestIdx = ((rounded % n) + n) % n;
			onHover(players[nearestIdx] || null);
		};
		animId = requestAnimationFrame(step);
	}

	/**
	 * @param {number} idx
	 */
	function snapTo(idx) {
		const n = players.length;
		if (n === 0) return;
		if (n > visibleSlots) {
			targetIndex = ((idx % n) + n) % n;
		} else {
			targetIndex = Math.max(0, Math.min(idx, n - 1));
		}
		startAnim();
	}

	/**
	 * @param {number} i
	 * @returns {import('$lib/types.js').PlayerRow | null}
	 */
	function getPlayerAt(i) {
		const n = players.length;
		if (n === 0) return null;
		if (n <= visibleSlots) {
			return i < 0 || i >= n ? null : players[i];
		}
		return players[((i % n) + n) % n];
	}

	/** @param {PointerEvent} e */
	function handlePointerDown(e) {
		if (frozen) return;
		dragStartX = e.clientX;
		dragDelta = 0;
		suppressClick = false;
	}

	/** @param {PointerEvent} e */
	function handlePointerMove(e) {
		if (frozen || dragStartX === null) return;
		dragDelta = e.clientX - dragStartX;
		if (Math.abs(dragDelta) >= 8) {
			suppressClick = true;
		}
		currentIndex = targetIndex - dragDelta / cardW;
	}

	function handlePointerUp() {
		if (frozen || dragStartX === null) return;
		if (Math.abs(dragDelta) >= 8) {
			suppressClick = true;
			snapTo(Math.round(currentIndex));
		}
		dragStartX = null;
		dragDelta = 0;
	}

	/** @param {WheelEvent} e */
	function handleWheel(e) {
		if (frozen) return;
		e.preventDefault();
		if (e.deltaY > 0 || e.deltaX > 0) {
			snapTo(targetIndex + 1);
		} else {
			snapTo(targetIndex - 1);
		}
	}

	/**
	 * @param {number} rawIdx
	 * @param {import('$lib/types.js').PlayerRow} player
	 */
	function handleCardClick(rawIdx, player) {
		if (suppressClick) {
			suppressClick = false;
			return;
		}
		if (frozen) {
			if (selected && player.name === selected.name) {
				onSelect(player);
			}
			return;
		}
		if (selectTimer !== null) {
			clearTimeout(selectTimer);
		}
		const n = players.length;
		const resolved = n > visibleSlots ? ((rawIdx % n) + n) % n : rawIdx;
		snapTo(resolved);
		selectTimer = setTimeout(() => {
			selectTimer = null;
			onSelect(player);
		}, 180);
	}

	let visibleCards = $derived.by(() => {
		const baseIdx = Math.round(currentIndex);
		const frac = currentIndex - baseIdx;
		const items = [];
		const baseSize = containerW < 480 ? 96 : 115;

		for (let offset = -halfSlots; offset <= halfSlots; offset++) {
			const i = baseIdx + offset;
			const player = getPlayerAt(i);
			if (!player) continue;
			const dist = Math.abs(offset - frac);
			const scale = Math.max(0.5, 1.0 - dist * 0.18);
			const size = Math.round(baseSize * scale);
			const left = containerW / 2 + offset * cardW - size / 2;
			const top = (140 - baseSize) / 2 + (baseSize - size) / 2;
			const isSelected = selected && selected.name === player.name;
			const opacity = frozen ? (isSelected ? 1.0 : 0.35) : 1.0;

			items.push({
				key: `${i}-${player.name}`,
				rawIdx: i,
				player,
				size,
				left,
				top,
				opacity,
				isSelected,
			});
		}
		return items;
	});
</script>

<!-- markup -->
<div
	bind:this={containerEl}
	class="relative h-35 w-full cursor-pointer touch-pan-y overflow-hidden select-none"
	role="listbox"
	aria-label="Player pool carousel"
	tabindex="0"
	onpointerdown={handlePointerDown}
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onpointercancel={handlePointerUp}
	onwheel={handleWheel}
	onkeydown={(e) => {
		if (frozen) return;
		if (e.key === 'ArrowRight') snapTo(targetIndex + 1);
		else if (e.key === 'ArrowLeft') snapTo(targetIndex - 1);
	}}
>
	{#each visibleCards as card (card.key)}
		<button
			type="button"
			class="absolute cursor-pointer border-0 bg-transparent p-0"
			style="left:{card.left}px; top:{card.top}px; width:{card.size}px; height:{card.size}px; opacity:{card.opacity}; {card.isSelected
				? 'outline: 3px solid #FFFFFF; outline-offset: -3px;'
				: ''}"
			onclick={() => handleCardClick(card.rawIdx, card.player)}
		>
			<img
				src={getPlayerUrl(card.player.name)}
				alt={card.player.name}
				draggable="false"
				onerror={fallbackImg('/images/uni_placeholder.png')}
				class="size-full object-cover"
			/>
		</button>
	{/each}
</div>
<!-- end of markup -->
