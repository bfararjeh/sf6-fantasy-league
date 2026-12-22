<script>
// @ts-nocheck
	import { SoundManager } from "$lib/controllers/soundManager.js";

	let {
		open = false,
		title = "",
		message = "",
		confirmText = "Confirm",
		cancelText = "Cancel",
		showCancel = true,
		onConfirm = () => {},
		onCancel = () => {},
	} = $props();
</script>

<!-- markup -->
{#if open}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
		role="dialog"
		aria-modal="true"
	>
		<div class="bg-primary-bg border border-[#353f8f] rounded-[8px] p-6 w-[420px] max-w-[90vw] shadow-2xl flex flex-col gap-5 text-white">
			<h2 class="text-[18px] font-bold text-center">{title}</h2>
			<p class="text-[14px] text-center leading-relaxed">{message}</p>
			<div class="flex items-center justify-center gap-4">
				<button
					type="button"
					class="btn-a min-w-[100px]"
					onclick={() => {
						SoundManager.play("button");
						onConfirm();
					}}
				>
					{confirmText}
				</button>
				{#if showCancel}
					<button
						type="button"
						class="btn-e min-w-[100px]"
						onclick={() => {
							SoundManager.play("button");
							onCancel();
						}}
					>
						{cancelText}
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
