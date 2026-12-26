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
	}

	/** @returns {boolean} */
	isDisabled() {
		if (typeof window === 'undefined') return true;
		return (
			window.matchMedia?.('(max-width: 767px)').matches ||
			window.matchMedia?.('(pointer: coarse)').matches ||
			/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
		);
	}

	init() {
		if (this._initialized || this.isDisabled()) return;
		this._initialized = true;

		this.loadSettings();

		for (const [name, src] of Object.entries(EFFECT_FILES)) {
			const audio = new Audio(src);
			audio.preload = 'auto';
			audio.volume = this._effectsVolume;
			this._effects[name] = audio;
		}

		const bgm = new Audio('/sounds/bgm.mp3');
		bgm.preload = 'none';
		bgm.loop = true;
		bgm.volume = this._bgmVolume;
		this._bgm = bgm;
	}

	/**
	 * @param {string} name
	 */
	play(name) {
		if (this.isDisabled() || this._effectsVolume <= 0) return;
		if (!this._initialized) this.init();
		const base = this._effects[name];
		if (!base) return;

		try {
			if (base.paused || base.ended) {
				base.currentTime = 0;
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
		this._bgmVolume = Math.max(0, Math.min(1, Number(vol)));
		if (this.isDisabled()) {
			this._bgm?.pause();
			return;
		}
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
		this._effectsVolume = Math.max(0, Math.min(1, Number(vol)));
		for (const audio of Object.values(this._effects)) {
			audio.volume = this._effectsVolume;
		}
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
				this.setBgmVolume(0.5);
				this.setEffectsVolume(0.5);
				return;
			}
			/** @type {{ bgm_volume?: number, effects_volume?: number }} */
			const data = JSON.parse(raw);
			this.setBgmVolume(data.bgm_volume ?? 0.5);
			this.setEffectsVolume(data.effects_volume ?? 0.5);
		} catch {
			// corrupt storage — use defaults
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
