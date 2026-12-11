// t2764 (captain 22:57 Kyiv 11.12 via Lexx): lease price ceiling escalation. Base 0.011; if no healthy host fits, step up to 0.022 (2x), never above; cheapest healthy host.
import { HostPicker, ceilingSteps, HARD_MAX_EVR } from '../picker/host-picker.mjs';
import { pickHostVia, hostExcluded, EXCLUDE_HOSTS } from '../src/autolease.mjs';
let fails = 0, n = 0; const ok = (name, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + name + (x ? '  ' + x : '')); };
const now = 1_800_000_000;
const H = (a, c, price, o = {}) => ({ address: a, countryCode: c, uriTokenId: 'X', active: true, maxInstances: 3, activeInstances: 1, lastHeartbeatIndex: now - 600, version: '1.0.0', hostReputation: 240, leaseAmount: String(price), ...o });
const opt = (o = {}) => ({ want: 5, nowS: now, nowMs: now * 1000, ...o });
ok('steps 0.011 -> 0.022 in 4 steps', JSON.stringify(ceilingSteps(0.011, 0.022)) === JSON.stringify([0.011, 0.01375, 0.0165, 0.01925, 0.022]), JSON.stringify(ceilingSteps(0.011, 0.022)));
ok('HARD_MAX_EVR = 0.022 and hardMax never above it', HARD_MAX_EVR === 0.022 && new HostPicker({ hardCap: 0.05, hardMax: 1 }).hardMax === 0.022 && new HostPicker({ hardCap: 0.011 }).hardMax === 0.022);
ok('hardMax = 2 x a lower hardCap', Math.abs(new HostPicker({ hardCap: 0.005 }).hardMax - 0.01) < 1e-12);
// 1. 0.011 fits: base rule, no escalation
{ const P = new HostPicker({ hardCap: 0.011 });
  const r = P.pick([H('rA', 'FR', 0.009), H('rB', 'DE', 0.015), H('rC', 'NL', 0.02)], opt({ ppc: 0.022 }));
  ok('0.011 fits: picks only hosts <= 0.011, step 0, not escalated', r.step === 0 && !r.escalated && r.ceiling === 0.011 && r.picks.map(h => h.address).join() === 'rA', JSON.stringify({ c: r.ceiling, p: r.picks.map(h => h.address) })); }
// 2. escalation: nothing <= 0.011 -> first step that has a host, cheapest first
{ const P = new HostPicker({ hardCap: 0.011 });
  const r = P.pick([H('rB', 'DE', 0.015), H('rC', 'NL', 0.0162), H('rD', 'US', 0.021), H('rE', 'JP', 0.012, { hostReputation: 150 })], opt({ ppc: 0.022 }));
  ok('escalation: no healthy host at 0.011 -> ceiling 0.0165, cheapest first, low-rep host never', r.escalated && r.ceiling === 0.0165 && r.picks.map(h => h.address).join() === 'rB,rC', JSON.stringify({ c: r.ceiling, p: r.picks.map(h => h.address + '@' + h.price), why: r.reasons })); }
{ const P = new HostPicker({ hardCap: 0.011 });
  const r = P.pick([H('rD', 'US', 0.0215)], opt({ ppc: 0.022 }));
  ok('escalation reaches the top step 0.022 for a 0.0215 host', r.escalated && r.ceiling === 0.022 && r.picks.length === 1, JSON.stringify({ c: r.ceiling })); }
// 3. 0.022 hard cap: never above
{ const P = new HostPicker({ hardCap: 0.011 });
  const r = P.pick([H('rX', 'US', 0.0221), H('rY', 'DE', 0.03)], opt({ ppc: 0.05 }));
  ok('0.022 cap: hosts above 0.022 are never picked, even if the hook PPC were higher', r.picks.length === 0 && r.reasons['above hard cap'] === 2, JSON.stringify(r.reasons)); }
{ const P = new HostPicker({ hardCap: 0.011, hardMax: 0.5 });
  const r = P.pick([H('rX', 'US', 0.0225)], opt({ ppc: 1 }));
  ok('0.022 cap holds even with hardMax 0.5 passed in', r.picks.length === 0, JSON.stringify(r.reasons)); }
// 4. hook PPC caps escalation (live PPC 0.011 today)
{ const P = new HostPicker({ hardCap: 0.011 });
  const r = P.pick([H('rB', 'DE', 0.015)], opt({ ppc: 0.011 }));
  ok('live hook PPC 0.011: no escalation above it (host 0.015 not picked)', r.picks.length === 0 && JSON.stringify(r.ceilings) === '[0.011]', JSON.stringify({ c: r.ceilings, why: r.reasons })); }
// 5. base market-limit rule unchanged when something fits
{ const P = new HostPicker({ hardCap: 0.011, preferVerified: false });
  const r = P.pick([H('rA', 'FR', 0.001), H('rB', 'DE', 0.001), H('rC', 'NL', 0.0105)], opt({ ppc: 0.022 }));
  ok('base step keeps the market limit (expensive 0.0105 dropped when cheap hosts exist)', !r.escalated && !r.picks.some(h => h.address === 'rC'), JSON.stringify(r.reasons)); }
// 6. blacklist
const BL = 'rJbhgpnn9tFPAcdrBDZniK79u6s542s5By';
ok('blacklisted host is in code EXCLUDE_HOSTS', EXCLUDE_HOSTS.includes(BL) && hostExcluded({ address: BL }) && !hostExcluded({ address: 'rB' }));
// 7. pickHostVia: cheapest healthy host wins; escalates when base picks fail the ledger check; blacklist never; PPC from chain
const mkChain = (ppc, bad = []) => ({ hookParams: async () => ({ PPC: ppc }), hostCheck: async a => bad.includes(a) ? { why: 'no lease offer <= PPC' } : { rep: 240, messageKey: 'ED' + a, ltk: 'AA', country: 'XX' } });
const fh = list => async () => ({ source: 'test', hosts: list });
{ const P = new HostPicker({ hardCap: 0.011 });
  const b = await pickHostVia({ fetchHosts: fh([H('rA', 'FR', 0.010, { hostReputation: 250 }), H('rB', 'DE', 0.004), H(BL, 'US', 0.0001)]), picker: P, chain: mkChain(0.022), minAgeDays: 0 });
  ok('pickHostVia: cheapest healthy host wins at base; blacklisted host never', b && b.host === 'rB' && !b.escalated, JSON.stringify(b && { h: b.host, p: b.price })); }
{ const P = new HostPicker({ hardCap: 0.011 });
  const b = await pickHostVia({ fetchHosts: fh([H('rA', 'FR', 0.010), H('rB', 'DE', 0.018), H('rC', 'NL', 0.014)]), picker: P, chain: mkChain(0.022, ['rA']), minAgeDays: 0 });
  ok('pickHostVia: base host fails ledger check -> escalates, picks cheapest 0.014 at ceiling 0.01375..0.0165', b && b.host === 'rC' && b.escalated && b.ceiling === 0.0165 && P.lastPick.escalated, JSON.stringify(b && { h: b.host, c: b.ceiling })); }
{ const P = new HostPicker({ hardCap: 0.011 });
  const b = await pickHostVia({ fetchHosts: fh([H('rB', 'DE', 0.018)]), picker: P, chain: mkChain(0.011), minAgeDays: 0 });
  ok('pickHostVia: live PPC 0.011 -> no lease above 0.011 (null)', b === null && JSON.stringify(P.lastPick.ceilings) === '[0.011]', JSON.stringify(P.lastPick)); }
{ const P = new HostPicker({ hardCap: 0.011 });
  const b = await pickHostVia({ fetchHosts: fh([H('rZ', 'DE', 0.023), H(BL, 'US', 0.012)]), picker: P, chain: mkChain(0.022), minAgeDays: 0 });
  ok('pickHostVia: only 0.023 host and blacklisted host -> null (0.022 cap, blacklist)', b === null, JSON.stringify(P.lastPick && P.lastPick.reasons)); }
console.log(`t2764-ceiling: ${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
