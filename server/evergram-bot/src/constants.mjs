/** Conservative limits: tighter of official SDK page and RFC EVGM-0001 §6.5. */
export const SEND_MAX = 5;
export const SEND_WINDOW_MS = 10_000;
export const CREATE_CHAT_MAX = 3;
export const CREATE_CHAT_WINDOW_MS = 60 * 60_000;
export const AUTH_MAX = 10;
export const AUTH_WINDOW_MS = 5 * 60_000; // SDK is stricter than RFC (10/min)

export const HEARTBEAT_MS = 60 * 60_000;
export const STALE_HEARTBEAT_MS = 20 * 60_000;
/** t2338: NACK backoff for heartbeats, 5s then double, cap 60s. */
export const NACK_BACKOFF_START_MS = 5_000;
export const NACK_BACKOFF_CAP_MS = 60_000;
/** Reconnect/reauth the gateway after this many consecutive heartbeat NACKs. */
export const NACK_RECONNECT_AFTER = 3;
export const NODE_ALIVE_MS = 45_000;
export const MESSAGE_MAX_CHARS = 2048; // RFC EVGM-0001 §12.6
export const MENTION_COOLDOWN_MS = 10 * 60_000;
export const NO_EVERGRAM_MS = 24 * 3600_000;

/** RFC path shape. Production host is not published in public sources. */
export const GATEWAY_PATH = '/api/ws';
export const LOCAL_DEV_GATEWAY = 'ws://localhost:9000/api/ws';
/** Confirmed by the captain in DevTools (HTTP 101). */
export const PRODUCTION_GATEWAY = 'wss://evergram.app/api/ws';

export const ALERT_TYPES = Object.freeze({
  TECH_LOW: 'tech_low',
  TECH_RESTORED: 'tech_restored',
  PAYMENT_REVIEW: 'payment_review',
  PAYOUT_FAIL: 'payout_fail',
  SESSION_CANCEL: 'session_cancel',
  CRASH: 'crash',
  MENTION: 'mention',
  HEARTBEAT: 'heartbeat',
  HEARTBEAT_MISSED: 'heartbeat_missed',
  DIGEST: 'digest',
});

export const BUNDLE_VERSION = 1;

export const CAPTAIN_ADDRESS = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
/** Chat already opened during the t1860 test message. Avoids a fresh createChat. */
export const KNOWN_CHATS = Object.freeze({
  [CAPTAIN_ADDRESS]: '79426f5b751f8fef2084944691608f97623618ff4d509512519acf32088db415',
});
