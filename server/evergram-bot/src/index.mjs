#!/usr/bin/env node
/**
 * CLI. Default: mock demo only. Never opens a live socket, never reads
 * the game relayer key, never signs or sends on the ledger.
 */
import { createBot } from './bot.mjs';
import { createMockGateway } from './mock-gateway.mjs';
import { emptyQueueState } from './queue.mjs';
import { ALERT_TYPES } from './constants.mjs';
import { assertLiveAllowed, looksLikeLiveGateway } from './safety.mjs';
import { redactAddress } from './keys.mjs';

function help() {
  return [
    'Space Hunt Evergram alert bot (sidecar).',
    '',
    '  node src/index.mjs --help     this text',
    '  node src/index.mjs --demo     in-memory mock only, no network',
    '',
    'Live connect to a real Evergram gateway is disabled in this build.',
    'A first real test message to the captain needs an explicit «да».',
    'This program will not read the game relayer key file.',
  ].join('\n');
}

function demo() {
  const captain = 'rTESTCaptainDemoAddr11111111111111';
  const player = 'rTESTPlayerDemoAddr22222222222222';
  const gw = createMockGateway({ registered: [captain, player] });
  const state = emptyQueueState();
  const bot = createBot({
    state,
    gateway: gw,
    myPub: 'node-a',
    captainAddress: captain,
    heartbeatMs: 1, // demo only
    now: () => Date.now(),
    log: () => {},
  });
  return (async () => {
    await gw.connect();
    bot.touch();
    bot.enqueueAlert({ id: 'demo-tech-low', type: ALERT_TYPES.TECH_LOW, to: captain });
    const r = await bot.flush();
    const sent = gw.messages();
    console.log('demo mock only; sent', r.sent, 'message(s) to', redactAddress(captain), 'via', gw.url);
    console.log('types:', sent.map((m) => m.text.slice(0, 40)).join(' | '));
    await gw.disconnect();
  })();
}

const args = process.argv.slice(2);
if (args.includes('--help') || args.length === 0) {
  console.log(help());
  process.exit(0);
}
if (args.includes('--demo')) {
  demo().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
} else if (args.includes('--live')) {
  try {
    assertLiveAllowed({
      url: process.env.EVERGRAM_GATEWAY_URL,
      allowLive: false,
      relayerFile: process.env.SHEVR_RELAYER_FILE,
    });
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  console.error('live mode is not compiled into this build');
  process.exit(2);
} else {
  console.log(help());
  if (looksLikeLiveGateway(process.env.EVERGRAM_GATEWAY_URL || '')) {
    console.error('EVERGRAM_GATEWAY_URL is set, but live connect is refused.');
    process.exit(2);
  }
  process.exit(0);
}
