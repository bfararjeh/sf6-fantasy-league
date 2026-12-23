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
</script>

<!-- markup -->
<div class="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-4 py-4">
	<div class="flex flex-1 items-center justify-center">
		<form
			onsubmit={attemptLogin}
			class="flex w-full max-w-[350px] flex-col items-center gap-[15px]"
		>
			<img
				src="/images/logo.png"
				alt="Fantasy SF6 Logo"
				class="h-[200px] w-[200px] object-contain select-none sm:h-[300px] sm:w-[300px]"
			/>

			<input
				type="email"
				placeholder="Email"
				bind:value={email}
				disabled={pending}
				class="sf-input h-[30px] w-full"
			/>

			<input
				type="password"
				placeholder="Password"
				bind:value={password}
				disabled={pending}
				class="sf-input h-[30px] w-full"
			/>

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
				type="submit"
				disabled={pending}
				class="h-[40px] w-full cursor-pointer rounded-[6px] bg-[#4200ff] text-[14px] font-bold text-white transition-colors hover:bg-[#642bff] active:bg-[#3900d5] disabled:bg-[#444F9C] disabled:text-[#888888]"
			>
				Login
			</button>

			<p
				class="flex min-h-[50px] w-full items-center justify-center text-center text-[12px] break-words"
				style="color: {statusColor};"
			>
				{statusText}
			</p>
		</form>
	</div>

	<div class="text-center text-[12px] text-[#888888]">© 2026 Fararjeh, All rights reserved.</div>
</div>
<!-- end of markup -->
