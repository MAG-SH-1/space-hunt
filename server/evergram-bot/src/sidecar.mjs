#!/usr/bin/env node
/**
 * Evernode-ready sidecar: ingest the game spool, elect a leader, flush
 * Evergram messages. On the current VPS it runs as a separate process
 * (systemd space-hunt-evergram). It does not read SHEVR_RELAYER_FILE.
 *
 * Live send requires EVERGRAM_LIVE=1. Without it the process only
 * ingests and logs. Do not start this unit until the captain says «да».
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createBot } from './bot.mjs';
import { emptyQueueState, rememberChat } from './queue.mjs';
import { ingestSpool } from './ingest.mjs';
import { assertLiveAllowed } from './safety.mjs';
import { PRODUCTION_GATEWAY, CAPTAIN_ADDRESS, KNOWN_CHATS } from './constants.mjs';
import { loadOptIn, DEFAULT_SPOOL, DEFAULT_OPTIN } from '../../evergram-emit.mjs';
import { redactAddress } from './keys.mjs';
import { heartbeatId } from './alerts.mjs';

const SPOOL = process.env.EVERGRAM_SPOOL || DEFAULT_SPOOL;
const STATE_PATH = process.env.EVERGRAM_STATE || '/var/lib/space-hunt/evergram/sidecar-state.json';
const LIVE = process.env.EVERGRAM_LIVE === '1';
const TICK_MS = Number(process.env.EVERGRAM_TICK_MS || 5000);
const MY_PUB = process.env.EVERGRAM_NODE_PUB || 'vps-1';

function loadState() {
  try {
    if (existsSync(STATE_PATH)) {
      const j = JSON.parse(readFileSync(STATE_PATH, 'utf8'));
      if (j && typeof j === 'object') return j;
    }
  } catch {}
  return emptyQueueState();
}
function saveState(state) {
  try {
    mkdirSync(dirname(STATE_PATH), { recursive: true, mode: 0o770 });
    const tmp = STATE_PATH + '.tmp-' + process.pid;
    writeFileSync(tmp, JSON.stringify(state), { mode: 0o660 });
    renameSync(tmp, STATE_PATH);
  } catch (e) {
    console.warn('[evergram] state save', e.message);
  }
}

function seedChats(state) {
  for (const [addr, chatId] of Object.entries(KNOWN_CHATS)) rememberChat(state, addr, chatId);
}

async function mockGateway() {
  const { createMockGateway } = await import('./mock-gateway.mjs');
  const opt = loadOptIn();
  const registered = Object.keys(opt.wallets || {});
  const gw = createMockGateway({ registered });
  await gw.connect();
  return gw;
}

async function liveGateway() {
  const { createLiveGateway } = await import('./live-gateway.mjs');
  return createLiveGateway();
}

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('sidecar: ingest spool + flush. EVERGRAM_LIVE=1 to send. Never reads SHEVR_RELAYER_FILE.');
  process.exit(0);
}

const opt = loadOptIn();
const captain = opt.captainAddress || CAPTAIN_ADDRESS;
const state = loadState();
seedChats(state);
// t1863: skip the first-hour heartbeat so this install sends only the real boot/restart event (if any).
if (!state.lastHeartbeatAt) state.lastHeartbeatAt = Date.now();
// t1901: claim the current UTC hour without a catch-up send (works on Evernode too: Date.now only).
if (!state.lastHeartbeatHour) state.lastHeartbeatHour = heartbeatId(Date.now());

let gateway;
if (LIVE) {
  assertLiveAllowed({ url: process.env.EVERGRAM_GATEWAY_URL || PRODUCTION_GATEWAY, allowLive: true });
  gateway = await liveGateway();
} else {
  console.log('[evergram] dry run (EVERGRAM_LIVE is not 1); ingest only, no live send');
  gateway = await mockGateway();
}

const bot = createBot({
  state,
  gateway,
  myPub: MY_PUB,
  captainAddress: captain,
  log: (m) => console.log('[evergram]', m),
});
bot.touch();

let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const ing = ingestSpool(bot, SPOOL);
    bot.touch();
    const r = await bot.flush();
    if (ing.ingested || r.sent) {
      console.log('[evergram] ingested', ing.ingested, 'sent', r.sent, 'to', redactAddress(captain), r.skipped || '');
    }
    saveState(state);
  } catch (e) {
    console.warn('[evergram] tick', e.message);
  } finally {
    ticking = false;
  }
}

await tick();
const t = setInterval(() => { void tick(); }, TICK_MS);
if (t.unref) t.unref();
console.log('[evergram] sidecar running, spool', SPOOL, 'live', LIVE, 'node', MY_PUB);

function shutdown() {
  clearInterval(t);
  saveState(state);
  try { gateway.close && gateway.close(); } catch {}
  try { gateway.disconnect && gateway.disconnect(); } catch {}
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
