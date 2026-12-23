const SUPABASE_WS_URL =
	'wss://idnmrntzyljrppeocbpa.supabase.co/realtime/v1/websocket?apikey=sb_publishable_oLJyY3yFFqYoXP3-xvzTWA_aS6dGneP&vsn=1.0.0';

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
	}

	start() {
		if (typeof WebSocket === 'undefined' || !this.leagueId || !this.accessToken) return;
		this.stopped = false;
		this._connect();
	}

	_connect() {
		if (this.stopped) return;

		const historyTopic = `realtime:league:${this.leagueId}:history`;
		const chatTopic = `realtime:league:${this.leagueId}:chat`;
		/** @type {Record<string, 'history' | 'chat'>} */
		const topics = {
			[historyTopic]: 'history',
			[chatTopic]: 'chat',
		};

		const ws = new WebSocket(SUPABASE_WS_URL);
		this.ws = ws;

		ws.onopen = () => {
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
			this._clearHeartbeat();
			if (!this.stopped) {
				this.reconnectTimer = setTimeout(() => this._connect(), 3000);
			}
		};

		ws.onerror = () => {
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
			this.ws.onclose = null;
			this.ws.close();
			this.ws = null;
		}
	}
}
