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
		/** @type {AudioContext | null} */
		this._ctx = null;
		/** @type {GainNode | null} */
		this._sfxGain = null;
		/** @type {Record<string, AudioBuffer>} */
		this._buffers = {};
		/** @type {Record<string, Promise<AudioBuffer | null> | undefined>} */
		this._loadingEffects = {};
		/** @type {HTMLAudioElement | null} */
		this._bgm = null;
		this._bgmEnabled = true;
		this._bgmVolume = 0.5;
		this._effectsVolume = 0.5;
		this._initialized = false;
		this._settingsLoaded = false;
		this._unlockBound = false;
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

	/** @returns {AudioContext | null} */
	_ensureAudioContext() {
		if (typeof window === 'undefined') return null;
		if (this._ctx) return this._ctx;
		const AudioCtx =
			window.AudioContext ||
			/** @type {{ webkitAudioContext?: typeof AudioContext }} */ (window).webkitAudioContext;
		if (!AudioCtx) return null;
		try {
			const ctx = new AudioCtx();
			const gain = ctx.createGain();
			gain.gain.value = this._effectsVolume;
			gain.connect(ctx.destination);
			this._ctx = ctx;
			this._sfxGain = gain;
			return ctx;
		} catch {
			return null;
		}
	}

	/** @returns {Promise<void>} */
	async _tryStartBgm() {
		if (
			this.isBgmDisabled() ||
			!this._bgm ||
			!this._bgmEnabled ||
			this._bgmVolume <= 0 ||
			!this._bgm.paused
		) {
			return;
		}
		this._bgm.volume = this._bgmVolume;
		try {
			await this._bgm.play();
		} catch {
			// ignore autoplay blocks until next user gesture
		}
	}

	_bindUnlock() {
		if (this._unlockBound || typeof window === 'undefined') return;
		this._unlockBound = true;
		const unlock = () => {
			const ctx = this._ensureAudioContext();
			const tasks = /** @type {Promise<unknown>[]} */ ([]);
			if (ctx && ctx.state === 'suspended') {
				tasks.push(ctx.resume().catch(() => {}));
			}
			tasks.push(this._tryStartBgm());
			Promise.all(tasks).then(() => {
				const ctxReady = !this._ctx || this._ctx.state === 'running';
				const bgmDone =
					this.isBgmDisabled() ||
					!this._bgm ||
					!this._bgmEnabled ||
					this._bgmVolume <= 0 ||
					!this._bgm.paused;
				if (ctxReady && bgmDone) {
					window.removeEventListener('pointerdown', unlock, true);
					window.removeEventListener('keydown', unlock, true);
				}
			});
		};
		window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
		window.addEventListener('keydown', unlock, { capture: true, passive: true });
	}

	/**
	 * @param {string} name
	 * @param {string} src
	 * @returns {Promise<AudioBuffer | null>}
	 */
	_loadEffect(name, src) {
		if (this._buffers[name]) return Promise.resolve(this._buffers[name]);
		if (this._loadingEffects[name]) return this._loadingEffects[name];
		const ctx = this._ensureAudioContext();
		if (!ctx || typeof fetch === 'undefined') return Promise.resolve(null);

		const task = fetch(src)
			.then((res) => (res.ok ? res.arrayBuffer() : null))
			.then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
			.then((decoded) => {
				if (decoded) this._buffers[name] = decoded;
				return decoded;
			})
			.catch(() => null);

		this._loadingEffects[name] = task;
		return task;
	}

	/**
	 * @param {AudioContext} ctx
	 * @param {GainNode} gain
	 * @param {AudioBuffer} buffer
	 */
	_startBuffer(ctx, gain, buffer) {
		try {
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.connect(gain);
			source.start(0);
		} catch {
			// ignore audio graph errors
		}
	}

	init() {
		if (typeof window === 'undefined') return;
		if (!this._settingsLoaded) {
			this._settingsLoaded = true;
			this.loadSettings();
		}
		if (!this._initialized) {
			this._initialized = true;
			this._ensureAudioContext();
			this._bindUnlock();
			for (const [name, src] of Object.entries(EFFECT_FILES)) {
				this._loadEffect(name, src);
			}
		}
		if (!this._bgm && !this.isBgmDisabled()) {
			const bgm = new Audio('/sounds/bgm.mp3');
			bgm.preload = 'metadata';
			bgm.loop = true;
			bgm.volume = this._bgmVolume;
			this._bgm = bgm;
		}
		this._tryStartBgm();
	}

	/**
	 * @param {string} name
	 */
	play(name) {
		if (typeof window === 'undefined') return;
		if (!this._initialized) this.init();
		if (this._effectsVolume <= 0) return;
		const src = EFFECT_FILES[name];
		if (!src) return;

		const ctx = this._ensureAudioContext();
		const gain = this._sfxGain;
		if (!ctx || !gain) return;

		gain.gain.value = this._effectsVolume;
		if (ctx.state === 'suspended') {
			ctx.resume().catch(() => {});
		}

		const buffer = this._buffers[name];
		if (buffer) {
			this._startBuffer(ctx, gain, buffer);
			return;
		}

		this._loadEffect(name, src).then((decoded) => {
			if (decoded && this._effectsVolume > 0 && ctx.state === 'running') {
				this._startBuffer(ctx, gain, decoded);
			}
		});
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
				this._bgmEnabled = false;
				this._bgm.pause();
			} else if (startIfPaused && this._bgm.paused) {
				this._bgmEnabled = true;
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
		if (this._sfxGain) {
			this._sfxGain.gain.value = this._effectsVolume;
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
			this._bgmEnabled = false;
			this._bgm.pause();
			return false;
		}
		this._bgmEnabled = true;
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
				this._bgmEnabled = true;
				this._bgmVolume = 0.5;
				this._effectsVolume = 0.5;
				if (this._sfxGain) this._sfxGain.gain.value = this._effectsVolume;
				return;
			}
			/** @type {{ bgm_enabled?: boolean, bgm_volume?: number, effects_volume?: number }} */
			const data = JSON.parse(raw);
			const bgmParsed = Number(data.bgm_volume);
			const sfxParsed = Number(data.effects_volume);
			this._bgmVolume = Math.max(0, Math.min(1, Number.isFinite(bgmParsed) ? bgmParsed : 0.5));
			this._effectsVolume = Math.max(0, Math.min(1, Number.isFinite(sfxParsed) ? sfxParsed : 0.5));
			this._bgmEnabled =
				typeof data.bgm_enabled === 'boolean' ? data.bgm_enabled : this._bgmVolume > 0;
			if (this._sfxGain) this._sfxGain.gain.value = this._effectsVolume;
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
					bgm_enabled: this._bgmEnabled,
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
