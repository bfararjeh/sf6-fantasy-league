import { env } from '$env/dynamic/public';

const DEFAULT_SUPABASE_URL = 'https://idnmrntzyljrppeocbpa.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_oLJyY3yFFqYoXP3-xvzTWA_aS6dGneP';
const MAX_RECONNECT_ATTEMPTS = 10;

/**
 * Manages the Phoenix WebSocket subscription for live league history and chat updates.
 */
export class RealtimeListener {
	/**
	 * @param {string} accessToken
	 * @param {string} leagueId
	 * @param {(topic: 'history' | 'chat') => void | Promise<void>} onPing
	 */
	constructor(accessToken, leagueId, onPing) {
		this.accessToken = accessToken;
		this.leagueId = leagueId;
		this.onPing = onPing;
		/** @type {WebSocket | null} */
		this.ws = null;
		/** @type {ReturnType<typeof setInterval> | null} */
		this.heartbeatTimer = null;
		/** @type {ReturnType<typeof setTimeout> | null} */
		this.reconnectTimer = null;
		this.stopped = false;
		this.refCounter = 1;
		this.reconnectAttempts = 0;
	}

	start() {
		if (typeof WebSocket === 'undefined' || !this.leagueId || !this.accessToken) return;
		this.stop();
		this.stopped = false;
		this.reconnectAttempts = 0;
		this._connect();
	}

	_connect() {
		if (this.stopped) return;
		this._clearHeartbeat();
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		if (this.ws) {
			this.ws.onopen = null;
			this.ws.onmessage = null;
			this.ws.onerror = null;
			this.ws.onclose = null;
			this.ws.close();
			this.ws = null;
		}

		const historyTopic = `realtime:league:${this.leagueId}:history`;
		const chatTopic = `realtime:league:${this.leagueId}:chat`;
		/** @type {Record<string, 'history' | 'chat'>} */
		const topics = {
			[historyTopic]: 'history',
			[chatTopic]: 'chat',
		};

		const baseHttpUrl = (env.PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
		const wsBase = baseHttpUrl.replace(/^http/, 'ws');
		const anonKey = env.PUBLIC_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
		const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`;

		const ws = new WebSocket(wsUrl);
		this.ws = ws;

		ws.onopen = () => {
			if (this.stopped || this.ws !== ws) return;
			this.reconnectAttempts = 0;
			for (const topic of Object.keys(topics)) {
				ws.send(
					JSON.stringify({
						topic,
						event: 'phx_join',
						payload: {
							config: { broadcast: { ack: false }, private: true },
							access_token: this.accessToken,
						},
						ref: String(this.refCounter++),
					}),
				);
			}

			this._clearHeartbeat();
			this.heartbeatTimer = setInterval(() => {
				if (ws.readyState === WebSocket.OPEN) {
					ws.send(
						JSON.stringify({
							topic: 'phoenix',
							event: 'heartbeat',
							payload: {},
							ref: String(this.refCounter++),
						}),
					);
				}
			}, 30000);
		};

		ws.onmessage = (evt) => {
			if (this.stopped || this.ws !== ws) return;
			try {
				/** @type {{ event?: string, topic?: string }} */
				const msg = JSON.parse(String(evt.data));
				if (msg.event === 'broadcast' && msg.topic && msg.topic in topics) {
					this.onPing?.(topics[msg.topic]);
				}
			} catch {
				// ignore malformed frame
			}
		};

		ws.onclose = () => {
			if (this.ws !== ws) return;
			this.ws = null;
			this._clearHeartbeat();
			if (!this.stopped && this.reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
				const delayMs = Math.min(3000 * 2 ** this.reconnectAttempts, 30000);
				this.reconnectAttempts += 1;
				this.reconnectTimer = setTimeout(() => this._connect(), delayMs);
			}
		};

		ws.onerror = () => {
			if (this.ws !== ws) return;
			ws.close();
		};
	}

	_clearHeartbeat() {
		if (this.heartbeatTimer) {
			clearInterval(this.heartbeatTimer);
			this.heartbeatTimer = null;
		}
	}

	stop() {
		this.stopped = true;
		this._clearHeartbeat();
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		if (this.ws) {
			this.ws.onopen = null;
			this.ws.onmessage = null;
			this.ws.onerror = null;
			this.ws.onclose = null;
			this.ws.close();
			this.ws = null;
		}
	}
}
