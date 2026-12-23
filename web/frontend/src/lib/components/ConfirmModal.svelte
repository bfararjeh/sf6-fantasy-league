<script>
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/**
	 * @type {{
	 *   open?: boolean,
	 *   title?: string,
	 *   message?: string,
	 *   confirmText?: string,
	 *   cancelText?: string,
	 *   showCancel?: boolean,
	 *   onConfirm?: () => void | Promise<void>,
	 *   onCancel?: () => void,
	 * }}
	 */
	let {
		open = false,
		title = '',
		message = '',
		confirmText = 'Confirm',
		cancelText = 'Cancel',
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
		<div
			class="flex w-[420px] max-w-[90vw] flex-col gap-5 rounded-[8px] border border-[#353f8f] bg-primary-bg p-6 text-white shadow-2xl"
		>
			<h2 class="text-center text-[18px] font-bold">{title}</h2>
			<p class="text-center text-[14px] leading-relaxed">{message}</p>
			<div class="flex items-center justify-center gap-4">
				<button
					type="button"
					class="btn-a min-w-[100px]"
					onclick={() => {
						SoundManager.play('button');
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
							SoundManager.play('button');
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
