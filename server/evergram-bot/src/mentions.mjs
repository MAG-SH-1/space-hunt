import { enqueue } from './queue.mjs';
import { ALERT_TYPES, formatMentions } from './alerts.mjs';
import { MENTION_COOLDOWN_MS, NO_EVERGRAM_MS } from './constants.mjs';

/**
 * Mention delivery helpers. The game spoools a mention when a player
 * is named and is not in chat. The bot coalesces, rate-limits, and
 * skips wallets that have no Evergram.
 */

export function isNoEvergramError(err) {
  const code = String((err && err.code) || '');
  const msg = String((err && err.message) || err || '');
  const s = (code + ' ' + msg).toLowerCase();
  return [
    'identity_has_no_devices',
    'invalid_participants',
    'not-registered',
    'not_registered',
    'no_devices',
  ].some((x) => s.includes(x));
}

export function hasNoEvergram(state, address, t = Date.now()) {
  const until = state?.noEvergram?.[address] || 0;
  return until > t;
}

export function markNoEvergram(state, address, t = Date.now(), ttl = NO_EVERGRAM_MS) {
  if (!state.noEvergram) state.noEvergram = {};
  state.noEvergram[address] = t + ttl;
  return state.noEvergram[address];
}

export function mentionCooldownActive(state, address, t = Date.now(), ms = MENTION_COOLDOWN_MS) {
  const last = state?.mentionSentAt?.[address] || 0;
  return last > 0 && t - last < ms;
}

export function recordMentionSent(state, address, t = Date.now()) {
  if (!state.mentionSentAt) state.mentionSentAt = {};
  state.mentionSentAt[address] = t;
}

export function groupMentions(alerts) {
  const groups = new Map();
  for (const a of alerts || []) {
    if (!a || !a.to) continue;
    const list = groups.get(a.to) || [];
    list.push(a);
    groups.set(a.to, list);
  }
  return groups;
}

export function mentionWireText(items, { ru = false } = {}) {
  return formatMentions(items, { ru });
}

export function queueMention(state, { id, from, channel, text, to, createdAt, params }, { now = Date.now() } = {}) {
  if (!to) return { ok: false, reason: 'no-destination' };
  if (hasNoEvergram(state, to, now)) return { ok: false, reason: 'no-evergram', to };
  const p = params || { from, channel, text };
  return enqueue(state, {
    id: id || `mention-${createdAt || now}-${to}`,
    type: ALERT_TYPES.MENTION,
    to,
    text: formatMentions([{ params: p }], { ru: false }),
    params: p,
    createdAt: createdAt ?? now,
  });
}
