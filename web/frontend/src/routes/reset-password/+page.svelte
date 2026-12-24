<script>
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let accessToken = $state('');
	let tokenHash = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let pending = $state(false);
	let done = $state(false);
	let statusText = $state('');
	let statusColor = $state('#FFD700');

	/** @type {ReturnType<typeof setTimeout> | null} */
	let redirectTimer = null;

	onMount(() => {
		const searchParams = new URLSearchParams(window.location.search);
		const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
		const hashParams = new URLSearchParams(hashRaw);

		const errDesc =
			hashParams.get('error_description') ||
			hashParams.get('error') ||
			searchParams.get('error_description') ||
			searchParams.get('error') ||
			'';
		if (errDesc) {
			statusText = errDesc.replace(/\+/g, ' ');
			statusColor = '#FFD700';
			window.history.replaceState({}, '', window.location.pathname);
			return () => {
				if (redirectTimer) clearTimeout(redirectTimer);
			};
		}

		const tok = hashParams.get('access_token') || '';
		const tHash = searchParams.get('token_hash') || '';
		const pkceCode = searchParams.get('code') || '';
		const type = hashParams.get('type') || searchParams.get('type') || '';

		if (tok && (!type || type === 'recovery')) {
			accessToken = tok;
			window.history.replaceState({}, '', window.location.pathname);
		} else if (tHash && (!type || type === 'recovery')) {
			tokenHash = tHash;
			window.history.replaceState({}, '', window.location.pathname);
		} else if (pkceCode) {
			window.history.replaceState({}, '', window.location.pathname);
			statusText =
				'This PKCE password reset link (?code=) cannot be verified here. Please request a new reset link from Login.';
			statusColor = '#FFD700';
		} else {
			statusText = 'Invalid or missing password reset token. Request a new link from Login.';
			statusColor = '#FFD700';
		}

		return () => {
			if (redirectTimer) clearTimeout(redirectTimer);
		};
	});

	/** @param {SubmitEvent} [e] */
	async function submitReset(e) {
		e?.preventDefault();
		if (pending || done) return;

		if (!accessToken && !tokenHash) {
			statusText = 'Missing recovery token. Please request a new reset email.';
			statusColor = '#FFD700';
			return;
		}
		if (newPassword.length < 8) {
			statusText = 'Password must be at least 8 characters.';
			statusColor = '#FFD700';
			return;
		}
		if (newPassword !== confirmPassword) {
			statusText = 'Passwords do not match.';
			statusColor = '#FFD700';
			return;
		}

		pending = true;
		statusText = 'Updating password...';
		statusColor = '#555555';

		try {
			await apiRequest('/api/auth/reset-password', {
				method: 'POST',
				body: {
					access_token: accessToken || null,
					token_hash: tokenHash || null,
					new_password: newPassword,
				},
			});
			sessionStore.clear();
			done = true;
			newPassword = '';
			confirmPassword = '';
			SoundManager.play('success');
			statusText = 'Password updated! Redirecting to login...';
			statusColor = '#4ade00';
			redirectTimer = setTimeout(() => {
				goto('/login');
			}, 1500);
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
		<form onsubmit={submitReset} class="flex w-full max-w-87.5 flex-col items-center gap-3.75">
			<img
				src="/images/logo.png"
				alt="Fantasy SF6 Logo"
				class="size-45 object-contain select-none sm:size-60"
			/>

			<h1 class="text-[20px] font-bold text-white">Reset Password</h1>

			<input
				type="password"
				placeholder="New Password (min 8 chars)"
				bind:value={newPassword}
				disabled={pending || done}
				class="sf-input h-8 w-full"
			/>

			<input
				type="password"
				placeholder="Confirm New Password"
				bind:value={confirmPassword}
				disabled={pending || done}
				class="sf-input h-8 w-full"
			/>

			<button
				type="submit"
				disabled={pending || done || (!accessToken && !tokenHash)}
				class="h-10 w-full cursor-pointer rounded-md bg-btn-primary text-[14px] font-bold text-white transition-colors hover:bg-btn-primary-hover disabled:bg-[#444F9C] disabled:text-[#888888]"
			>
				{pending ? 'Updating...' : 'Set New Password'}
			</button>

			<button
				type="button"
				onclick={() => {
					SoundManager.play('button');
					goto('/login');
				}}
				class="cursor-pointer border-0 bg-transparent text-[12px] text-[#007acc] hover:underline"
			>
				Back to Login
			</button>

			<p
				class="flex min-h-12 w-full items-center justify-center text-center text-[12px] wrap-break-word"
				style="color: {statusColor};"
			>
				{statusText}
			</p>
		</form>
	</div>

	<div class="text-center text-[12px] text-[#888888]">© 2026 Fararjeh, All rights reserved.</div>
</div>
<!-- end of markup -->
