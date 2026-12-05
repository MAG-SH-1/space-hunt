// t2123: zerp hosts never picked (domain glob + r-address + cluster.ops.excludeHosts)
import { pickHostVia, hostExcluded, EXCLUDE_HOSTS } from '../src/autolease.mjs';
let pass = 0, fail = 0; const ok = (n, c, x = '') => { if (c) { pass++; console.log('OK  ', n, x); } else { fail++; console.log('FAIL', n, x); } };
ok('default list has zerp', EXCLUDE_HOSTS.includes('evernode*.zerp.network'));
ok('evernode5.zerp.network excluded', hostExcluded({ domain: 'evernode5.zerp.network' }));
ok('EVERNODE12.ZERP.NETWORK excluded', hostExcluded({ domain: 'EVERNODE12.ZERP.NETWORK' }));
ok('lookalike suffix not excluded', !hostExcluded({ domain: 'evernode5.zerp.network.example.com' }) && !hostExcluded({ domain: 'evernode5.zerpxnetwork' }));
ok('other host fine', !hostExcluded({ domain: 'node2.evernodebyvirtum.xyz' }));
ok('address in list excluded', hostExcluded({ address: 'rABCDEFGHJKLMNPQRSTUVWXYZ12', domain: 'a.b' }, ['rABCDEFGHJKLMNPQRSTUVWXYZ12']));
const hosts = [{ address: 'rZ1', domain: 'evernode5.zerp.network', registrationTimestamp: 1, usability_status: 'usable', clusterable: '1' },
  { address: 'rZ2', domain: 'evernode9.zerp.network', registrationTimestamp: 1, usability_status: 'usable', clusterable: '1' },
  { address: 'rOK', domain: 'node.good.example', registrationTimestamp: 1 }, { address: 'rCF', domain: 'cfg.bad.example', registrationTimestamp: 1 }];
const seen = [];
const picker = { pick: (raw) => { seen.push(raw.map(h => h.address)); return { picks: raw }; }, record() {} };
const chain = { hostCheck: async a => ({ rep: 250, messageKey: 'k', ltk: 'l', country: 'XX' }) };
let best = await pickHostVia({ fetchHosts: async () => hosts, picker, chain, exclude: ['*.bad.example'] });
ok('pick never sees zerp or config-excluded', !seen[0].includes('rZ1') && !seen[0].includes('rZ2') && !seen[0].includes('rCF') && best.host === 'rOK', JSON.stringify(seen[0]));
best = await pickHostVia({ fetchHosts: async () => hosts.slice(0, 2), picker, chain });
ok('only zerp available -> no pick', best === null);
console.log(JSON.stringify({ test: 'host-exclude t2123', pass, fail })); process.exit(fail ? 1 : 0);
