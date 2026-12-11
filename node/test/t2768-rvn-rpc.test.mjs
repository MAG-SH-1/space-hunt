// t2768 (Lexx 23:06 Kyiv 11.12): rvnInflow RPC fallback, same pattern as evr-caps (RpcFailover). Primary rate-limited / timing out -> fallback answers.
import { RvnInflow } from '../src/rvn-inflow.mjs';
import { RpcFailover } from '../src/evr-caps.mjs';
import { readFileSync } from 'node:fs';
let fails = 0, n = 0; const ok = (name, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + name + (x ? '  ' + x : '')); };
const mk = (name, behaviour, log) => ({ name, call: async (m) => { log.push(name + ':' + m); return behaviour(m); } });
const good = m => m === 'account_info' ? { account_data: { Balance: '7000000' } } : m === 'ledger' ? { ledger: { ledger_index: 123 } } : {};
const limited = () => { throw Object.assign(new Error('Rate limit exceeded for your source address, retry in ~500 ms'), { rpc: 'slowDown' }); };
const timeout = () => { throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }); };
const relayer = { address: 'rRelayer' };
{ const log = [], fo = new RpcFailover({ endpoints: [mk('primary', limited, log), mk('fallback', good, log)], sleep: async () => {} });
  const r = new RvnInflow({ relayer, rpcs: fo });
  const d = await r.walletDrops(), l = await r.validatedLedger().catch(e => 'ERR ' + e.message);
  ok('primary rate-limited -> fallback answers walletDrops', d === 7000000, String(d));
  ok('... and the ledger read', JSON.stringify(l).includes('123') || l === 123, JSON.stringify(l));
  ok('calls went primary then fallback', log[0].startsWith('primary:') && log[1].startsWith('fallback:'), log.join(' '));
  const st = r.status().rpc; ok('status().rpc shows failover stats', st && st.failovers >= 1 && st.endpoints.length === 2, JSON.stringify(st && { f: st.failovers, a: st.active })); }
{ const log = [], fo = new RpcFailover({ endpoints: [mk('primary', timeout, log), mk('fallback', good, log)], sleep: async () => {} });
  const r = new RvnInflow({ relayer, rpcs: fo });
  const d = await r.walletDrops();
  ok('primary timing out -> fallback answers', d === 7000000 && log.some(x => x.startsWith('fallback:')), log.join(' ')); }
{ const log = [], fo = new RpcFailover({ endpoints: [mk('primary', good, log), mk('fallback', good, log)], sleep: async () => {} });
  const r = new RvnInflow({ relayer, rpcs: fo }); await r.walletDrops();
  ok('primary healthy -> fallback not used', log.length === 1 && log[0].startsWith('primary:'), log.join(' ')); }
{ const r = new RvnInflow({ relayer, rpc: async () => ({ account_data: { Balance: '5' } }) });
  ok('no rpcs -> single rpc as before', (await r.walletDrops()) === 5 && r.status().rpc === 'single'); }
{ const log = [], fo = new RpcFailover({ endpoints: [mk('primary', limited, log), mk('fallback', limited, log)], sleep: async () => {}, budgetMs: 1000 });
  const r = new RvnInflow({ relayer, rpcs: fo }); const d = await r.walletDrops().catch(() => 'threw');
  ok('all endpoints limited -> old failure path (null / throw), no hang', d === null || d === 'threw', String(d)); }
{ const s = readFileSync(new URL('../scripts/node-main.mjs', import.meta.url), 'utf8');
  ok('node-main wires RvnInflow with failoverFromUrls [RPC, xahau.network, xahau.org]', /relayer: opsRelayer, rpc, rpcs: failoverFromUrls\(\[RPC, \.\.\.\(mainnetRpc \? \['https:\/\/xahau\.network', 'https:\/\/xahau\.org'\]/.test(s)); }
console.log(`t2768-rvn-rpc: ${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
