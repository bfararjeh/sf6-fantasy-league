<script>
	import { goto } from '$app/navigation';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let username = $state('');
	let email = $state('');
	let password = $state('');
	let passwordVerify = $state('');
	let pending = $state(false);
	let statusText = $state('');
	let statusTone = $state(/** @type {'err' | 'warn' | 'muted' | 'ok'} */ ('err'));

	/**
	 * @param {SubmitEvent} [e]
	 */
	async function attemptSignup(e) {
		e?.preventDefault();
		if (pending) return;

		if (password !== passwordVerify) {
			SoundManager.play('error');
			statusText = 'Passwords must match!';
			statusTone = 'err';
			return;
		}

		pending = true;
		statusText = 'Creating user...';
		statusTone = 'muted';

		try {
			const res = await apiRequest('/api/auth/signup', {
				method: 'POST',
				body: {
					email,
					password,
					manager_name: username,
				},
			});

			if (res.success) {
				statusText = 'Signup successful! You may return to the login page.';
				statusTone = 'ok';
				SoundManager.play('success');
			} else {
				throw new Error('Unable to create user.');
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			statusText = `Signup failed: ${msg}`;
			statusTone = 'warn';
			pending = false;
			SoundManager.play('error');
		}
	}
</script>

<!-- markup -->
<div class="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto p-4">
	<div class="flex flex-1 flex-col items-center justify-center gap-5">
		<img
			src="/images/logo.png"
			alt="Fantasy SF6 Logo"
			class="size-30 object-contain select-none sm:size-37.5"
		/>

		<form onsubmit={attemptSignup} class="flex w-full max-w-80 flex-col items-center gap-3.75">
			<p class="flex min-h-21.25 flex-col justify-center gap-3 text-center text-sm/snug">
				<span>
					Username must be 2-16 characters (letters, numbers, hyphens, underscores, apostrophes).
				</span>
				<span>Password must be at least 8 characters long.</span>
			</p>

			<input
				type="text"
				placeholder="Username"
				bind:value={username}
				disabled={pending}
				class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
			/>

			<input
				type="email"
				placeholder="Email"
				bind:value={email}
				disabled={pending}
				class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
			/>

			<input
				type="password"
				placeholder="Password"
				bind:value={password}
				disabled={pending}
				class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
			/>

			<input
				type="password"
				placeholder="Re-enter password"
				bind:value={passwordVerify}
				disabled={pending}
				class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
			/>

			<button
				type="button"
				onclick={() => {
					SoundManager.play('button');
					goto('/login');
				}}
				class="cursor-pointer text-xs text-white/70 transition-colors hover:text-white hover:underline"
			>
				Return to login page
			</button>

			<button type="submit" disabled={pending} class="btn-a w-full py-2.5"> Sign Up </button>

			<p
				class="flex min-h-16 w-full items-center justify-center text-center text-xs wrap-break-word {statusTone ===
				'ok'
					? 'text-gain'
					: statusTone === 'muted'
						? 'text-white/50'
						: statusTone === 'err'
							? 'text-forfeit'
							: 'text-highlight'}"
			>
				{statusText}
			</p>
		</form>
	</div>

	<div class="text-center text-xs text-white/40">© 2026 Fararjeh, All rights reserved.</div>
</div>
<!-- end of markup -->
