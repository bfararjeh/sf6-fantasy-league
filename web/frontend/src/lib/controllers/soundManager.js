const SETTINGS_KEY = 'sf6_sound_settings';

/** @type {Record<string, string>} */
const EFFECT_FILES = {
	success: '/sounds/success.wav',
	error: '/sounds/error.wav',
	loaded: '/sounds/loaded.wav',
	login: '/sounds/login.wav',
	logout: '/sounds/logout.wav',
	boot: '/sounds/boot.wav',
	button: '/sounds/button.wav',
	prompt: '/sounds/prompt.wav',
};

class _SoundManager {
	constructor() {
		/** @type {Record<string, HTMLAudioElement>} */
		this._effects = {};
		/** @type {HTMLAudioElement | null} */
		this._bgm = null;
		this._bgmVolume = 0.5;
		this._effectsVolume = 0.5;
		this._initialized = false;
		this._settingsLoaded = false;
	}

	/** @returns {boolean} */
	isBgmDisabled() {
		if (typeof window === 'undefined') return true;
		return (
			window.matchMedia?.('(max-width: 767px)').matches ||
			window.matchMedia?.('(pointer: coarse)').matches ||
			/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
		);
	}

	init() {
		if (typeof window === 'undefined') return;
		if (!this._settingsLoaded) {
			this._settingsLoaded = true;
			this.loadSettings();
		}
		if (!this._initialized) {
			this._initialized = true;
			for (const [name, src] of Object.entries(EFFECT_FILES)) {
				const audio = new Audio(src);
				audio.preload = 'auto';
				audio.volume = this._effectsVolume;
				this._effects[name] = audio;
			}
		}
		if (!this._bgm && !this.isBgmDisabled()) {
			const bgm = new Audio('/sounds/bgm.mp3');
			bgm.preload = 'none';
			bgm.loop = true;
			bgm.volume = this._bgmVolume;
			this._bgm = bgm;
		}
	}

	/**
	 * @param {string} name
	 */
	play(name) {
		if (typeof window === 'undefined') return;
		if (!this._initialized) this.init();
		if (this._effectsVolume <= 0) return;
		const base = this._effects[name];
		if (!base) return;

		try {
			if (base.paused || base.ended) {
				try {
					if (base.readyState > 0) base.currentTime = 0;
				} catch {
					// ignore seek before metadata load
				}
				base.volume = this._effectsVolume;
				base.play().catch(() => {});
			} else {
				const clone = /** @type {HTMLAudioElement} */ (base.cloneNode(true));
				clone.volume = this._effectsVolume;
				clone.play().catch(() => {});
			}
		} catch {
			// ignore autoplay blocks
		}
	}

	/**
	 * @param {number} vol
	 * @param {boolean} [startIfPaused]
	 */
	setBgmVolume(vol, startIfPaused = false) {
		const parsed = Number(vol);
		this._bgmVolume = Math.max(0, Math.min(1, Number.isFinite(parsed) ? parsed : 0.5));
		if (this.isBgmDisabled()) {
			this._bgm?.pause();
			return;
		}
		if (!this._initialized || !this._bgm) this.init();
		if (this._bgm) {
			this._bgm.volume = this._bgmVolume;
			if (this._bgmVolume === 0) {
				this._bgm.pause();
			} else if (startIfPaused && this._bgm.paused) {
				this._bgm.play().catch(() => {});
			}
		}
	}

	/**
	 * @param {number} vol
	 */
	setEffectsVolume(vol) {
		const parsed = Number(vol);
		this._effectsVolume = Math.max(0, Math.min(1, Number.isFinite(parsed) ? parsed : 0.5));
		if (!this._initialized) this.init();
		for (const audio of Object.values(this._effects)) {
			audio.volume = this._effectsVolume;
		}
	}

	isBgmPlaying() {
		return Boolean(this._bgm && !this._bgm.paused && this._bgmVolume > 0);
	}

	/** @returns {boolean} */
	toggleBgm() {
		if (this.isBgmDisabled()) return false;
		if (!this._initialized || !this._bgm) this.init();
		if (!this._bgm) return false;
		if (!this._bgm.paused) {
			this._bgm.pause();
			return false;
		}
		if (this._bgmVolume <= 0) {
			this._bgmVolume = 0.5;
		}
		this._bgm.volume = this._bgmVolume;
		this._bgm.play().catch(() => {});
		return true;
	}

	getBgmVolume() {
		return this._bgmVolume;
	}

	getEffectsVolume() {
		return this._effectsVolume;
	}

	loadSettings() {
		if (typeof localStorage === 'undefined') return;
		try {
			const raw = localStorage.getItem(SETTINGS_KEY);
			if (!raw) {
				this._bgmVolume = 0.5;
				this._effectsVolume = 0.5;
				return;
			}
			/** @type {{ bgm_volume?: number, effects_volume?: number }} */
			const data = JSON.parse(raw);
			const bgmParsed = Number(data.bgm_volume);
			const sfxParsed = Number(data.effects_volume);
			this._bgmVolume = Math.max(0, Math.min(1, Number.isFinite(bgmParsed) ? bgmParsed : 0.5));
			this._effectsVolume = Math.max(0, Math.min(1, Number.isFinite(sfxParsed) ? sfxParsed : 0.5));
		} catch {
			// corrupt storage - use defaults
		}
	}

	saveSettings() {
		if (typeof localStorage === 'undefined') return;
		try {
			localStorage.setItem(
				SETTINGS_KEY,
				JSON.stringify({
					bgm_volume: this._bgmVolume,
					effects_volume: this._effectsVolume,
				}),
			);
		} catch {
			// ignore storage quota errors
		}
	}
}

export const SoundManager = new _SoundManager();
