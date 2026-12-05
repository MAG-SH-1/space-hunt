// t1839: shared Xahau RPC quota handling — detect units-quota / tooBusy, wait, then try the next URL.
// Does not change .env. Only public https? URLs already configured on the caller are used.

export function isQuotaError(err) {
  const s = String((err && err.message) || err || '');
  return /units quota|rate limit|tooBusy|too busy|slowDown/i.test(s);
}

export function quotaRetryMs(err, { max = 8000, fallback = 1500 } = {}) {
  const s = String((err && err.message) || err || '');
  const m = s.match(/retry in ~?(\d+)\s*ms/i);
  if (m) return Math.min(max, Math.max(200, Number(m[1])));
  return fallback;
}

export function rpcUrlList(...sources) {
  const out = [];
  for (const src of sources) {
    const parts = Array.isArray(src) ? src : String(src || '').split(',');
    for (const p of parts) {
      const u = String(p || '').trim();
      if (/^https?:\/\//i.test(u) && !out.includes(u)) out.push(u);
    }
  }
  return out;
}

export function ledgerStatsError(err) {
  const busy = isQuotaError(err);
  return { error: busy ? 'ledger-busy' : 'ledger-unavailable', quota: busy };
}

export function createRpcGuard({ now = Date.now, sleep = ms => new Promise(r => setTimeout(r, ms)), maxWaitMs = 8000 } = {}) {
  let blockedUntil = 0;
  function blockedFor() { return Math.max(0, blockedUntil - now()); }
  function note(err) {
    if (!isQuotaError(err)) return;
    const w = quotaRetryMs(err, { max: maxWaitMs });
    blockedUntil = Math.max(blockedUntil, now() + w);
  }
  async function beforeCall() {
    const w = Math.min(maxWaitMs, blockedFor());
    if (w > 0) await sleep(w);
  }
  return { blockedFor, note, beforeCall };
}

// Try each configured URL: on a quota error wait (once) and retry the same URL, then fall through to the next URL.
export async function callWithQuotaFallback(urls, fn, { guard, attemptsPerUrl = 2 } = {}) {
  const list = rpcUrlList(urls);
  if (!list.length) throw new Error('rpc');
  let last;
  for (const url of list) {
    for (let i = 0; i < Math.max(1, attemptsPerUrl); i++) {
      if (guard) await guard.beforeCall();
      try {
        return await fn(url);
      } catch (e) {
        last = e;
        if (guard) guard.note(e);
        if (!isQuotaError(e)) break;
      }
    }
  }
  throw last || new Error('rpc');
}
