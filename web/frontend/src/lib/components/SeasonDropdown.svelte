<script>
	import SelectDropdown from './SelectDropdown.svelte';

	/**
	 * @type {{
	 *   seasons?: number[],
	 *   selectedSeason: number,
	 *   currentSeason: number,
	 *   onSelect: (season: number) => void,
	 * }}
	 */
	let { seasons = [], selectedSeason, currentSeason, onSelect } = $props();

	let options = $derived.by(() => {
		const list = seasons.length > 0 ? seasons : [currentSeason];
		return list.map((s) => ({
			value: String(s),
			label: `Season ${s}`,
			sublabel: s === currentSeason ? 'Current' : undefined,
		}));
	});
</script>

<SelectDropdown
	{options}
	value={String(selectedSeason)}
	placeholder="Season {selectedSeason}"
	ariaLabel="Select season"
	widthClass="w-full sm:w-44 lg:w-48"
	onSelect={(val) => {
		const num = Number(val);
		if (Number.isInteger(num) && num > 0) {
			onSelect(num);
		}
	}}
/>
