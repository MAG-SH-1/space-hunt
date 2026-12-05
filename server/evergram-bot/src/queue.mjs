/**
 * Dedupe queue intended to live in contract state.
 * Each alert has a stable id and a sent marker. SEND is not
 * idempotent on the Evergram gateway (RFC EVGM-0001 §12.5),
 * so we mark sent only after the mock/live gateway accepts the send.
 */
export function emptyQueueState() {
  return { alerts: {}, chats: {}, lastHeartbeatAt: 0, lastHeartbeatHour: null };
}

export function enqueue(state, alert) {
  if (!state.alerts) state.alerts = {};
  if (!alert || !alert.id) throw new Error('alert id required');
  if (state.alerts[alert.id]) return { ok: true, duplicate: true, alert: state.alerts[alert.id] };
  const row = {
    id: alert.id,
    type: alert.type,
    to: alert.to,
    text: alert.text,
    params: alert.params && typeof alert.params === 'object' ? alert.params : undefined,
    createdAt: alert.createdAt ?? Date.now(),
    sent: false,
    sentAt: null,
    sentBy: null,
    skipped: null,
    tries: 0,
    lastError: null,
  };
  state.alerts[alert.id] = row;
  return { ok: true, duplicate: false, alert: row };
}

export function unsent(state) {
  return Object.values(state.alerts || {})
    .filter((a) => a && !a.sent)
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
}

export function markSent(state, id, { at, by, statusOk, statusCode, acked } = {}) {
  const row = state.alerts?.[id];
  if (!row) return { ok: false, reason: 'missing' };
  row.sent = true;
  row.sentAt = at ?? Date.now();
  row.sentBy = by ?? null;
  row.lastError = null;
  // t2243: persist delivery outcome so later hours can be compared.
  if (statusOk !== undefined) row.statusOk = statusOk;
  if (statusCode !== undefined && statusCode !== null) row.statusCode = String(statusCode).slice(0, 80);
  if (acked !== undefined) row.acked = acked;
  return { ok: true, alert: row };
}

export function markFailed(state, id, err) {
  const row = state.alerts?.[id];
  if (!row) return { ok: false, reason: 'missing' };
  row.tries = (row.tries || 0) + 1;
  row.lastError = String(err || 'failed');
  return { ok: true, alert: row };
}

export function rememberChat(state, address, chatId) {
  if (!state.chats) state.chats = {};
  state.chats[address] = chatId;
  return chatId;
}

export function knownChat(state, address) {
  return state.chats?.[address] || null;
}

/** Mark as finished without a successful send (no retry). */
export function markDropped(state, id, reason) {
  const row = state.alerts?.[id];
  if (!row) return { ok: false, reason: 'missing' };
  row.sent = true;
  row.skipped = String(reason || 'dropped');
  row.lastError = row.skipped;
  row.sentAt = Date.now();
  return { ok: true, alert: row };
}
