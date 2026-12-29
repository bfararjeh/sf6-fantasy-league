<script>
	import SelectDropdown from '$lib/components/SelectDropdown.svelte';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/**
	 * @type {{
	 *   leagues?: import('$lib/types.js').LeagueSummary[],
	 *   currentLeagueId?: string | null,
	 *   onSelect: (leagueId: string) => void
	 * }}
	 */
	let { leagues = [], currentLeagueId = null, onSelect } = $props();

	let options = $derived(
		leagues.map((item) => ({
			value: item.league_id,
			label: item.league_name,
			sublabel: !item.draft_complete ? (item.locked ? 'Draft' : 'Pre-Draft') : undefined,
		})),
	);
</script>

<SelectDropdown
	{options}
	value={currentLeagueId}
	placeholder="Select league"
	ariaLabel="Switch league"
	{onSelect}
>
	{#snippet footer(close)}
		<a
			href="/league/new"
			onclick={() => {
				SoundManager.play('button');
				close();
			}}
			class="flex items-center rounded-md px-3 py-2 text-sm font-bold text-highlight transition-colors hover:bg-base"
		>
			New League
		</a>
	{/snippet}
</SelectDropdown>
