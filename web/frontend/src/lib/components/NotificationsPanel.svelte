<script>
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/**
	 * @type {{
	 *   variant?: 'desktop' | 'mobile',
	 *   open?: boolean,
	 *   notifications?: import('$lib/types.js').HomeNotification[],
	 *   onClose?: () => void
	 * }}
	 */
	let { variant = 'desktop', open = false, notifications = [], onClose = () => {} } = $props();

	/**
	 * @param {import('$lib/types.js').HomeNotification['kind']} kind
	 * @returns {string}
	 */
	function kindTextClass(kind) {
		if (kind === 'draft_turn') return 'text-highlight';
		if (kind === 'trade_request') return 'text-gain';
		return 'text-white';
	}
</script>

{#snippet notificationBody()}
	{#if notifications.length > 0}
		<div class="flex flex-col divide-y divide-white/10">
			{#each notifications as item (item.id)}
				<a
					href={item.href}
					onclick={() => {
						SoundManager.play('loaded');
						onClose();
					}}
					class="flex items-center justify-between gap-3 py-2.5 transition-colors hover:text-highlight"
				>
					<div class="min-w-0">
						<p class="truncate text-sm font-bold {kindTextClass(item.kind)}" title={item.title}>
							{item.title}
						</p>
						<p class="truncate text-xs text-white/70" title={item.detail}>{item.detail}</p>
					</div>
					<img src="/icons/chevron_right.svg" alt="" class="size-4 shrink-0 opacity-40" />
				</a>
			{/each}
		</div>
	{:else}
		<p class="py-4 text-center text-sm text-white/50">No pending actions.</p>
	{/if}
{/snippet}

<!-- markup -->
{#if variant === 'desktop'}
	<div class="relative hidden w-80 shrink-0 lg:block 2xl:w-96">
		<div class="absolute inset-0 flex flex-col px-4">
			<div class="flex items-center justify-center gap-2 border-b border-white/10 pb-3">
				<h2 class="text-lg/none font-bold">Notifications</h2>
				{#if notifications.length > 0}
					<span
						class="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-badge-red px-1.5 text-xs/none font-bold"
					>
						{notifications.length}
					</span>
				{/if}
			</div>

			<div
				class="flex flex-1 flex-col overflow-y-auto pr-3 {notifications.length === 0
					? 'justify-center'
					: ''}"
			>
				{@render notificationBody()}
			</div>
		</div>
	</div>
{:else}
	<div
		class="absolute inset-0 z-40 overscroll-contain lg:hidden {open ? '' : 'hidden'}"
		aria-hidden={!open}
	>
		<button
			type="button"
			aria-label="Close notifications"
			class="absolute inset-0 touch-none bg-black/50"
			onclick={onClose}
		></button>
		<div
			class="relative z-10 flex max-h-full flex-col gap-2 overflow-y-auto border-b border-white/20 bg-primary-bg p-4 shadow-xl"
		>
			<div class="flex items-center justify-between border-b border-white/10 pb-2">
				<span class="text-sm/none font-bold">Notifications</span>
				{#if notifications.length > 0}
					<span
						class="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-badge-red px-1.5 text-xs/none font-bold"
					>
						{notifications.length}
					</span>
				{/if}
			</div>

			{@render notificationBody()}
		</div>
	</div>
{/if}
<!-- end of markup -->
