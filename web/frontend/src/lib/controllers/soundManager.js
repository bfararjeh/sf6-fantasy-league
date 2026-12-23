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
		this._unlockBound = false;
	}

	init() {
		if (this._initialized || typeof window === 'undefined') return;
		this._initialized = true;

		this.loadSettings();

		for (const [name, src] of Object.entries(EFFECT_FILES)) {
			const audio = new Audio(src);
			audio.preload = 'auto';
			audio.volume = this._effectsVolume;
			this._effects[name] = audio;
		}

		const bgm = new Audio('/sounds/bgm.mp3');
		bgm.loop = true;
		bgm.volume = this._bgmVolume;
		this._bgm = bgm;

		this._tryStartBgm();
	}

	_tryStartBgm() {
		if (!this._bgm) return;
		const promise = this._bgm.play();
		if (promise && typeof promise.catch === 'function') {
			promise.catch(() => {
				if (this._unlockBound) return;
				this._unlockBound = true;
				const unlock = () => {
					this._bgm?.play().catch(() => {});
					window.removeEventListener('pointerdown', unlock);
					window.removeEventListener('keydown', unlock);
				};
				window.addEventListener('pointerdown', unlock, { once: true });
				window.addEventListener('keydown', unlock, { once: true });
			});
		}
	}

	/**
	 * @param {string} name
	 */
	play(name) {
		if (typeof window === 'undefined') return;
		if (!this._initialized) this.init();
		const base = this._effects[name];
		if (!base) return;

		try {
			const clone = /** @type {HTMLAudioElement} */ (base.cloneNode(true));
			clone.volume = this._effectsVolume;
			clone.play().catch(() => {});
		} catch {
			// ignore autoplay blocks
		}
	}

	/**
	 * @param {number} vol
	 */
	setBgmVolume(vol) {
		this._bgmVolume = Math.max(0, Math.min(1, Number(vol)));
		if (this._bgm) {
			this._bgm.volume = this._bgmVolume;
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
