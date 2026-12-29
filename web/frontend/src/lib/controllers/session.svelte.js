import { SoundManager } from '$lib/controllers/soundManager.js';

const VERSION = '3.0.0';
const SEASON = 14;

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
	/** @type {import('$lib/types.js').HomeNotification[]} */
	notifications = $state([]);
	/** @type {string | null} */
	activeLeagueId = $state(null);
	version = VERSION;
	season = $state(SEASON);

	/** @type {import('$lib/types.js').SystemState} */
	systemState = $state({
		banner_message: null,
		season: SEASON,
		phase: 'active',
		season_end_at: null,
		next_season_at: null,
		available_seasons: [SEASON],
		updated_at: null,
	});

	get isPostSeason() {
		return this.systemState?.phase === 'post_season';
	}

	get availableSeasons() {
		const raw = this.systemState?.available_seasons;
		if (Array.isArray(raw) && raw.length > 0) {
			return raw;
		}
		return [this.season];
	}

	avatarVersion = $state(0);

	// header & modal state
	settingsOpen = $state(false);
	creditsOpen = $state(false);

	// view status bar (0 = info white, 1 = success green, 2 = error gold)
	statusMessage = $state('');
	statusCode = $state(0);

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

	/**
	 * @param {import('$lib/types.js').HomeNotification[]} notifications
	 */
	setNotifications(notifications) {
		this.notifications = notifications || [];
	}

	clear() {
		if (statusTimer) {
			clearTimeout(statusTimer);
			statusTimer = null;
		}
		this.user = null;
		this.userId = null;
		this.accessToken = null;
		this.leagues = [];
		this.notifications = [];
		this.activeLeagueId = null;
		this.avatarVersion = 0;
		this.settingsOpen = false;
		this.creditsOpen = false;
		this.statusMessage = '';
		this.statusCode = 0;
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
			statusTimer = setTimeout(
				() => {
					this.statusMessage = '';
				},
				code === 1 ? 3000 : 6000,
			);
		}
	}

	bumpAvatarVersion() {
		this.avatarVersion += 1;
	}
}

export const sessionStore = new SessionStore();
