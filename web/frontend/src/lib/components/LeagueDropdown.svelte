<script>
	import SelectDropdown from './SelectDropdown.svelte';

	/**
	 * @type {{
	 *   leagues?: import('$lib/types.js').LeagueSummary[],
	 *   currentLeagueId?: string | null,
	 *   onSelect: (leagueId: string) => void,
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
/>
