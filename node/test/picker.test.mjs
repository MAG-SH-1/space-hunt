import { readFileSync, writeFileSync } from 'node:fs';
import { HostPicker, normalize } from '../picker/host-picker.mjs';
import { SignalBus } from '../src/signals.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const now = 1_800_000_000;
const H = (a, c, o = {}) => ({ address: a, countryCode: c, uriTokenId: 'X', active: true, maxInstances: 3, activeInstances: 1, lastHeartbeatIndex: now - 600, version: '1.0.0', hostReputation: 240, leaseAmount: '0.0001', ...o });
const hosts = [
  H('rA', 'FR'), H('rB', 'FR', { hostReputation: 250 }), H('rC', 'DE'), H('rD', 'US', { leaseAmount: '0.0002' }), H('rE', 'NL'), H('rF', 'JP'), H('rG', 'SG'),
  H('rFull', 'CA', { activeInstances: 3 }), H('rOld', 'CA', { version: '0.9.9' }), H('rRep', 'CA', { hostReputation: 150 }), H('rStale', 'CA', { lastHeartbeatIndex: now - 9000 }),
  H('rCap', 'CA', { leaseAmount: '0.01' }), H('rMkt', 'BR', { leaseAmount: '0.0009' }), H('rOff', 'CA', { active: false }), H('rNoReg', 'CA', { uriTokenId: '' }),
];
const P = new HostPicker({ hardCap: 0.0027, avgMult: 1.5 });
const r = P.pick(hosts, { want: 5, nowS: now, nowMs: now * 1000 });
ok('filter: full, old, low-rep, stale, over-cap, inactive and unregistered hosts are dropped with a reason', ['no free slot', 'old version', 'low reputation', 'stale heartbeat', 'above hard cap', 'inactive', 'not registered'].every(k => r.reasons[k] === 1), JSON.stringify(r.reasons));
ok('price: live market average x1.5 below the hard cap excludes the expensive host', r.limit < 0.001 && !r.picks.some(h => h.address === 'rMkt') && r.reasons['above market limit'] === 1, `limit ${r.limit.toFixed(7)} (avg ${r.market.mean.toFixed(7)})`);
ok('diversity: 5 picks, 5 different countries, best reputation first in a country', r.picks.length === 5 && new Set(r.picks.map(h => h.country)).size === 5 && r.picks[0].address === 'rB' && !r.picks.some(h => h.address === 'rA'), r.picks.map(h => h.address + '/' + h.country).join(' '));
const r2 = P.pick(hosts, { want: 5, nowS: now, nowMs: now * 1000, leased: [{ address: 'rB', country: 'FR' }] });
ok('already leased host and its country are skipped', !r2.picks.some(h => h.country === 'FR'), r2.picks.map(h => h.address).join(' '));
// ledger outcomes
const txRej = { meta: { TransactionResult: 'tecHOOK_REJECTED', HookExecutions: [{ HookExecution: { HookAccount: 'rshunt', HookResult: 1, HookReturnString: Buffer.from('SHEVR-L: host heartbeat too old').toString('hex') } }] } };
const o1 = HostPicker.readOutcome(txRej);
ok('rejection reason read from tx meta HookReturnString', !o1.ok && /heartbeat too old/.test(o1.reason), o1.reason);
const txHost = { meta: { TransactionResult: 'tesSUCCESS' }, Memos: [{ Memo: { MemoType: Buffer.from('evnAcquireError').toString('hex'), MemoData: Buffer.from('NO_CAPACITY').toString('hex') } }] };
const o2 = HostPicker.readOutcome(txHost);
ok('host-side refusal read from the evnAcquireError memo', !o2.ok && /NO_CAPACITY/.test(o2.reason), o2.reason);
ok('tesSUCCESS without error memo = ok', HostPicker.readOutcome({ meta: { TransactionResult: 'tesSUCCESS' } }).ok);
// cooldown + streak
const sent = []; const bus = new SignalBus({ sink: m => sent.push(m) });
const P2 = new HostPicker({ maxStreak: 3, signals: bus, node: { id: 1, isLeader: () => true } });
const t0 = now * 1000;
P2.record({ address: 'rB' }, o1, t0);
const r3 = P2.pick(hosts, { want: 5, nowS: now, nowMs: t0 + 1000 });
ok('cooldown: a host that rejected us is not picked again for 6 h', !r3.picks.some(h => h.address === 'rB') && r3.reasons.cooldown === 1);
const r4 = P2.pick(hosts, { want: 5, nowS: now, nowMs: t0 + 7 * 3600e3 });
ok('cooldown expires', r4.picks.some(h => h.address === 'rB'));
P2.record({ address: 'rA' }, { ok: true }, t0);
ok('a success resets the streak', P2.streak === 0);
P2.record({ address: 'rC' }, o1, t0); P2.record({ address: 'rD' }, o2, t0); const last = P2.record({ address: 'rE' }, o1, t0);
ok('3 rejections in a row: picker stops and sends one REJECT_STREAK alert', last.stopped && P2.stopped && sent.length === 1 && sent[0].kind === 'REJECT_STREAK' && /3 rejections/.test(sent[0].text), sent[0] && sent[0].text);
ok('stopped picker returns no hosts until reset', P2.pick(hosts, { nowS: now }).stopped === true && (P2.reset(), !P2.pick(hosts, { nowS: now, nowMs: t0 + 7 * 3600e3 }).stopped));
// read-only run on the real mainnet registry snapshot
const all = JSON.parse(readFileSync('/workspace/evernode-test/mainnet-hosts.json'));
const snapNow = Math.max(...all.map(h => +h.lastHeartbeatIndex || 0));
const PR = new HostPicker({ hardCap: 0.0027, avgMult: 1.5, minReputation: 200 });
const real = PR.pick(all, { want: 5, nowS: snapNow });
ok('mainnet snapshot (6004 hosts, read-only): 5 hosts picked in 5 countries under the cap', real.picks.length === 5 && new Set(real.picks.map(h => h.country)).size === 5 && real.picks.every(h => h.price <= 0.0027), `eligible ${real.eligible}, market avg ${real.market && real.market.mean.toExponential(3)} EVR/moment, limit ${real.limit.toExponential(3)}`);
console.log('picks:', real.picks.map(h => `${h.address} ${h.country} rep ${h.reputation} ${h.price} EVR ${h.max - h.used} free`).join('\n       '));
console.log('drop reasons:', JSON.stringify(real.reasons));
const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./results-picker.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results, mainnet: { snapNow, picks: real.picks, reasons: real.reasons, limit: real.limit, market: real.market } }, null, 1));
console.log(`\nhost picker: ${pass}/${results.length} passed`); process.exitCode = fails ? 1 : 0;

// t1980u: verified evrPanel preference + fallback
{
  const { HostPicker: HP, fetchHosts } = await import('../picker/host-picker.mjs');
  const now = Math.floor(Date.now() / 1000);
  const H = (a, cc, price, v, asn) => ({ address: a, countryCode: cc, active: 1, maxInstances: 3, activeInstances: 1, lastHeartbeatIndex: now - 60, version: '1.0.0', hostReputation: 252, leaseAmount: String(price), uriTokenId: 'X', verifiedEvrPanel: v, asnNumber: asn });
  const hosts = [H('rS1', 'US', 0.0005, 0, 1), H('rS2', 'DE', 0.0005, 0, 2), H('rS3', 'FR', 0.0005, 0, 3), H('rV1', 'NL', 0.01, 1, 4), H('rV2', 'SG', 0.01, 1, 5), H('rV3', 'FI', 0.012, 1, 6), H('rV4', 'JP', 0.01, 1, 4), H('rV5', 'CA', 0.01, 1, 4)];
  const p = new HP({ hardCap: 0.011 }); const r = p.pick(hosts, { want: 5 });
  const ad = r.picks.map(h => h.address);
  ok('verified evrPanel first (above market limit, within hard cap), 0.012 dropped, max 2 per ASN, rest standard', ad[0].startsWith('rV') && ad.includes('rV1') && ad.includes('rV2') && !ad.includes('rV3') && r.picks.filter(h => h.asn === 4).length <= 2 && ad.length === 5 && ad.some(a => a.startsWith('rS')), ad.join(' '));
  const p0 = new HP({ hardCap: 0.011, preferVerified: false }); const r0 = p0.pick(hosts, { want: 5 });
  ok('preferVerified=false keeps the old market-limit behaviour', r0.picks.every(h => !h.verified), r0.picks.map(h => h.address).join(' '));
  const fb = await fetchHosts({ standard: async () => hosts.slice(0, 3), fetchImpl: async () => { throw new Error('down'); } });
  ok('evernode.app down -> standard list', fb.source === 'standard' && fb.hosts.length === 3, fb.fallbackReason);
  const ev = await fetchHosts({ standard: async () => [], fetchImpl: async () => ({ json: async () => ({ hosts: hosts, hasMore: false }) }) });
  ok('evernode.app up -> its list', ev.source === 'evernode.app' && ev.hosts.length === 8, ev.source);
}
