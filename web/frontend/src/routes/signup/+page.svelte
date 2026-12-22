<script>
// @ts-nocheck
	import { goto } from "$app/navigation";
	import { apiRequest } from "$lib/controllers/apiClient.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";

	let username = $state("");
	let email = $state("");
	let password = $state("");
	let passwordVerify = $state("");
	let pending = $state(false);
	let statusText = $state("");
	let statusColor = $state("#cc0000");

	async function attemptSignup(e) {
		e?.preventDefault();
		if (pending) return;

		if (password !== passwordVerify) {
			SoundManager.play("error");
			statusText = "Passwords must match!";
			statusColor = "#cc0000";
			return;
		}

		pending = true;
		statusText = "Creating user...";
		statusColor = "#555555";

		try {
			const res = await apiRequest("/api/auth/signup", {
				method: "POST",
				body: {
					email,
					password,
					manager_name: username,
				},
			});

			if (res.success) {
				statusText = "Signup successful! You may return to the login page.";
				statusColor = "#4ade00";
				SoundManager.play("success");
			} else {
				throw new Error("Unable to create user.");
			}
		} catch (err) {
			statusText = `Signup failed: ${err.message}`;
			statusColor = "#ffd500";
			pending = false;
			SoundManager.play("error");
		}
	}
</script>

<!-- markup -->
<div class="flex flex-col flex-1 min-h-0 justify-between py-4 px-4 overflow-y-auto">
	<div class="flex-1 flex flex-col items-center justify-center gap-5">
		<img
			src="/images/logo.png"
			alt="Fantasy SF6 Logo"
			class="w-[120px] h-[120px] sm:w-[150px] sm:h-[150px] object-contain select-none"
		/>

		<form
			onsubmit={attemptSignup}
			class="w-full max-w-[320px] flex flex-col gap-[15px] items-center"
		>
			<p class="text-center text-[14px] leading-snug min-h-[85px] flex flex-col justify-center gap-3">
				<span>Username must be 2-16 characters, letters, numbers, and underscores only.</span>
				<span>Password must be at least 8 characters long.</span>
			</p>

			<input
				type="text"
				placeholder="Username"
				bind:value={username}
				disabled={pending}
				class="sf-input w-full h-[30px]"
			/>

			<input
				type="email"
				placeholder="Email"
				bind:value={email}
				disabled={pending}
				class="sf-input w-full h-[30px]"
			/>

			<input
				type="password"
				placeholder="Password"
				bind:value={password}
				disabled={pending}
				class="sf-input w-full h-[30px]"
			/>

			<input
				type="password"
				placeholder="Re-enter password"
				bind:value={passwordVerify}
				disabled={pending}
				class="sf-input w-full h-[30px]"
			/>

			<button
				type="button"
				onclick={() => {
					SoundManager.play("button");
					goto("/login");
				}}
				class="bg-transparent border-0 text-[#007acc] text-[12px] hover:underline cursor-pointer"
			>
				Return to login page
			</button>

			<button
				type="submit"
				disabled={pending}
				class="w-full h-[40px] text-[14px] font-bold bg-[#4200ff] hover:bg-[#642bff] active:bg-[#3900d5] disabled:bg-[#444F9C] disabled:text-[#888888] text-white rounded-[6px] cursor-pointer transition-colors"
			>
				Sign Up
			</button>

			<p
				class="min-h-[80px] text-[12px] text-center break-words w-full flex items-center justify-center"
				style="color: {statusColor};"
			>
				{statusText}
			</p>
		</form>
	</div>

	<div class="text-[12px] text-[#888888] text-center">
		© 2026 Fararjeh, All rights reserved.
	</div>
</div>
<!-- end of markup -->
