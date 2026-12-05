// SH+Evr admin view (read-only). Builds DOM with textContent only (CSP: no inline scripts, no innerHTML).
// t1813 M1: requires a live MAG/Lexx Xaman session from hunt.auth (same headers as server analytics).
let X = 'https://xahauexplorer.com/en/tx/';
const xah = d => (Number(d) / 1e6).toFixed(2);
const row = (tb, cells) => { const tr = document.createElement('tr'); for (const c of cells) { const td = document.createElement('td'); if (c && c.href) { const a = document.createElement('a'); a.href = c.href; a.textContent = c.text; a.target = '_blank'; td.append(a); } else td.textContent = c == null ? '' : String(c); tr.append(td); } tb.append(tr); };
function huntAuth() {
  try {
    const a = JSON.parse(localStorage.getItem('hunt.auth') || 'null');
    if (a && typeof a.address === 'string' && typeof a.sid === 'string' && a.sid && !String(a.sid).startsWith('ended-')) return a;
  } catch (_) {}
  return null;
}
async function load() {
  const auth = huntAuth();
  const authMsg = document.getElementById('authMsg');
  if (!auth) {
    if (authMsg) authMsg.textContent = 'Sign in as MAG or Lexx in the game, then reload this page.';
    return;
  }
  const r = await fetch('/api/shevr/status', { cache: 'no-store', credentials: 'same-origin', headers: { 'x-hunt-address': auth.address, 'x-hunt-sid': auth.sid } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) {
    if (authMsg) authMsg.textContent = r.status === 401 ? 'Session expired. Sign in as MAG or Lexx in the game, then reload.' : 'This page is only for MAG or Lexx.';
    return;
  }
  if (authMsg) authMsg.textContent = '';
  if (j.explorer) X = j.explorer;
  const h = document.querySelector('h1 small'); if (h) h.textContent = `(Xahau ${j.network || ''} · hook-controlled)`;
  document.getElementById('meta').textContent = j.pool ? `pool ${j.pool} · balance ${xah(j.balanceDrops)} XAH · locked / заблокировано ${xah(j.lockedDrops)} XAH · last SID ${j.lastSid} · hook ${j.hookV05 ? 'v0.5' : (j.hookHash ? String(j.hookHash).slice(0, 8) + '…' : '—')} · relayer ${j.relayer || '—'} · ${j.readOnly ? 'READ-ONLY' : 'active'}` : 'SH+Evr desk is off (SHEVR!=1)';
  const bkt = document.getElementById('buckets');
  if (bkt) {
    if (j.gamePoolDrops != null || j.techBudgetDrops != null) {
      bkt.textContent = `G (game pool / игровой пул): ${xah(j.gamePoolDrops)} XAH · T (tech budget / технический бюджет): ${xah(j.techBudgetDrops)} XAH · locked (заблокировано): ${xah(j.lockedDrops)} XAH · T-low (T мало): ${j.tLow ? '1' : '0'}`;
    } else bkt.textContent = 'G / T: —';
  }
  const s = document.querySelector('#sessions tbody'); s.textContent = '';
  for (const x of j.onLedgerSessions || []) row(s, [x.sid, x.status === 1 ? 'open' : 'sales closed', `${x.seats}/${x.cap}`, xah(x.bank), xah(x.treasure != null ? x.treasure : x.bonus), x.deadline]);
  const o = document.getElementById('owed'); o.textContent = '';
  for (const w of j.owed || []) { const li = document.createElement('li'); li.textContent = `${w.accountHex}: ${xah(w.drops)} XAH`; o.append(li); }
  const rv = document.querySelector('#review tbody'); if (rv) { rv.textContent = ''; for (const x of j.payoutReview || []) row(rv, [x.sid, x.address, x.drops, x.state, x.why, x.txid ? { href: X + x.txid, text: String(x.txid).slice(0, 12) + '…' } : '']); }
  const tb = document.querySelector('#ops tbody'); tb.textContent = '';
  for (const x of (j.recentOps || []).slice().reverse()) row(tb, [x.at, x.op, x.sid, x.result || '', x.tx ? { href: X + x.tx, text: x.tx.slice(0, 12) + '…' } : '']);
}
load(); setInterval(load, 5000);
