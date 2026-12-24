<script>
	import { goto, invalidateAll } from '$app/navigation';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let email = $state('');
	let password = $state('');
	let pending = $state(false);
	let statusText = $state('');
	let statusColor = $state('#FFD700');

	/**
	 * @param {SubmitEvent} [e]
	 */
	async function attemptLogin(e) {
		e?.preventDefault();
		if (pending) return;

		if (!email || !password) {
			statusText = 'Please enter your login details.';
			statusColor = '#FFD700';
			return;
		}

		pending = true;
		statusText = 'Logging in...';
		statusColor = '#555555';

		try {
			const res = await apiRequest('/api/auth/login', {
				method: 'POST',
				body: { email, password },
			});

			statusText = `Login successful! Welcome back ${res.username}.`;
			statusColor = '#4ade00';
			SoundManager.play('login');

			setTimeout(async () => {
				email = '';
				password = '';
				statusText = '';
				await invalidateAll();
				await goto('/home');
			}, 1500);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			SoundManager.play('error');
			statusText = `Login failed: ${msg}`;
			statusColor = '#FFD700';
			pending = false;
		}
	}

	async function requestPasswordReset() {
		if (pending) return;
		const trimmed = email.trim();
		if (!trimmed) {
			SoundManager.play('error');
			statusText = 'Enter your email above to reset your password.';
			statusColor = '#FFD700';
			return;
		}

		pending = true;
		statusText = 'Sending reset email...';
		statusColor = '#555555';
		try {
			await apiRequest('/api/auth/forgot-password', {
				method: 'POST',
				body: { email: trimmed, redirect_to: `${window.location.origin}/login` },
			});
			SoundManager.play('success');
			statusText = 'Password reset link sent! Check your email.';
			statusColor = '#4ade00';
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			SoundManager.play('error');
			statusText = `Reset failed: ${msg}`;
			statusColor = '#FFD700';
		} finally {
			pending = false;
		}
	}
</script>

<!-- markup -->
<div class="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto p-4">
	<div class="flex flex-1 items-center justify-center">
		<form onsubmit={attemptLogin} class="flex w-full max-w-87.5 flex-col items-center gap-3.75">
			<img
				src="/images/logo.png"
				alt="Fantasy SF6 Logo"
				class="size-50 object-contain select-none sm:size-75"
			/>

			<input
				type="email"
				placeholder="Email"
				bind:value={email}
				disabled={pending}
				class="sf-input h-7.5 w-full"
			/>

			<input
				type="password"
				placeholder="Password"
				bind:value={password}
				disabled={pending}
				class="sf-input h-7.5 w-full"
			/>

			<div class="flex w-full items-center justify-between">
				<button
					type="button"
					onclick={() => {
						SoundManager.play('button');
						goto('/signup');
					}}
					class="cursor-pointer border-0 bg-transparent text-[12px] text-[#007acc] hover:underline"
				>
					New user?
				</button>

				<button
					type="button"
					disabled={pending}
					onclick={requestPasswordReset}
					class="cursor-pointer border-0 bg-transparent text-[12px] text-[#007acc] hover:underline disabled:opacity-50"
				>
					Forgot password?
				</button>
			</div>

			<button
				type="submit"
				disabled={pending}
				class="h-10 w-full cursor-pointer rounded-md bg-btn-primary text-[14px] font-bold text-white transition-colors hover:bg-btn-primary-hover active:bg-[#3900d5] disabled:bg-[#444F9C] disabled:text-[#888888]"
			>
				Login
			</button>

			<p
				class="flex min-h-12.5 w-full items-center justify-center text-center text-[12px] wrap-break-word"
				style="color: {statusColor};"
			>
				{statusText}
			</p>
		</form>
	</div>

	<div class="text-center text-[12px] text-[#888888]">© 2026 Fararjeh, All rights reserved.</div>
</div>
<!-- end of markup -->
