<script>
	import { tick } from 'svelte';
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

	/** @type {HTMLDivElement | null} */
	let dialogEl = $state(null);

	$effect(() => {
		if (!open) return;
		tick().then(() => {
			dialogEl?.focus();
		});
	});

	function dismiss() {
		SoundManager.play('button');
		if (showCancel) {
			onCancel();
		} else {
			onConfirm();
		}
	}
</script>

<!-- markup -->
<svelte:window
	onkeydown={(e) => {
		if (!open) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			dismiss();
		} else if (
			(e.key === 'Enter' || e.key === ' ') &&
			(!dialogEl || !dialogEl.contains(/** @type {Node | null} */ (e.target)))
		) {
			e.preventDefault();
		}
	}}
/>

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center"
		role="dialog"
		aria-modal="true"
		aria-label={title || 'Confirmation'}
	>
		<button
			type="button"
			aria-label="Close dialog"
			class="absolute inset-0 bg-black/60"
			onclick={dismiss}
		></button>
		<div
			bind:this={dialogEl}
			tabindex="-1"
			class="relative z-10 mx-4 flex w-full max-w-md flex-col gap-5 rounded-xl border border-white/20 bg-primary-bg p-6 text-white shadow-2xl focus:outline-none"
		>
			<h2 class="text-center text-lg font-bold">{title}</h2>
			<p class="text-center text-sm/relaxed">{message}</p>
			<div class="flex items-center justify-center gap-4">
				<button
					type="button"
					class="btn-a min-w-25"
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
						class="btn-e min-w-25"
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
