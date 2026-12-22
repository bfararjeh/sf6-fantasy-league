<script>
// @ts-nocheck
	import { getPlayerUrl } from "$lib/utils/misc.js";

	let {
		players = [],
		selected = null,
		onSelect = () => {},
		onHover = () => {},
	} = $props();

	let containerEl = $state(null);
	let containerW = $state(700);
	let currentIndex = $state(0);
	let targetIndex = $state(0);
	let dragStartX = $state(null);
	let dragDelta = $state(0);
	let animId = null;

	let frozen = $derived(selected !== null);
	let visibleSlots = $derived(containerW < 480 ? 3 : containerW < 720 ? 5 : 7);
	let halfSlots = $derived(Math.floor(visibleSlots / 2));
	let cardW = $derived(Math.max(80, Math.floor(containerW / visibleSlots)));
	let wrapping = $derived(players.length > visibleSlots);

	// reset when player list changes (e.g. search filter)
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
		if (!containerEl || typeof ResizeObserver === "undefined") return;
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

	function getPlayerAt(i) {
		const n = players.length;
		if (n === 0) return null;
		if (n <= visibleSlots) {
			return i < 0 || i >= n ? null : players[i];
		}
		return players[((i % n) + n) % n];
	}

	function handlePointerDown(e) {
		if (frozen) return;
		dragStartX = e.clientX;
		dragDelta = 0;
	}

	function handlePointerMove(e) {
		if (frozen || dragStartX === null) return;
		dragDelta = e.clientX - dragStartX;
		currentIndex = targetIndex - dragDelta / cardW;
	}

	function handlePointerUp(e) {
		if (frozen || dragStartX === null) return;
		if (Math.abs(dragDelta) >= 8) {
			snapTo(Math.round(currentIndex));
		}
		dragStartX = null;
		dragDelta = 0;
	}

	function handleWheel(e) {
		if (frozen) return;
		e.preventDefault();
		if (e.deltaY > 0 || e.deltaX > 0) {
			snapTo(targetIndex + 1);
		} else {
			snapTo(targetIndex - 1);
		}
	}

	function handleCardClick(rawIdx, player) {
		if (frozen) {
			if (selected && player.name === selected.name) {
				onSelect(player);
			}
			return;
		}
		const n = players.length;
		const resolved = n > visibleSlots ? ((rawIdx % n) + n) % n : rawIdx;
		snapTo(resolved);
		setTimeout(() => onSelect(player), 180);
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
	class="relative w-full h-[140px] select-none cursor-pointer overflow-hidden touch-pan-y"
	onpointerdown={handlePointerDown}
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onpointercancel={handlePointerUp}
	onwheel={handleWheel}
>
	{#each visibleCards as card (card.key)}
		<button
			type="button"
			class="absolute p-0 bg-transparent cursor-pointer border-0"
			style="left:{card.left}px; top:{card.top}px; width:{card.size}px; height:{card.size}px; opacity:{card.opacity}; {card.isSelected ? 'outline: 3px solid #FFFFFF; outline-offset: -3px;' : ''}"
			onclick={() => handleCardClick(card.rawIdx, card.player)}
		>
			<img
				src={getPlayerUrl(card.player.name)}
				alt={card.player.name}
				draggable="false"
				onerror={(e) => {
					e.currentTarget.src = "/images/uni_placeholder.png";
				}}
				class="w-full h-full object-cover"
			/>
		</button>
	{/each}
</div>
<!-- end of markup -->
