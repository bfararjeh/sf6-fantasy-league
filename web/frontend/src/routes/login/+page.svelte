<script>
// @ts-nocheck
	import { goto, invalidateAll } from "$app/navigation";
	import { apiRequest } from "$lib/controllers/apiClient.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";

	let email = $state("");
	let password = $state("");
	let pending = $state(false);
	let statusText = $state("");
	let statusColor = $state("#FFD700");

	async function attemptLogin(e) {
		e?.preventDefault();
		if (pending) return;

		if (!email || !password) {
			statusText = "Please enter your login details.";
			statusColor = "#FFD700";
			return;
		}

		pending = true;
		statusText = "Logging in...";
		statusColor = "#555555";

		try {
			const res = await apiRequest("/api/auth/login", {
				method: "POST",
				body: { email, password },
			});

			statusText = `Login successful! Welcome back ${res.username}.`;
			statusColor = "#4ade00";
			SoundManager.play("login");

			setTimeout(async () => {
				email = "";
				password = "";
				statusText = "";
				await invalidateAll();
				await goto("/home");
			}, 1500);
		} catch (err) {
			SoundManager.play("error");
			statusText = `Login failed: ${err.message}`;
			statusColor = "#FFD700";
			pending = false;
		}
	}
</script>

<!-- markup -->
<div class="flex flex-col flex-1 min-h-0 justify-between py-4 px-4 overflow-y-auto">
	<div class="flex-1 flex items-center justify-center">
		<form
			onsubmit={attemptLogin}
			class="w-full max-w-[350px] flex flex-col gap-[15px] items-center"
		>
			<img
				src="/images/logo.png"
				alt="Fantasy SF6 Logo"
				class="w-[200px] h-[200px] sm:w-[300px] sm:h-[300px] object-contain select-none"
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

			<button
				type="button"
				onclick={() => {
					SoundManager.play("button");
					goto("/signup");
				}}
				class="bg-transparent border-0 text-[#007acc] text-[12px] hover:underline cursor-pointer"
			>
				New user?
			</button>

			<button
				type="submit"
				disabled={pending}
				class="w-full h-[40px] text-[14px] font-bold bg-[#4200ff] hover:bg-[#642bff] active:bg-[#3900d5] disabled:bg-[#444F9C] disabled:text-[#888888] text-white rounded-[6px] cursor-pointer transition-colors"
			>
				Login
			</button>

			<p
				class="min-h-[50px] text-[12px] text-center break-words w-full flex items-center justify-center"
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
