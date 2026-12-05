import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBot } from '../src/bot.mjs';
import { createMockGateway } from '../src/mock-gateway.mjs';
import { emptyQueueState } from '../src/queue.mjs';
import { ingestSpool } from '../src/ingest.mjs';
import { ALERT_TYPES } from '../src/constants.mjs';
import { formatAlert, formatAlertRu, heartbeatId } from '../src/alerts.mjs';
import { mapNotify, mapMention, mapSessionCancel, mapDigest, writeEvent, defaultOptIn, optedIn, CAPTAIN_ADDRESS, MAG_TEST_ADDRESS } from '../../evergram-emit.mjs';

const captain = CAPTAIN_ADDRESS;

test('English and Russian formatters cover every alert type', () => {
  for (const type of Object.values(ALERT_TYPES)) {
    const en = formatAlert(type, { who: 'rABC…xyz', why: 'held', sid: 6, what: 'boot', from: 'Lexx', channel: 'general', text: 'hi', day: '2026-11-20', until: '09:00', lines: [['Hunts started', 1]] });
    const ru = formatAlertRu(type, { who: 'rABC…xyz', why: 'held', sid: 6, what: 'boot', from: 'Lexx', channel: 'general', text: 'hi', day: '2026-11-20', until: '09:00', lines: [['Hunts started', 1]] });
    assert.ok(en.length > 0 && ru.length > 0);
    assert.notEqual(en, ru);
  }
  assert.match(formatAlert(ALERT_TYPES.TECH_LOW), /below 300 XAH/);
  assert.match(formatAlertRu(ALERT_TYPES.TECH_LOW), /меньше 300 XAH/);
  assert.match(formatAlert(ALERT_TYPES.MENTION, { from: 'Lexx', text: 'hello' }), /You were mentioned in Space Hunt chat by Lexx: hello\. Open spacehunt\.space/);
  assert.match(formatAlertRu(ALERT_TYPES.MENTION, { from: 'Lexx', text: 'hello' }), /Тебя упомянули в чате Space Hunt, написал Lexx: hello\. Открой spacehunt\.space/);
});

test('opt-in starts with the captain only; mag-test is known but not opted in', () => {
  const opt = defaultOptIn();
  assert.equal(optedIn(opt, CAPTAIN_ADDRESS, 'alerts'), true);
  assert.equal(optedIn(opt, CAPTAIN_ADDRESS, 'mentions'), true);
  assert.equal(optedIn(opt, MAG_TEST_ADDRESS, 'alerts'), false);
  assert.equal(optedIn(opt, MAG_TEST_ADDRESS, 'mentions'), false);
  assert.equal(opt.known['mag-test'], MAG_TEST_ADDRESS);
});

test('mapNotify writes T-low, payout, review and crash to the captain', () => {
  const opt = defaultOptIn();
  const low = mapNotify('tech_budget', { what: 'T below 300 XAH, top up with memo tech' }, { opt });
  assert.equal(low[0].type, 'tech_low');
  assert.equal(low[0].to, captain);
  const up = mapNotify('tech_budget', { what: 'T restored' }, { opt });
  assert.equal(up[0].type, 'tech_restored');
  const pay = mapNotify('payout_fail', { addr: captain, why: 'hook' }, { opt });
  assert.equal(pay[0].type, 'payout_fail');
  const rev = mapNotify('pay_fail', { addr: captain, what: 'payment-unmatched' }, { opt });
  assert.equal(rev[0].type, 'payment_review');
  const cr = mapNotify('crash', { what: 'uncaughtException: boom' }, { opt });
  assert.equal(cr[0].type, 'crash');
});

test('mention to a known wallet is kept even if not opted in; in-chat is dropped', () => {
  const opt = defaultOptIn();
  const offline = mapMention({ id: 1, from: 'Lexx', channel: 'general', text: 'hey', to: MAG_TEST_ADDRESS, inChat: false }, opt);
  assert.equal(offline.to, MAG_TEST_ADDRESS);
  assert.equal(offline.type, 'mention');
  assert.equal(mapMention({ id: 1, from: 'Lexx', channel: 'general', text: 'hey', to: MAG_TEST_ADDRESS, inChat: true }, opt), null);
  const hit = mapMention({ id: 2, from: 'Lexx', channel: 'general', text: 'hey MAG', to: CAPTAIN_ADDRESS }, opt);
  assert.equal(hit.to, CAPTAIN_ADDRESS);
  assert.equal(hit.type, 'mention');
});

test('spool ingest dedupes and the leader sends once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eg-spool-'));
  const opt = defaultOptIn();
  const ev = mapSessionCancel({ sid: 7, why: 'empty session cancelled', tx: 'ABCD' }, opt);
  writeEvent(ev, dir);
  writeEvent(ev, dir); // duplicate file name
  const gw = createMockGateway({ registered: [captain] });
  const state = emptyQueueState();
  state.lastHeartbeatAt = 9_000_000;
  state.lastHeartbeatHour = heartbeatId(9_000_000);
  const bot = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => 9_000_000, heartbeatMs: 3_600_000, log: () => {} });
  bot.touch(9_000_000);
  const a = ingestSpool(bot, dir);
  assert.equal(a.ingested, 1);
  const b = ingestSpool(bot, dir);
  assert.equal(b.ingested, 0);
  await gw.connect();
  const flush = await bot.flush(9_000_000);
  assert.equal(flush.sent, 1);
  assert.match(gw.messages()[0].text, /Session 7 was cancelled/);
  rmSync(dir, { recursive: true, force: true });
});

test('daily digest maps to a stable id per calendar day', () => {
  const ev = mapDigest({ day: '2026-11-20', until: '09:00', lines: [['Hunts started', 2]] });
  assert.equal(ev.id, 'digest-2026-11-20');
  assert.equal(ev.type, 'digest');
});
