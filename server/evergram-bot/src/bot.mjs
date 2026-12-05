import { HEARTBEAT_MS, STALE_HEARTBEAT_MS, NACK_BACKOFF_START_MS, NACK_BACKOFF_CAP_MS, NACK_RECONNECT_AFTER } from './constants.mjs';
import { ALERT_TYPES, formatAlert, heartbeatId, missedHeartbeatId, missedHeartbeatText } from './alerts.mjs';
import { MENTION_COOLDOWN_MS } from './constants.mjs';
import { electLeader, isLeader, touchNode } from './leader.mjs';
import { enqueue, unsent, markSent, markFailed, markDropped, rememberChat, knownChat } from './queue.mjs';
import { createLimiter, canSend, recordSend, canCreateChat, recordCreateChat, msUntilCreateChat } from './rate-limit.mjs';
import { queueMention, isNoEvergramError, hasNoEvergram, markNoEvergram, mentionCooldownActive, recordMentionSent, groupMentions, mentionWireText } from './mentions.mjs';
import { redactAddress } from './keys.mjs';

function deliverySuffix(res) {
  if (!res) return '';
  if (res.acked === false) return ' (no delivery ack)';
  if (res.statusOk === false) return ' (delivery failed' + (res.statusCode ? ': ' + res.statusCode : '') + ')';
  if (res.statusOk === true) return res.statusCode && res.statusCode !== 'OK' ? ' (delivery ok: ' + res.statusCode + ')' : ' (delivery ok)';
  return '';
}

export function nackBackoffMs(tries, start = NACK_BACKOFF_START_MS, cap = NACK_BACKOFF_CAP_MS) {
  const n = Math.max(1, Number(tries) || 1);
  const delay = start * (2 ** (n - 1));
  return Math.min(cap, delay);
}

function isHeartbeatFamily(type) {
  return type === ALERT_TYPES.HEARTBEAT || type === ALERT_TYPES.HEARTBEAT_MISSED;
}

/**
 * Evernode sidecar orchestrator. Only the elected leader talks to the
 * gateway. Does not load or log wallet seeds.
 */
export function createBot({
  state,
  gateway,
  myPub,
  captainAddress,
  now = () => Date.now(),
  heartbeatMs = HEARTBEAT_MS,
  staleHeartbeatMs = STALE_HEARTBEAT_MS,
  log = () => {},
} = {}) {
  if (!state) throw new Error('state required');
  if (!gateway) throw new Error('gateway required');
  if (!myPub) throw new Error('myPub required');
  const lim = createLimiter();
  let nackStreak = 0;
  let reconnecting = null;

  function leaderNow(t) {
    return isLeader(myPub, state, t);
  }

  function enqueueAlert({ id, type, to, params, createdAt, text }) {
    const dest = to || captainAddress;
    if (!dest) throw new Error('no destination');
    return enqueue(state, {
      id,
      type,
      to: dest,
      text: text || formatAlert(type, params),
      params,
      createdAt: createdAt ?? now(),
    });
  }

  function maybeHeartbeat(t) {
    // t1900/t1901: once per UTC hour (Date.now / epoch hour), independent of local TZ,
    // game server, and process uptime. Persisted lastHeartbeatHour prevents a
    // mid-hour restart from sending again.
    if (!captainAddress) return null;
    const hourKey = heartbeatId(t);
    if (!state.lastHeartbeatHour && state.lastHeartbeatAt) {
      state.lastHeartbeatHour = heartbeatId(state.lastHeartbeatAt);
    }
    if (state.lastHeartbeatHour === hourKey) return null;
    if (state.alerts[hourKey]) {
      state.lastHeartbeatHour = hourKey;
      return null;
    }
    // Fresh state with no prior hour: fire only at the UTC hour boundary so
    // mid-hour tests/boot do not emit a catch-up online report.
    if (!state.lastHeartbeatHour && (t % 3_600_000) > 15_000) {
      state.lastHeartbeatHour = hourKey;
      return null;
    }
    const r = enqueueAlert({ id: hourKey, type: ALERT_TYPES.HEARTBEAT, to: captainAddress, createdAt: t });
    state.lastHeartbeatHour = hourKey;
    state.lastHeartbeatAt = t;
    return r;
  }

  // t2338: do not drop the current hour's heartbeat at 20 min. Keep retrying
  // until the UTC hour ends, then send one late "Пропущен отчёт" notice.
  function settleExpiredHeartbeats(t) {
    const currentId = heartbeatId(t);
    const pending = unsent(state).filter((a) => a.type === ALERT_TYPES.HEARTBEAT);
    for (const a of pending) {
      if (a.id === currentId) continue;
      const reason = a.lastError || 'no-delivery';
      markDropped(state, a.id, 'hour-ended');
      log('dropped heartbeat ' + a.id + ' hour-ended');
      if (!captainAddress) continue;
      const mid = missedHeartbeatId(a.id);
      if (state.alerts[mid]) continue;
      enqueueAlert({
        id: mid,
        type: ALERT_TYPES.HEARTBEAT_MISSED,
        to: captainAddress,
        params: { hourId: a.id, reason },
        text: missedHeartbeatText(a.id, reason),
        createdAt: t,
      });
      log('queued missed heartbeat ' + mid);
    }
  }

  function scheduleHeartbeatRetry(id, t) {
    const row = state.alerts?.[id];
    if (!row) return;
    row.nextRetryAt = t + nackBackoffMs(row.tries);
  }

  async function noteHeartbeatNack() {
    nackStreak += 1;
    if (nackStreak % NACK_RECONNECT_AFTER !== 0) return;
    if (typeof gateway.reconnect !== 'function') return;
    if (reconnecting) {
      try { await reconnecting; } catch {}
      return;
    }
    log('gateway reconnect after ' + nackStreak + ' delivery failures');
    reconnecting = Promise.resolve()
      .then(() => gateway.reconnect())
      .catch((e) => { log('gateway reconnect failed ' + (e && e.message ? e.message : e)); });
    try { await reconnecting; } finally { reconnecting = null; }
  }

  async function ensureChat(address, t) {
    const known = knownChat(state, address);
    if (known) return known;
    if (!canCreateChat(lim, t)) {
      const wait = msUntilCreateChat(lim, t);
      throw Object.assign(new Error('create-chat-rate-limit'), { wait });
    }
    const chatId = await gateway.ensureChat(address);
    recordCreateChat(lim, t);
    rememberChat(state, address, chatId);
    return chatId;
  }

  async function sendOne(alert, t, text) {
    const chatId = await ensureChat(alert.to, t);
    const res = await gateway.sendMessage(chatId, text || alert.text);
    recordSend(lim, t);
    // t1899: if the gateway accepted the SEND, do not retry. Delivery ACK
    // timeout is not "offline" — a resend would deliver a second copy.
    // t2243: a delivery NACK (acked, status.ok=false) is not an accept.
    if (res && res.accepted) {
      if (isHeartbeatFamily(alert.type)) nackStreak = 0;
      markSent(state, alert.id, { at: t, by: myPub, statusOk: res.statusOk, statusCode: res.statusCode, acked: res.acked });
      log('sent ' + alert.type + ' to ' + redactAddress(alert.to) + deliverySuffix(res));
      return { sent: true };
    }
    if (res && res.acked && res.delivered === false) {
      markFailed(state, alert.id, res.statusCode || 'delivery-nack');
      if (isHeartbeatFamily(alert.type)) {
        scheduleHeartbeatRetry(alert.id, t);
        await noteHeartbeatNack();
      }
      log('delivery failed ' + alert.type + ' to ' + redactAddress(alert.to) + (res.statusCode ? ' ' + res.statusCode : ''));
      return { offline: true };
    }
    if (isHeartbeatFamily(alert.type)) nackStreak = 0;
    markSent(state, alert.id, { at: t, by: myPub, statusOk: res && res.statusOk, statusCode: res && res.statusCode, acked: res && res.acked });
    log('sent ' + alert.type + ' to ' + redactAddress(alert.to) + deliverySuffix(res));
    return { sent: true };
  }

  async function flushMentions(items, t) {
    let sent = 0;
    const groups = groupMentions(items);
    for (const [to, group] of groups) {
      if (!canSend(lim, t)) break;
      if (hasNoEvergram(state, to, t)) {
        for (const a of group) markDropped(state, a.id, 'no-evergram');
        continue;
      }
      if (mentionCooldownActive(state, to, t, MENTION_COOLDOWN_MS)) continue;
      const ru = !!(captainAddress && to === captainAddress);
      const text = mentionWireText(group, { ru });
      try {
        const chatId = await ensureChat(to, t);
        const res = await gateway.sendMessage(chatId, text);
        recordSend(lim, t);
        if (res && res.accepted) {
          for (const a of group) markSent(state, a.id, { at: t, by: myPub, statusOk: res.statusOk, statusCode: res.statusCode, acked: res.acked });
          recordMentionSent(state, to, t);
          sent += 1;
          log('sent mention x' + group.length + ' to ' + redactAddress(to) + deliverySuffix(res));
          continue;
        }
        if (res && res.acked && res.delivered === false) {
          for (const a of group) markFailed(state, a.id, res.statusCode || 'delivery-nack');
          log('delivery failed mention x' + group.length + ' to ' + redactAddress(to) + (res.statusCode ? ' ' + res.statusCode : ''));
          continue;
        }
        for (const a of group) markSent(state, a.id, { at: t, by: myPub, statusOk: res && res.statusOk, statusCode: res && res.statusCode, acked: res && res.acked });
        recordMentionSent(state, to, t);
        sent += 1;
        log('sent mention x' + group.length + ' to ' + redactAddress(to) + deliverySuffix(res));
      } catch (e) {
        if (isNoEvergramError(e)) {
          markNoEvergram(state, to, t);
          for (const a of group) markDropped(state, a.id, 'no-evergram');
          log('no evergram for ' + redactAddress(to) + ', skipped');
          continue;
        }
        for (const a of group) markFailed(state, a.id, e.message || e);
        if (e.message === 'create-chat-rate-limit') break;
      }
    }
    return sent;
  }

  async function flush(t = now()) {
    touchNode(state, myPub, t, { inConsensus: true });
    const election = electLeader(state, t);
    if (election.leaderPub !== myPub) {
      return { sent: 0, skipped: 'not-leader', leaderPub: election.leaderPub };
    }
    maybeHeartbeat(t);
    settleExpiredHeartbeats(t);
    let sent = 0;
    const pending = unsent(state);
    const mentions = pending.filter((a) => a.type === ALERT_TYPES.MENTION);
    const others = pending.filter((a) => a.type !== ALERT_TYPES.MENTION);
    for (const alert of others) {
      if (isHeartbeatFamily(alert.type) && alert.nextRetryAt && t < alert.nextRetryAt) continue;
      if (!canSend(lim, t)) break;
      try {
        if (hasNoEvergram(state, alert.to, t)) {
          markDropped(state, alert.id, 'no-evergram');
          continue;
        }
        // Optimistic: unknown wallets are tried; known-no is cached.
        const r = await sendOne(alert, t);
        if (r && r.sent) sent += 1;
      } catch (e) {
        if (isNoEvergramError(e)) {
          markNoEvergram(state, alert.to, t);
          markDropped(state, alert.id, 'no-evergram');
          continue;
        }
        markFailed(state, alert.id, e.message || e);
        if (isHeartbeatFamily(alert.type)) {
          scheduleHeartbeatRetry(alert.id, t);
          await noteHeartbeatNack();
        }
        if (e.message === 'create-chat-rate-limit') break;
      }
    }
    sent += await flushMentions(mentions, t);
    return { sent, leaderPub: myPub };
  }

  return {
    state,
    enqueueAlert,
    queueMention: (m) => queueMention(state, m, { now: now() }),
    flush,
    isLeader: (t = now()) => leaderNow(t),
    elect: (t = now()) => electLeader(state, t),
    touch: (t = now(), opts) => touchNode(state, myPub, t, opts),
  };
}
