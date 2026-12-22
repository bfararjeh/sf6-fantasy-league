<script>
// @ts-nocheck
	import { CREDITS_BIOS } from "$lib/data/texts.js";
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";

	let selected = $state("fararjeh");
</script>

<!-- markup -->
{#if sessionStore.creditsOpen}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
		role="dialog"
		aria-modal="true"
		onclick={(e) => {
			if (e.target === e.currentTarget) {
				SoundManager.play("button");
				sessionStore.creditsOpen = false;
			}
		}}
	>
		<div class="bg-primary-bg border border-[#353f8f] rounded-[8px] w-[800px] max-w-[92vw] min-h-[600px] px-[30px] py-[20px] shadow-2xl flex flex-col justify-between gap-5">
			<div class="flex items-center justify-between">
				<span class="w-8"></span>
				<h2 class="text-[28px] font-bold text-white text-center">Credits</h2>
				<button
					type="button"
					class="text-[#AAAAAA] hover:text-white text-[18px] font-bold w-8 h-8 cursor-pointer"
					onclick={() => {
						SoundManager.play("button");
						sessionStore.creditsOpen = false;
					}}
				>
					✕
				</button>
			</div>

			<div class="flex items-center justify-center gap-10">
				<button
					type="button"
					class="flex flex-col items-center gap-1.5 cursor-pointer bg-transparent"
					onclick={() => {
						selected = "fararjeh";
						SoundManager.play("button");
					}}
				>
					<div class="p-5">
						<img
							src="/images/fararjeh.png"
							alt="Fararjeh"
							class="w-[180px] h-[180px] object-contain transition-all"
							style={selected === "fararjeh"
								? "filter: drop-shadow(0 0 18px rgba(123, 156, 255, 0.86));"
								: ""}
						/>
					</div>
					<span class="text-[18px] text-[#aaa]">Fararjeh - Developer</span>
				</button>

				<button
					type="button"
					class="flex flex-col items-center gap-1.5 cursor-pointer bg-transparent"
					onclick={() => {
						selected = "nabil";
						SoundManager.play("button");
					}}
				>
					<div class="p-5">
						<img
							src="/images/nabil.png"
							alt="Nabil"
							class="w-[180px] h-[180px] object-contain transition-all"
							style={selected === "nabil"
								? "filter: drop-shadow(0 0 18px rgba(123, 156, 255, 0.86));"
								: ""}
						/>
					</div>
					<span class="text-[18px] text-[#aaa]">Nabil - Chief Creative Officer</span>
				</button>
			</div>

			<div class="flex-1 flex items-center justify-center px-4">
				<p class="text-[14px] text-white text-center leading-relaxed">
					{CREDITS_BIOS[selected]}
				</p>
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
