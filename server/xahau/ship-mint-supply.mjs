// t1117/t1118: cumulative mint counter from the live ship-mint hook.
// minted = HookState key "CNT" (uint32 BE) on the issuer namespace — last serial issued.
// max    = HookParameter "NUM": account-level Hook override first, else the installed HookDefinition default (uint32 BE).
// t1216: the hook hash is NOT cached forever. A SetHook replaces the HookDefinition (the old one is deleted when its
// ReferenceCount hits 0 → ledger_entry entryNotFound). readMax() re-discovers the installed hook on every max refresh and,
// on a failed/missing definition read, re-discovers once more and retries (bounded: MAX_REDISCOVER per refresh).
// Never invents values: on failure the snapshot is ok:false (lastGood kept separately).
// One shared poller; SSE watchers receive pushes only when the snapshot changes.
import { ticketConfig } from './config.mjs';
import { MAINNET_SHIP_ISSUER } from './ship-nfts.mjs';

export const CNT_KEY = '0000000000000000000000000000000000000000000000000000000000434E54';
export const POLL_MS_DEFAULT = 3000;
const NUM_NAME = Buffer.from('NUM').toString('hex').toUpperCase(); // 4E554D

function be32(hex) {
  const h = String(hex || '').replace(/\s+/g, '');
  if (!/^[0-9a-fA-F]{8}$/.test(h)) return null;
  return Number.parseInt(h, 16) >>> 0;
}

export function parseCntData(hookStateData) {
  return be32(hookStateData);
}

export function parseNumParam(hookParameters) {
  for (const row of hookParameters || []) {
    const p = row && (row.HookParameter || row);
    if (!p) continue;
    const name = String(p.HookParameterName || '').toUpperCase();
    if (name === NUM_NAME || name === 'NUM') return be32(p.HookParameterValue);
  }
  return null;
}

/** Build a public snapshot (no secrets). */
export function supplySnapshot({ ok, minted = null, max = null, issuer, network, networkId, ledger_index = null, source = null, error = null, stale = false, at = Date.now(), pollMs = POLL_MS_DEFAULT } = {}) {
  return {
    ok: !!ok,
    minted: ok && Number.isFinite(minted) ? minted : null,
    max: ok && Number.isFinite(max) ? max : null,
    issuer: issuer || null,
    network: network || null,
    networkId: networkId || null,
    ledger_index: ledger_index || null,
    source: source || null,
    error: error || null,
    stale: !!stale,
    at,
    pollMs,
  };
}

export function createShipMintSupply({
  cfg = ticketConfig(),
  issuer = process.env.SHIP_MINT_ISSUER || MAINNET_SHIP_ISSUER,
  fetchImpl = globalThis.fetch,
  pollMs = Number(process.env.SHIP_MINT_SUPPLY_POLL_MS) || POLL_MS_DEFAULT,
  autoStart = true,
} = {}) {
  let namespaceId = null;
  let hookHash = null;
  let hookParams = null;     // account-level Hooks[0].Hook.HookParameters (override), if any
  const MAX_REDISCOVER = 2;
  let cachedMax = null;
  let cachedMaxAt = 0;
  const MAX_CACHE_MS = 10 * 60 * 1000;
  let last = supplySnapshot({ ok: false, issuer, network: cfg.network, networkId: cfg.networkId, error: 'not-yet-fetched', pollMs });
  let timer = null;
  let inflight = null;
  const watchers = new Set(); // res objects or { push(fn) }

  async function rpc(method, params) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 8000);
    try {
      const r = await fetchImpl(cfg.rpc, {
        method: 'POST',
        signal: ac.signal,
        headers: { 'content-type': 'application/json', 'user-agent': 'space-hunt-mint-supply' },
        body: JSON.stringify({ method, params: [params] }),
      });
      const j = await r.json();
      const res = j.result || j;
      if (res.error) throw new Error(res.error_message || res.error);
      return res;
    } finally { clearTimeout(t); }
  }

  async function discoverHook() {
    const ai = await rpc('account_info', { account: issuer, ledger_index: 'validated' });
    const acc = ai.account_data || {};
    const nsList = acc.HookNamespaces || [];
    if (nsList.length) namespaceId = String(nsList[0]).toUpperCase();
    const objs = await rpc('account_objects', { account: issuer, type: 'hook', ledger_index: 'validated' });
    const hooks = ((objs.account_objects || [])[0] || {}).Hooks || [];
    const h0 = (hooks[0] && hooks[0].Hook) || {};
    const prev = hookHash;
    hookHash = h0.HookHash ? String(h0.HookHash).toUpperCase() : null;
    hookParams = h0.HookParameters || null;
    if (h0.HookNamespace) namespaceId = String(h0.HookNamespace).toUpperCase();
    if (prev && hookHash !== prev) { cachedMax = null; cachedMaxAt = 0; }   // hook replaced → drop cached NUM
    if (!hookHash) throw new Error('no-hook-hash');
    // t1762: right after a namespace reset (mainnet rMint t1334: CNT deleted, HookNamespaces absent until the next mint) the
    // namespace is only in the HookDefinition. Read it there; readMinted() then sees no CNT = 0 minted (authoritative).
    if (!namespaceId) { const d = await rpc('ledger_entry', { hook_definition: hookHash, ledger_index: 'validated' }); if (d && d.node && d.node.HookNamespace) namespaceId = String(d.node.HookNamespace).toUpperCase(); }
    if (!namespaceId) throw new Error('no-hook-namespace');
  }

  async function readMax(force = false) {
    if (!force && cachedMax != null && Date.now() - cachedMaxAt < MAX_CACHE_MS) return cachedMax;
    // Always confirm which hook is installed before (re)reading NUM — a cached hash may point at a deleted definition.
    await discoverHook();
    let lastErr = null;
    for (let attempt = 0; attempt < MAX_REDISCOVER; attempt++) {
      try {
        const override = parseNumParam(hookParams);
        const hd = await rpc('ledger_entry', { hook_definition: hookHash, ledger_index: 'validated' });
        const node = hd.node || {};
        if (!node.HookHash && !node.HookParameters) throw new Error('hook-definition-missing');
        const n = override != null ? override : parseNumParam(node.HookParameters);
        if (n == null) throw new Error('NUM-param-missing');
        cachedMax = n;
        cachedMaxAt = Date.now();
        if (node.HookNamespace) namespaceId = String(node.HookNamespace).toUpperCase();
        return n;
      } catch (e) {
        lastErr = e;
        if (/NUM-param-missing/.test(String(e && e.message))) break;   // definition is there, NUM truly absent → no retry
        cachedMax = null; cachedMaxAt = 0;
        if (attempt + 1 >= MAX_REDISCOVER) break;
        const before = hookHash;
        await discoverHook();   // definition replaced/deleted between reads → re-discover; retry ONLY if the installed hash changed
        if (hookHash === before) break;
      }
    }
    throw lastErr || new Error('hook-definition-unavailable');
  }

  async function readMinted() {
    if (!namespaceId) await discoverHook();
    let an;
    try {
      an = await rpc('account_namespace', {
        account: issuer,
        namespace_id: namespaceId,
        ledger_index: 'validated',
        limit: 400,
      });
    } catch (e) {   // t1762: empty namespace (no state ever / after reset) = 0 minted, not an error
      if (!/namespace not found/i.test(String(e && e.message))) throw e;
      an = { namespace_entries: [], ledger_index: null };
    }
    const entries = an.namespace_entries || [];
    const cnt = entries.find(e => String(e.HookStateKey || '').toUpperCase() === CNT_KEY);
    // No CNT yet → 0 minted (hook never issued); that is authoritative, not an error.
    const minted = cnt ? parseCntData(cnt.HookStateData) : 0;
    if (minted == null) throw new Error('CNT-parse-failed');
    return { minted, ledger_index: an.ledger_index || null };
  }

  function broadcast(snap) {
    const payload = `event: supply\ndata: ${JSON.stringify(snap)}\n\n`;
    for (const w of [...watchers]) {
      try {
        if (typeof w === 'function') w(snap);
        else if (w && w.write) w.write(payload);
      } catch (_) {
        watchers.delete(w);
      }
    }
  }

  async function refresh({ forceMax = false } = {}) {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        if (!namespaceId || !hookHash) await discoverHook();
        // NUM first (it may re-discover the hook / namespace), then CNT from the confirmed namespace.
        const max = await readMax(forceMax);
        const { minted, ledger_index } = await readMinted();
        const snap = supplySnapshot({
          ok: true,
          minted,
          max,
          issuer,
          network: cfg.network,
          networkId: cfg.networkId,
          ledger_index,
          source: 'hook-state:CNT+NUM',
          pollMs,
        });
        const changed = !last.ok || last.minted !== snap.minted || last.max !== snap.max || last.ledger_index !== snap.ledger_index;
        last = snap;
        if (changed) broadcast(snap);
        return snap;
      } catch (e) {
        const err = supplySnapshot({
          ok: false,
          minted: null,
          max: null,
          issuer,
          network: cfg.network,
          networkId: cfg.networkId,
          error: String(e && e.message || e),
          stale: false,
          pollMs,
        });
        // Keep prior good values only as lastGood (not as minted/max) so UI never shows stale as fresh.
        if (last.ok && last.minted != null) err.lastGood = { minted: last.minted, max: last.max, at: last.at, ledger_index: last.ledger_index };
        const changed = last.ok !== false || last.error !== err.error;
        last = err;
        if (changed) broadcast(err);
        return err;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  function start() {
    if (timer) return;
    timer = setInterval(() => { refresh().catch(() => {}); }, Math.max(1000, pollMs));
    refresh().catch(() => {});
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  /** Attach an SSE response; returns unsubscribe. Starts the shared poller. */
  function attachSse(res) {
    watchers.add(res);
    start();
    // Immediate snapshot (may be not-yet-fetched → client shows — until first ok).
    try { res.write(`event: supply\ndata: ${JSON.stringify(last)}\n\n`); } catch (_) {}
    return () => { watchers.delete(res); };
  }

  /** Test/helper: push a synthetic confirmed snapshot (does not touch the ledger). */
  function simulateConfirmed({ minted, max = cachedMax != null ? cachedMax : (last.max || 500), ledger_index = null } = {}) {
    cachedMax = max;
    cachedMaxAt = Date.now();
    const snap = supplySnapshot({
      ok: true,
      minted,
      max,
      issuer,
      network: cfg.network,
      networkId: cfg.networkId,
      ledger_index,
      source: 'simulated',
      pollMs,
    });
    last = snap;
    broadcast(snap);
    return snap;
  }

  if (autoStart) start();

  return {
    get: () => last,
    refresh,
    start,
    stop,
    attachSse,
    simulateConfirmed,
    pollMs,
    issuer,
    _test: { parseCntData, parseNumParam, be32, CNT_KEY, watchers, setLast: s => { last = s; }, expireMaxCache: () => { cachedMaxAt = 0; }, hookHash: () => hookHash },
  };
}
