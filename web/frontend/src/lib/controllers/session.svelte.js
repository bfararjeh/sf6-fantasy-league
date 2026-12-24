import { SoundManager } from '$lib/controllers/soundManager.js';

const VERSION = '2.0.0';
const SEASON = 13;

/** @type {ReturnType<typeof setTimeout> | null} */
let statusTimer = null;

class SessionStore {
	/** @type {string | null} */
	user = $state(null);
	/** @type {string | null} */
	userId = $state(null);
	/** @type {string | null} */
	accessToken = $state(null);
	/** @type {import('$lib/types.js').LeagueSummary[]} */
	leagues = $state([]);
	/** @type {string | null} */
	activeLeagueId = $state(null);
	version = VERSION;
	season = $state(SEASON);

	/** @type {import('$lib/types.js').SystemState} */
	systemState = $state({
		banner_message: null,
		season: SEASON,
		version: VERSION,
		updated_at: null,
	});

	avatarVersion = $state(0);

	// header & modal state
	showRefreshButton = $state(false);
	/** @type {(() => Promise<void>) | null} */
	refreshHandler = $state(null);
	refreshPending = $state(false);
	/** @type {string | null} */
	activeHelpKey = $state(null);

	settingsOpen = $state(false);
	creditsOpen = $state(false);
	helpOpen = $state(false);

	// view status bar (0 = info white, 1 = success green, 2 = error gold)
	statusMessage = $state('');
	statusCode = $state(0);

	// bluescreen crash state
	/** @type {string | null} */
	crashError = $state(null);

	/**
	 * @param {import('$lib/types.js').Session | null} session
	 * @param {import('$lib/types.js').SystemState | null} [systemState]
	 */
	setSession(session, systemState = null) {
		this.user = session?.username ?? null;
		this.userId = session?.user_id ?? null;
		this.accessToken = session?.access_token ?? null;
		if (systemState) {
			this.systemState = systemState;
			if (typeof systemState.season === 'number') {
				this.season = systemState.season;
			}
		}
	}

	/**
	 * @param {import('$lib/types.js').LeagueSummary[]} leagues
	 * @param {string | null} activeLeagueId
	 */
	setLeagues(leagues, activeLeagueId) {
		this.leagues = leagues || [];
		this.activeLeagueId = activeLeagueId ?? null;
	}

	clear() {
		this.user = null;
		this.userId = null;
		this.accessToken = null;
		this.leagues = [];
		this.activeLeagueId = null;
		this.showRefreshButton = false;
		this.refreshHandler = null;
		this.activeHelpKey = null;
		this.settingsOpen = false;
		this.creditsOpen = false;
		this.helpOpen = false;
		this.statusMessage = '';
	}

	/**
	 * @param {string} msg
	 * @param {number} [code]
	 */
	setStatus(msg, code = 0) {
		this.statusMessage = msg;
		this.statusCode = code;

		if (code === 1) SoundManager.play('success');
		else if (code === 2) SoundManager.play('error');

		if (statusTimer) clearTimeout(statusTimer);
		if (msg) {
			statusTimer = setTimeout(() => {
				this.statusMessage = '';
			}, 8000);
		}
	}

	bumpAvatarVersion() {
		this.avatarVersion += 1;
	}

	/**
	 * @param {unknown} err
	 */
	showCrash(err) {
		const text =
			err instanceof Error ? `${err.name}: ${err.message}\n\n${err.stack || ''}` : String(err);
		this.crashError = text;
	}
}

export const sessionStore = new SessionStore();
