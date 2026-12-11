(() => {
  const A = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
  const Q = 'https://xahau.network';
  const STATUS = 'https://spacehunt.space/cluster/status.json';
  const NSB = '2275C97536C097703093D1C36D13522A684140B56FFD46D8BB2868D4806FF149';
  const NSL = '8EF8A36C4E47E59C631239FBDE16BAB2FD892B0D7BFAC7D84754586301D4C169';
  const P = 946684800, W = 86400;
  const HOOK_TOPUP_DAY_CAP = 150, HOOK_TOPUP_NODE_CAP = 35;   // t2800: roster hook v8 (39598FA5) FGD / FND, XAH; update with the hook
  const $ = id => document.getElementById(id);
  const Z = d => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(d instanceof Date ? d : new Date(d));
  const F = t => Z(new Date((t + P) * 1e3));
  const X = d => (d / 1e6).toFixed(2);
  const rpc = async (m, p) => (await (await fetch(Q, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: m, params: [p] }) })).json()).result;
  const H = s => Uint8Array.from((s || '').match(/.{2}/g) || [], x => parseInt(x, 16));
  const be = (u, o, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + u[o + i]; return v; };
  const hx = u => [...u].map(x => x.toString(16).padStart(2, '0')).join('');
  const cid = u => { const c = 'abcdefghijklmnopqrstuvwxyz234567'; let b = '', x = 0, n = 0; for (const v of u) { x = x << 8 | v; n += 8; while (n >= 5) { n -= 5; b += c[x >> n & 31]; } } if (n) b += c[(x << 5 - n) & 31]; return 'b' + b; };
  async function ns(id) {
    const r = await rpc('account_namespace', { account: A, namespace_id: id, ledger_index: 'validated', limit: 400 }), o = [];
    for (const e of r.namespace_entries || []) { const h = e.HookState || e; if (h.HookStateKey) o.push([H(h.HookStateKey), H(h.HookStateData)]); }
    return o;
  }
  async function status() {
    try {
      const r = await fetch(STATUS, { cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json();
      if (!j || j.v !== 1) return null;
      return j;
    } catch { return null; }
  }

  document.body.innerHTML = `<style>
*{box-sizing:border-box;margin:0;padding:0}body{background:#0a1018;color:#e8f0f4;font:15px/1.4 sans-serif;padding:16px;max-width:980px;margin:auto}
h1{color:#00d4d4;font:700 24px/1.2 sans-serif}h1 small{color:#e8f0f4;font:16px sans-serif;margin-left:8px}
.sub,.m{color:#96a8b6;font-size:13px}h1+p{margin:4px 0 12px}
section{border:1px solid #00d4d4;border-radius:10px;padding:12px 14px;margin:0 0 12px}
h2{color:#00d4d4;font:700 13px/1 sans-serif;letter-spacing:.04em;margin:0 0 8px}
.bar{height:16px;background:#14202a;border-radius:4px;display:flex;overflow:hidden;margin:6px 0 12px}.bar i{background:#009196}.bar b{background:#dc8c28}
.row{display:flex;gap:28px;flex-wrap:wrap}.n{font:700 28px/1 sans-serif}.g{color:#40dc8c}.r{color:#ff5a5a}.a{color:#ffb040}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:720px){.grid{grid-template-columns:1fr}}
.dots,.nodes{display:flex;gap:12px;flex-wrap:wrap}.dots div,.node{text-align:center;font-size:12px}
.dots i,.node i{width:32px;height:32px;border-radius:50%;display:block;margin:0 auto 4px}
.node{border:1px solid #145;border-radius:8px;padding:8px 10px;min-width:92px}
.ok{background:#40dc8c}.no{background:#ff5a5a}.dim{background:#3a4450}
table{width:100%;border-collapse:collapse;font-size:13px}td{padding:3px 0}td:last-child{text-align:right}
#err{color:#ff5a5a}p{margin:0 0 8px}
  </style>
  <h1>SPACE HUNT <small>CLUSTER</small></h1>
  <p class=sub id=sub>rshunt · variant B</p>
  <p id=err></p>
  <section><h2>BANK BUCKETS</h2><div class=bar id=bar></div>
    <div class=row><div><div class=m>T technical</div><div class=n id=t>—</div></div>
    <div><div class=m>G game pool</div><div class=n id=g>—</div></div></div>
    <p class=m id=io></p></section>
  <div class=grid>
    <section><h2 id=rh>ROSTER</h2><div class=dots id=dots></div></section>
    <section><h2>NODES <span class=m id=mesh></span></h2><div class=nodes id=nodes><p class=m>Live node names appear when status.json is published. The panel does not need the cluster to load.</p></div></section>
  </div>
  <section><h2>PROCESSES</h2><div id=pr class=m>loading…</div></section>
  <section><h2>LEASES</h2><table id=ls></table></section>`;

  (async () => {
    try {
      const [ai, ln, bn, ls, st] = await Promise.all([
        rpc('account_info', { account: A, ledger_index: 'validated' }),
        rpc('account_lines', { account: A, ledger_index: 'validated' }),
        ns(NSB), ns(NSL), status()
      ]);
      const ad = ai.account_data, bal = +ad.Balance, now = (Date.now() / 1e3 | 0) - P;
      let evr = 0, rvn = 0;
      for (const l of ln.lines || []) { if (l.currency === 'EVR') evr = +l.balance; if (l.currency === 'RVN') rvn = +l.balance; }
      let G = 0, GB = 0, GV = 0, n = 0, M = 0, BC = 0, bk, kg = 0, kd = 0, has = [0, 0, 0, 0, 0], stb = [0, 0], lv = [0, 0, 0, 0, 0], lh = [];
      for (const [k, d] of bn) {
        const a = k[0], b = k[1], z = k[31];
        if (a === 71 && ![...k.slice(1, 31)].some(Boolean)) {
          if (z === 71) G = be(d, 0, 8); else if (z === 66) GB = be(d, 0, 8); else if (z === 86) GV = be(d, 0, 4);
        } else if (a === 66 && b === 75) bk = d;
        else if (a === 66 && b === 67) BC = be(d, 0, 4);
        else if (a === 75 && b === 78) n = d[0];
        else if (a === 75 && b === 77) M = d[0];
        else if (a === 75 && b === 107 && z < 5) has[z] = 1;
        else if (a === 75 && b === 115 && z < 2) stb[z] = 1;
        else if (a === 75 && b === 71 && d.length > 11) { kd = be(d, 0, 4); kg = be(d, 4, 8); }
      }
      for (const [k, d] of ls) {
        if (k[0] === 76 && k[1] === 86 && k[31] < 5) lv[k[31]] = be(d, 0, 4);
        if (k[0] === 76 && k[1] === 72) lh.push([hx(k.subarray(2, 6)).toUpperCase(), be(d, 0, 4)]);
      }
      const T = bal - G - GB, pt = 100 * T / (T + G || 1);
      $('bar').innerHTML = '<i style="width:' + pt + '%"></i><b style="width:' + (100 - pt) + '%"></b>';
      $('t').textContent = X(T) + ' XAH';
      $('g').textContent = X(G) + ' XAH';
      $('io').innerHTML = 'EVR <span class=g>' + evr.toFixed(2) + '</span> · RVN <span class=' + (rvn ? 'g' : 'm') + '>' + rvn.toFixed(2) + '</span> · native ' + X(bal) + ' · locked ' + X(GB);
      $('rh').textContent = 'ROSTER  ' + n + ' keys,  M = ' + M;
      const lab = { FCD524BB: 'x32', FFEF8FED: 'GB' };
      $('dots').innerHTML = has.map((h, i) => { const live = h && lv[i] + W >= now; return '<div><i class=' + (h ? live ? 'ok' : 'no' : 'dim') + '></i>K' + i + '<br>' + (h ? live ? 'LIVE' : 'STALE' : '—') + '</div>'; }).join('') + stb.map((h, i) => '<div><i class=' + (h ? 'ok' : 'dim') + '></i>S' + i + '<br>' + (h ? 'on' : 'empty') + '</div>').join('');

      if (st && Array.isArray(st.nodes) && st.nodes.length) {
        $('mesh').textContent = st.mesh ? ' · ' + (st.mesh.online ?? '?') + '/' + (st.mesh.voting ?? st.nodes.length) + ' online' : '';
        $('nodes').innerHTML = st.nodes.map(n => {
          const up = n.up === true, name = String(n.id || n.region || 'node').slice(0, 16);
          const region = n.region ? String(n.region).slice(0, 8) : '';
          const lease = n.lease ? String(n.lease).slice(0, 8) : '';
          return '<div class=node><i class=' + (up ? 'ok' : n.up === false ? 'no' : 'dim') + '></i><b>' + name + '</b><br>' + (region || '') + (lease ? '<br>' + lease : '') + '<br>' + (up ? 'up' : n.up === false ? 'down' : 'unknown') + '</div>';
        }).join('');
      } else {
        $('mesh').textContent = ' · status.json not published yet';
        $('nodes').innerHTML = '<p class=m>No live node list (cluster status file missing or nodes unreachable). Ledger figures above still load.</p>';
      }

      const fmtP = p => {
        const ev = (p.events || []).slice(0, 3).map(e => (e.id ? e.id + ' ' : '') + (e.kind || '') + (e.at ? ' ' + Z(e.at) : '')).join('; ');
        const at = p.at ? Z(p.at) : '';
        return [at, ev, p.detail || ''].filter(Boolean).join(' · ');
      };
      let vt = GV ? 'ledger ' + GV : '—';
      if (st && st.processes) {
        const v = st.processes.find(p => p.id === 'dailyV');
        if (v) vt = fmtP(v) || vt;
      }
      const top = (kd === (now / W | 0) ? X(kg) + ' XAH today' : 'no top-up today');
      let bks = 'no BK';
      if (bk && bk.length > 75) { const sh = hx(bk.subarray(8, 40)), c = cid(bk.subarray(40, 76)); bks = 'BC ' + BC + ' · ' + F(be(bk, 0, 8)) + ' · ' + c + ' · sha ' + sh.slice(0, 8) + '…' + sh.slice(-4); }
      const extra = (st && st.processes) ? st.processes.filter(p => p.id !== 'dailyV' && p.id !== 'backup' && p.id !== 'topup').map(p => '<p><b>' + (p.label || p.id) + '</b><br>' + (fmtP(p) || p.state || '') + '</p>').join('') : '';
      $('pr').innerHTML = '<p><b>Daily V</b><br>' + vt + '<br>RVN ' + rvn.toFixed(2) + ' · need ≥2 for follow-up</p><p><b>Filecoin BK</b><br>' + bks + '</p><p><b>Node top-ups</b><br>' + top + ' of ' + HOOK_TOPUP_DAY_CAP + '/day cap, ' + HOOK_TOPUP_NODE_CAP + '/node, auto from T</p>' + extra;
      lh.sort((a, b) => a[1] - b[1]);
      $('ls').innerHTML = lh.filter(([, t]) => t >= now - 21600).slice(0, 10).map(([id, t]) => { const exp = t < now, name = lab[id] ? id + '  ' + lab[id] : id; return '<tr><td>' + name + '</td><td class=' + (exp ? 'r' : 'g') + '>' + (exp ? 'expired' : 'until') + '  ' + F(t) + '</td></tr>'; }).join('') || '<tr><td class=m>none in window</td></tr>';
      $('sub').textContent = 'rshunt · variant B · ' + Z(new Date()) + (st && st.updated ? ' · status ' + Z(st.updated) : '');
      document.body.dataset.ok = 1;
      document.body.dataset.src = 'bundle';
    } catch (e) { $('err').textContent = String(e); }
  })();
})();
