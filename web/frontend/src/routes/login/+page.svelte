<script>
	import { goto } from '$app/navigation';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let email = $state('');
	let password = $state('');
	let pending = $state(false);
	let statusText = $state('');
	let statusTone = $state(/** @type {'warn' | 'muted' | 'ok'} */ ('warn'));
	/** @type {ReturnType<typeof setTimeout> | null} */
	let redirectTimer = null;

	$effect(() => {
		return () => {
			if (redirectTimer) {
				clearTimeout(redirectTimer);
				redirectTimer = null;
			}
		};
	});

	/**
	 * @param {SubmitEvent} [e]
	 */
	async function attemptLogin(e) {
		e?.preventDefault();
		if (pending) return;

		if (!email || !password) {
			statusText = 'Please enter your login details.';
			statusTone = 'warn';
			return;
		}

		pending = true;
		statusText = 'Logging in...';
		statusTone = 'muted';

		try {
			const res = await apiRequest('/api/auth/login', {
				method: 'POST',
				body: { email, password },
			});

			statusText = `Login successful! Welcome back ${res.username}.`;
			statusTone = 'ok';
			SoundManager.play('login');

			redirectTimer = setTimeout(async () => {
				redirectTimer = null;
				try {
					await goto('/home', { invalidateAll: true });
					if (typeof window !== 'undefined' && window.location.pathname === '/login') {
						statusText = 'Session could not be established. Please try again.';
						statusTone = 'warn';
					} else {
						email = '';
						password = '';
						statusText = '';
					}
				} catch {
					statusText = 'Login succeeded, but navigation failed. Please try again.';
					statusTone = 'warn';
				} finally {
					pending = false;
				}
			}, 1500);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			SoundManager.play('error');
			statusText = `Login failed: ${msg}`;
			statusTone = 'warn';
			pending = false;
		}
	}

	async function forgotPassword() {
		if (pending) return;
		const trimmed = email.trim();
		if (!trimmed) {
			SoundManager.play('error');
			statusText = 'Please enter the email associated with your account.';
			statusTone = 'warn';
			return;
		}
		pending = true;
		statusText = 'Sending password reset email...';
		statusTone = 'muted';
		try {
			await apiRequest('/api/auth/forgot-password', {
				method: 'POST',
				body: { email: trimmed },
			});
			SoundManager.play('success');
			statusText = 'An email has been sent to reset your password. Please check your spam too!';
			statusTone = 'ok';
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			SoundManager.play('error');
			statusText = `Reset request failed: ${msg}`;
			statusTone = 'warn';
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
				class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
			/>

			<input
				type="password"
				placeholder="Password"
				bind:value={password}
				disabled={pending}
				class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
			/>

			<div class="flex w-full items-center justify-between">
				<button
					type="button"
					onclick={() => {
						SoundManager.play('button');
						goto('/signup');
					}}
					class="cursor-pointer text-xs text-white/70 transition-colors hover:text-white hover:underline disabled:opacity-50"
				>
					New user?
				</button>
				<button
					type="button"
					disabled={pending}
					onclick={forgotPassword}
					class="cursor-pointer text-xs text-white/70 transition-colors hover:text-white hover:underline disabled:opacity-50"
				>
					Forgot password?
				</button>
			</div>

			<button type="submit" disabled={pending} class="btn-a w-full py-2.5"> Login </button>

			<a
				href="/home"
				onclick={() => SoundManager.play('button')}
				class="text-xs text-white/50 transition-colors hover:text-white hover:underline"
			>
				Continue as guest
			</a>

			<p
				class="flex min-h-12 w-full items-center justify-center text-center text-xs wrap-break-word {statusTone ===
				'ok'
					? 'text-gain'
					: statusTone === 'muted'
						? 'text-white/50'
						: 'text-highlight'}"
			>
				{statusText}
			</p>
		</form>
	</div>

	<div class="text-center text-xs text-white/40">© 2026 Fararjeh, All rights reserved.</div>
</div>
<!-- end of markup -->
