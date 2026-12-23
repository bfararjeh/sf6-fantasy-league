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
	let statusColor = $state('#cc0000');

	/**
	 * @param {SubmitEvent} [e]
	 */
	async function attemptSignup(e) {
		e?.preventDefault();
		if (pending) return;

		if (password !== passwordVerify) {
			SoundManager.play('error');
			statusText = 'Passwords must match!';
			statusColor = '#cc0000';
			return;
		}

		pending = true;
		statusText = 'Creating user...';
		statusColor = '#555555';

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
				statusColor = '#4ade00';
				SoundManager.play('success');
			} else {
				throw new Error('Unable to create user.');
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			statusText = `Signup failed: ${msg}`;
			statusColor = '#ffd500';
			pending = false;
			SoundManager.play('error');
		}
	}
</script>

<!-- markup -->
<div class="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-4 py-4">
	<div class="flex flex-1 flex-col items-center justify-center gap-5">
		<img
			src="/images/logo.png"
			alt="Fantasy SF6 Logo"
			class="h-[120px] w-[120px] object-contain select-none sm:h-[150px] sm:w-[150px]"
		/>

		<form
			onsubmit={attemptSignup}
			class="flex w-full max-w-[320px] flex-col items-center gap-[15px]"
		>
			<p
				class="flex min-h-[85px] flex-col justify-center gap-3 text-center text-[14px] leading-snug"
			>
				<span>Username must be 2-16 characters, letters, numbers, and underscores only.</span>
				<span>Password must be at least 8 characters long.</span>
			</p>

			<input
				type="text"
				placeholder="Username"
				bind:value={username}
				disabled={pending}
				class="sf-input h-[30px] w-full"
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

			<input
				type="password"
				placeholder="Re-enter password"
				bind:value={passwordVerify}
				disabled={pending}
				class="sf-input h-[30px] w-full"
			/>

			<button
				type="button"
				onclick={() => {
					SoundManager.play('button');
					goto('/login');
				}}
				class="cursor-pointer border-0 bg-transparent text-[12px] text-[#007acc] hover:underline"
			>
				Return to login page
			</button>

			<button
				type="submit"
				disabled={pending}
				class="h-[40px] w-full cursor-pointer rounded-[6px] bg-[#4200ff] text-[14px] font-bold text-white transition-colors hover:bg-[#642bff] active:bg-[#3900d5] disabled:bg-[#444F9C] disabled:text-[#888888]"
			>
				Sign Up
			</button>

			<p
				class="flex min-h-[80px] w-full items-center justify-center text-center text-[12px] break-words"
				style="color: {statusColor};"
			>
				{statusText}
			</p>
		</form>
	</div>

	<div class="text-center text-[12px] text-[#888888]">© 2026 Fararjeh, All rights reserved.</div>
</div>
<!-- end of markup -->
