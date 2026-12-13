/* t2310 DRAFT (not deployed). Space Hunt: read-only ledger answers IN THE BROWSER for endpoints the DO server used to serve.
 * No server, no DO, no keys. Public Xahau JSON-RPC only (xahau.network / xahau.org send Access-Control-Allow-Origin: *;
 * page CSP connect-src already allows https:). Same JSON shapes as DO:
 *   GET /api/ship-mint-supply          -> { ok, minted, max, issuer, network, networkId, ledger_index, source:'hook-state:CNT+NUM', ... }
 *   EventSource /api/ship-mint-supply/watch -> 'supply' events (poll every POLL_MS while the tab is visible, push on change)
 *   GET /api/ship-nfts?address=r...    -> { ok, address, ships, ids, tokens, source:'chain:account_objects' }
 * minted = HookState "CNT" (uint32 BE) in the rMint hook namespace; max = HookParameter "NUM" (account override, else HookDefinition). */
(function (root) {
  'use strict';
  var ISSUER = 'rMintN287Tm38htZAV9Xn1Hkzqu1no1g49', NETWORK = 'mainnet', NETWORK_ID = 21337, POLL_MS = 10000, MAX_CACHE_MS = 600000, NFT_CACHE_MS = 60000;
  var CNT_KEY = '0000000000000000000000000000000000000000000000000000000000434E54', NUM_HEX = '4E554D';
  var V6 = /^https:\/\/violet-defeated-hoverfly-501\.mypinata\.cloud\/ipfs\/bafybeibqxio2s33lv74j4mtwkqxln2fvi4yt5x723heuexlshxepemysky\/(\d{4})\.json\?s=(\d{4,8})$/;
  var URI_V = /^spacehunt:ship:v(\d+):(\d{1,4})(?::(\d{1,8}))?$/i, URI_IPFS = /^ipfs:\/\/b[a-z2-7]{40,100}\/(\d{4})\.json#(\d{4,8})$/;
  function create(opts) {
    opts = opts || {};
    var rpcs = (opts.rpcs && opts.rpcs.length ? opts.rpcs : ['https://xahau.network', 'https://xahau.org']).slice();
    var fetchImpl = opts.fetchImpl || (root.fetch && root.fetch.bind(root)), now = opts.now || Date.now;
    var st = { ns: null, hash: null, params: null, max: null, maxAt: 0, last: null, inflight: null, nft: {}, watchers: [], timer: 0, rpcI: 0 };
    function be32(h) { h = String(h || ''); return /^[0-9a-fA-F]{8}$/.test(h) ? (parseInt(h, 16) >>> 0) : null; }
    function numParam(list) { for (var i = 0; i < (list || []).length; i++) { var p = list[i] && (list[i].HookParameter || list[i]); if (p && String(p.HookParameterName || '').toUpperCase() === NUM_HEX) return be32(p.HookParameterValue); } return null; }
    function rpc(method, params) {   // try each public RPC once, starting with the last one that worked
      var tries = 0;
      function one() {
        var url = rpcs[st.rpcI % rpcs.length];
        return fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: method, params: [params] }) })
          .then(function (r) { if (!r.ok) throw new Error('RPC HTTP ' + r.status); return r.json(); })
          .then(function (j) { var res = j.result || j; if (res.error && res.error !== 'entryNotFound' && res.error !== 'actNotFound') throw new Error(res.error_message || res.error); return res; })
          .catch(function (e) { if (++tries < rpcs.length) { st.rpcI++; return one(); } throw e; });
      }
      return one();
    }
    function discover() {
      return rpc('account_objects', { account: ISSUER, type: 'hook', ledger_index: 'validated' }).then(function (o) {
        var h = (((o.account_objects || [])[0] || {}).Hooks || [])[0]; h = (h && h.Hook) || {};
        if (!h.HookHash) throw new Error('no-hook-hash');
        if (st.hash && st.hash !== h.HookHash) { st.max = null; st.maxAt = 0; }
        st.hash = String(h.HookHash).toUpperCase(); st.params = h.HookParameters || null; st.ns = h.HookNamespace ? String(h.HookNamespace).toUpperCase() : null;
        return rpc('ledger_entry', { hook_definition: st.hash, ledger_index: 'validated' });
      }).then(function (d) {
        var n = d.node || {}; if (!n.HookHash && !n.HookParameters) throw new Error('hook-definition-missing');
        if (!st.ns && n.HookNamespace) st.ns = String(n.HookNamespace).toUpperCase();
        var m = numParam(st.params); if (m == null) m = numParam(n.HookParameters); if (m == null) throw new Error('NUM-param-missing');
        if (!st.ns) throw new Error('no-hook-namespace');
        st.max = m; st.maxAt = now();
      });
    }
    function snap(ok, o) { o = o || {}; return { ok: !!ok, minted: ok ? o.minted : null, max: ok ? o.max : null, issuer: ISSUER, network: NETWORK, networkId: NETWORK_ID,
      ledger_index: o.ledger_index || null, source: ok ? 'hook-state:CNT+NUM' : null, error: o.error || null, stale: false, at: now(), pollMs: POLL_MS }; }
    function supply(fresh) {
      if (st.inflight) return st.inflight;
      if (!fresh && st.last && st.last.ok && now() - st.last.at < POLL_MS / 2) return Promise.resolve(st.last);
      st.inflight = (st.max == null || now() - st.maxAt > MAX_CACHE_MS || fresh ? discover() : Promise.resolve())
        .then(function () { return rpc('account_namespace', { account: ISSUER, namespace_id: st.ns, ledger_index: 'validated', limit: 400 }); })
        .then(function (an) {
          var e = (an.namespace_entries || []).filter(function (x) { return String(x.HookStateKey || '').toUpperCase() === CNT_KEY; })[0];
          var minted = e ? be32(e.HookStateData) : 0;   // no CNT (fresh/reset namespace) = 0 minted, like DO
          if (minted == null) throw new Error('CNT-parse-failed');
          return snap(true, { minted: minted, max: st.max, ledger_index: an.ledger_index });
        }, null)
        .catch(function (e) { var s = snap(false, { error: String(e && e.message || e) }); if (st.last && st.last.ok) s.lastGood = { minted: st.last.minted, max: st.last.max, at: st.last.at }; return s; })
        .then(function (s) {
          var ch = !st.last || st.last.ok !== s.ok || st.last.minted !== s.minted || st.last.max !== s.max || st.last.error !== s.error;
          st.last = s; st.inflight = null; if (ch) push(s); return s;
        });
      return st.inflight;
    }
    function push(s) { st.watchers.slice().forEach(function (w) { try { w(s); } catch (e) {} }); }
    function tick() { if (!st.watchers.length) { clearInterval(st.timer); st.timer = 0; return; } if (root.document && root.document.hidden) return; supply(false); }
    function watch(fn) { st.watchers.push(fn); if (st.last) setTimeout(function () { fn(st.last); }, 0); supply(false); if (!st.timer) st.timer = setInterval(tick, POLL_MS);
      return function () { st.watchers = st.watchers.filter(function (x) { return x !== fn; }); }; }
    function hexUtf8(h) { try { h = String(h || ''); var b = new Uint8Array(h.length / 2); for (var i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16); return new TextDecoder().decode(b); } catch (e) { return ''; } }
    function shipId(uri) { var s = String(uri || '').trim(); if (s.length > 256) return null; var m = s.match(URI_V), v = m ? null : (s.match(URI_IPFS) || s.match(V6)); if (!m && !v) return null;
      var id = Number(m ? m[2] : v[1]); return id >= 1 && id <= 99 ? id : null; }
    function nfts(addr, fresh) {
      if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(String(addr || ''))) return Promise.resolve({ ok: false, address: addr, error: 'bad-address', ships: [], ids: [] });
      var c = st.nft[addr]; if (!fresh && c && now() - c.at < NFT_CACHE_MS) return Promise.resolve(c.v);
      var objs = [];
      function page(marker) { var p = { account: addr, type: 'uri_token', ledger_index: 'validated', limit: 200 }; if (marker) p.marker = marker;
        return rpc('account_objects', p).then(function (r) { if (r.error === 'actNotFound') return; objs = objs.concat(r.account_objects || []); if (r.marker && objs.length < 2000) return page(r.marker); }); }
      return page(null).then(function () {
        var off = objs.filter(function (o) { return o.Issuer === ISSUER; }), by = {}, tokens = [];
        off.forEach(function (o) { var u = hexUtf8(o.URI), id = shipId(u); if (!id) return; tokens.push({ id: id, index: o.index }); if (!by[id]) by[id] = { id: id, uri: u, index: o.index, issuer: o.Issuer }; });
        var ships = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.id - b.id; });
        var v = { ok: true, address: addr, network: NETWORK, issuers: [ISSUER], source: 'chain:account_objects', ships: ships, ids: ships.map(function (s) { return s.id; }), tokens: tokens };
        st.nft[addr] = { at: now(), v: v }; return v;
      }, function (e) { return { ok: false, address: addr, error: String(e && e.message || e), ships: [], ids: [], source: 'chain:account_objects' }; });
    }
    function json(v, code) { return new Response(JSON.stringify(v), { status: code || 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }); }
    // returns a Promise<Response> for handled paths, else null
    function handle(url) {
      var p = url.pathname.replace(/\/+$/, ''), q = url.searchParams;
      if (p === '/api/ship-mint-supply') return supply(q.get('fresh') === '1').then(function (v) { return json(v); });
      if (p === '/api/ship-nfts') return nfts(String(q.get('address') || '').trim(), q.get('fresh') === '1').then(function (v) { return json(v, v.error === 'bad-address' ? 400 : 200); });
      return null;
    }
    function eventSource(url) {   // EventSource look-alike for /api/ship-mint-supply/watch
      var ls = {}, es = { readyState: 0, onopen: null, onmessage: null, onerror: null, url: String(url),
        addEventListener: function (t, f) { (ls[t] = ls[t] || []).push(f); }, removeEventListener: function (t, f) { ls[t] = (ls[t] || []).filter(function (x) { return x !== f; }); },
        close: function () { es.readyState = 2; if (un) un(); } }, un = null;
      setTimeout(function () { if (es.readyState === 2) return; es.readyState = 1; es.onopen && es.onopen({});
        un = watch(function (s) { var ev = { type: 'supply', data: JSON.stringify(s) }; (ls.supply || []).forEach(function (f) { try { f(ev); } catch (e) {} }); }); }, 0);
      return es;
    }
    return { handle: handle, eventSource: eventSource, supply: supply, nfts: nfts, watch: watch, _st: st, _shipId: shipId };
  }
  var api = { create: create, PATHS: /^\/api\/(ship-mint-supply(\/watch)?|ship-nfts)\/?$/ };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SH_LEDGER = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
/* t2091 Space Hunt static-page boot (Cloudflare Pages / IPFS). Classic script, FIRST in <head>, before every game script.
 * - installs shims at once (synchronously) so no game code changes: same-origin '/api/*' fetches, '/ws/*' sockets and the
 *   '/api/xaman-auth/watch' EventSource go to a live cluster node chosen by sh-discovery.js (signed list, roster-checked);
 * - '/api/xaman-auth*' goes to sh-xaman-qr.js (t2320 QR); start/poll hit the Pages Function; /session,/end,/watch are answered there
 *   (t2802: with the node's single-session registry via nodeFetch / DeferredES when the cluster has it);
 * - '/api/ship-mint', '/api/ship-mint-watch', '/api/xaman-pay/*' go to the Pages Function on this origin (t2320), with the session token;
 * - '/ws/hunt' uses window.SH_CLUSTER.socket() (client/cluster-socket.js) when the page provides it, else the node's wss /play;
 * - a call made before discovery finishes waits for it (fetch is async; sockets are DeferredSocket look-alikes);
 * - a node that fails (network error / 502 / 503 / 504) is skipped for 60 s and the next node is tried (idempotent GETs only).
 * No secrets here. Config: /sh-config.json (public), seed: /sh-nodes.seed.json, roster snapshot: /sh-roster.seed.json. */
(function (root) {
  'use strict';
  var NativeFetch = root.fetch && root.fetch.bind(root), NativeWS = root.WebSocket, NativeES = root.EventSource;
  var S = { nodes: [], bad: {}, ready: null, resolve: null, info: null, pkce: null, pkceReady: null, pkceResolve: null };
  try { root.addEventListener('sh-session-renewed', function () { S.commsTok = null; }); } catch (e) {}   // t2718u: after a renewal /ws/comms auths with the new session token, not a chat token tied to the old exp
  S.ready = new Promise(function (r) { S.resolve = r; }); S.pkceReady = new Promise(function (r) { S.pkceResolve = r; });
  function sameOrigin(u) { try { var x = new URL(u, root.location.href); return x.host === root.location.host ? x : null; } catch (e) { return null; } }
  function route(u) {   // -> {kind:'node'|'local'|'hunt'|'pass', path}
    var x = sameOrigin(u); if (!x) return { kind: 'pass' };
    var p = x.pathname + x.search;
    if (/^\/api\/xaman-auth(\/|\?|$)/.test(x.pathname)) return { kind: 'local', path: p, url: x };
    if (root.SH_LEDGER && root.SH_LEDGER.PATHS.test(x.pathname)) return { kind: 'ledger', path: p, url: x };   // t2310: mint supply / ship NFTs read from public Xahau RPC in the browser (no DO, no node)
    if (/^\/api\/(ship-mint|ship-mint-watch)\/?$/.test(x.pathname) || /^\/api\/xaman-pay\//.test(x.pathname)) return { kind: 'fn', path: p };   // t2320: Pages Function
    if (x.pathname === '/ws/hunt') return { kind: 'hunt', path: p };
    if (/^\/(api|ws)\//.test(x.pathname)) return { kind: 'node', path: p };
    return { kind: 'pass' };
  }
  var LEDGER = null; function ledger() { if (!LEDGER) LEDGER = root.SH_LEDGER.create({ fetchImpl: NativeFetch }); return LEDGER; }   // t2310
  function live() { var t = Date.now(); return S.nodes.filter(function (n) { return n.up !== false && !(S.bad[n.base] > t); }).concat(S.nodes.filter(function (n) { return n.up === false || S.bad[n.base] > t; })); }
  function markBad(n) { S.bad[n.base] = Date.now() + 60000; }
  function nodeFetch(path, init) {
    return S.ready.then(function () {
      var list = live(), i = 0, method = ((init && init.method) || 'GET').toUpperCase(), retry = method === 'GET' || method === 'HEAD';
      if (!list.length) return Promise.reject(new TypeError('Space Hunt: no cluster node reachable'));
      var opts = Object.assign({}, init || {}); delete opts.credentials; opts.mode = 'cors';   // nodes use no cookies
      var tok = S.pkce && S.pkce.bearer ? S.pkce.bearer() : null;   // t2120: the player's Xaman token proves the address to the node
      var hd0 = new Headers(opts.headers || {}), own = hd0.get('authorization');
      if (own && /^\/api\/comms\//.test(path)) { var ct = own.replace(/^Bearer\s+/i, ''); if (ct.split('.').length === 2) S.commsTok = ct; }   // t2124: chat token, reused as the /ws/comms auth frame
      if (tok && !own) hd0.set('authorization', 'Bearer ' + tok); opts.headers = hd0;
      function next() {
        var n = list[i++];
        return NativeFetch(n.base + path, opts).then(function (r) {
          if ((r.status === 502 || r.status === 503 || r.status === 504) && retry && i < list.length) { markBad(n); return next(); }
          return r;
        }, function (e) { markBad(n); if (retry && i < list.length) return next(); throw e; });
      }
      return next();
    });
  }
  // t2802 v5 strict: the QR module asks ONE named node for its session proof when the Function refused another node's proof (sh-xaman-qr sessionFetch)
  nodeFetch.bases = function () { return S.ready.then(function () { return live().map(function (n) { return n.base; }); }); };
  nodeFetch.at = function (base, path, init) {
    return S.ready.then(function () {
      var opts = Object.assign({}, init || {}); delete opts.credentials; opts.mode = 'cors';
      var hd = new Headers(opts.headers || {}), tok = S.pkce && S.pkce.bearer ? S.pkce.bearer() : null;
      if (tok && !hd.get('authorization')) hd.set('authorization', 'Bearer ' + tok); opts.headers = hd;
      return NativeFetch(base + path, opts);
    });
  };
  // WebSocket look-alike that opens the real socket once a node is known (and on failure of the first try, the next node)
  function DeferredSocket(path, protocols, maker) {
    var self = this; self.readyState = 0; self.url = path; self.protocol = ''; self.binaryType = 'blob'; self.bufferedAmount = 0;
    self.onopen = self.onmessage = self.onclose = self.onerror = null; self._q = []; self._ls = {}; self._closed = false;
    S.ready.then(function () {
      var list = live(), i = 0; if (!list.length) return self._fail();
      function attempt() {   // a node that closes before 'open' is marked bad and the next one is tried (each node once)
        if (self._closed) return; if (i >= list.length) return self._fail();
        var n = list[i++], ws, opened = false;
        try { ws = maker ? maker(n) : (protocols === undefined ? new NativeWS(n.ws + path) : new NativeWS(n.ws + path, protocols)); } catch (e) { markBad(n); return attempt(); }
        self._ws = ws; try { ws.binaryType = self.binaryType; } catch (e) {}
        ws.onopen = function (ev) { opened = true; self.readyState = 1; self.url = n.ws + path;
          if (/^\/ws\/comms/.test(path)) { var at = S.commsTok || (S.pkce && S.pkce.bearer ? S.pkce.bearer() : null); if (at) try { ws.send(JSON.stringify({ t: 'auth', token: at })); } catch (e) {} }   // t2124: browsers cannot send headers on a WebSocket
          self._q.splice(0).forEach(function (d) { ws.send(d); }); self._emit('open', ev); };
        ws.onmessage = function (ev) { self._emit('message', ev); };
        ws.onerror = function (ev) { if (opened) self._emit('error', ev); };
        ws.onclose = function (ev) { if (!opened) { markBad(n); self._ws = null; return attempt(); } self.readyState = 3; self._emit('close', ev); };
      }
      attempt();
    });
  }
  DeferredSocket.CONNECTING = 0; DeferredSocket.OPEN = 1; DeferredSocket.CLOSING = 2; DeferredSocket.CLOSED = 3;
  DeferredSocket.prototype.send = function (d) { if (this.readyState === 1 && this._ws) this._ws.send(d); else if (this.readyState === 0) this._q.push(d); else throw new Error('InvalidStateError'); };
  DeferredSocket.prototype.close = function (c, r) { this._closed = true; if (this._ws) try { this._ws.close(c, r); } catch (e) {} else { this.readyState = 3; this._emit('close', { code: c || 1000, reason: r || '' }); } };
  DeferredSocket.prototype.addEventListener = function (t, f) { (this._ls[t] = this._ls[t] || []).push(f); };
  DeferredSocket.prototype.removeEventListener = function (t, f) { this._ls[t] = (this._ls[t] || []).filter(function (x) { return x !== f; }); };
  DeferredSocket.prototype._emit = function (t, ev) { ev = ev || {}; var h = this['on' + t]; try { h && h.call(this, ev); } catch (e) { setTimeout(function () { throw e; }); } (this._ls[t] || []).slice().forEach(function (f) { try { f(ev); } catch (e) {} }); };
  DeferredSocket.prototype._fail = function () { this.readyState = 3; this._emit('error', {}); this._emit('close', { code: 1006, reason: 'no node' }); };
  function ShimWS(url, protocols) {
    var r = route(url);
    if (r.kind === 'node') return new DeferredSocket(r.path, protocols);
    if (r.kind === 'hunt') {
      if (root.SH_CLUSTER && typeof root.SH_CLUSTER.socket === 'function') return root.SH_CLUSTER.socket(url);
      return new DeferredSocket('/play', protocols);
    }
    return protocols === undefined ? new NativeWS(url) : new NativeWS(url, protocols);
  }
  ShimWS.CONNECTING = 0; ShimWS.OPEN = 1; ShimWS.CLOSING = 2; ShimWS.CLOSED = 3; if (NativeWS) ShimWS.prototype = NativeWS.prototype;
  function shimFetch(input, init) {
    var u = typeof input === 'string' ? input : (input && input.url) || String(input), r = route(u);
    if (r.kind === 'node') return nodeFetch(r.path, init);
    if (r.kind === 'ledger') { var h = ledger().handle(r.url); if (h) return h; return nodeFetch(r.path, init); }
    if (r.kind === 'fn') return S.pkceReady.then(function () { return fnFetch(r.path, init); });
    if (r.kind === 'local') return S.pkceReady.then(function () { return S.pkce ? S.pkce.handle(r.url, init || {}) : new Response(JSON.stringify({ live: false }), { status: 200, headers: { 'content-type': 'application/json' } }); });
    return NativeFetch(input, init);
  }
  function fnFetch(path, init) {   // t2320: same-origin Pages Function; adds the session token (+ Xaman push token, as DO tokenOf did)
    var o = Object.assign({}, init || {}), h = new Headers(o.headers || {}), q = S.pkce;
    var tok = q && q.bearer ? q.bearer() : null, ut = q && q.userToken ? q.userToken() : null;
    if (tok && !h.get('authorization')) h.set('authorization', 'Bearer ' + tok); if (ut && !h.get('x-xaman-user-token')) h.set('x-xaman-user-token', ut);
    var lp = q && q.licenceProof ? q.licenceProof() : null; if (lp && !h.get('x-sh-licence-proof')) h.set('x-sh-licence-proof', lp);   // t2802 v2: 24 h licence proof (used only when the ledger is unreadable)
    // t2802 v4: a new ticket / mint payload carries the node's signed session verdict (sh-xaman-qr sessionCheck); the Function cannot reach the nodes
    var pth = String(path).split('?')[0], need = String(o.method || 'GET').toUpperCase() === 'POST' && (pth === '/api/xaman-pay/ticket' || pth === '/api/ship-mint') && q && q.sessionFetch;
    if (!need) { o.headers = h; return NativeFetch(path, o); }
    // t2802 v5 strict: sessionFetch adds the headers and, on 401 unknown-node-key, retries once per other node with that node's proof
    return q.sessionFetch(function (sc) { var hh = new Headers(h); for (var k in sc) if (!hh.get(k)) hh.set(k, sc[k]); return NativeFetch(path, Object.assign({}, o, { headers: hh })); });
  }
  function ShimES(url, cfg) {
    var r = route(url);
    if (r.kind === 'local' && S.pkce) return S.pkce.eventSource(r.url);   // PKCE module loads in parallel with discovery
    if (r.kind === 'local') { var es = { readyState: 1, onopen: null, onmessage: null, onerror: null, close: function () { es.readyState = 2; }, addEventListener: function (t, f) { if (t === 'ok') setTimeout(function () { f({ data: '{}' }); }, 0); }, removeEventListener: function () {} }; return es; }
    if (r.kind === 'ledger') return ledger().eventSource(r.url);
    if (r.kind === 'node') { var d = new DeferredES(r.path, cfg); return d; }
    return new NativeES(url, cfg);
  }
  function DeferredES(path, cfg) { var self = this; self.readyState = 0; self._ls = []; self.onopen = self.onmessage = self.onerror = null;
    S.ready.then(function () { var n = live()[0]; if (!n || self._closed) return; var es = self._es = new NativeES(n.base + path, cfg); es.onopen = function (e) { self.readyState = 1; self.onopen && self.onopen(e); }; es.onmessage = function (e) { self.onmessage && self.onmessage(e); }; es.onerror = function (e) { self.readyState = es.readyState; self.onerror && self.onerror(e); }; self._ls.forEach(function (a) { es.addEventListener(a[0], a[1]); }); }); }
  DeferredES.prototype.addEventListener = function (t, f) { this._ls.push([t, f]); if (this._es) this._es.addEventListener(t, f); };
  DeferredES.prototype.removeEventListener = function (t, f) { this._ls = this._ls.filter(function (a) { return a[1] !== f; }); if (this._es) this._es.removeEventListener(t, f); };
  DeferredES.prototype.close = function () { this._closed = true; this.readyState = 2; if (this._es) this._es.close(); };
  // t2300c (avatars on nodes): XMLHttpRequest is used for the avatar / chat-image upload (progress bar) and was not routed, so it hit the
  // Pages origin. ShimXHR defers open() until a node is known, sends to that node with the session token (no cookies), else native.
  var NativeXHR = root.XMLHttpRequest;
  function ShimXHR() {
    var x = new NativeXHR(), o = x.open, sh = x.setRequestHeader, sd = x.send, st = { r: null, hd: [], m: 'GET', a: [] };
    x.open = function (m, u) { var r = route(u); st.r = r.kind === 'node' ? r : null; st.m = m; if (!st.r) return o.apply(x, arguments); st.a = [].slice.call(arguments, 2); };
    x.setRequestHeader = function (k, v) { if (!st.r) return sh.call(x, k, v); st.hd.push([k, v]); };
    x.send = function (body) {
      if (!st.r) return sd.call(x, body);
      S.ready.then(function () {
        var n = live()[0]; if (!n) { try { x.dispatchEvent(new Event('error')); } catch (e) {} if (x.onerror) x.onerror({}); return; }
        o.apply(x, [st.m, n.base + st.r.path].concat(st.a)); x.withCredentials = false;
        var own = false; st.hd.forEach(function (h) { if (/^authorization$/i.test(h[0])) own = true; sh.call(x, h[0], h[1]); });
        var tok = S.pkce && S.pkce.bearer ? S.pkce.bearer() : null; if (tok && !own) sh.call(x, 'authorization', 'Bearer ' + tok);
        sd.call(x, body);
      });
    };
    return x;
  }
  if (NativeXHR) { ShimXHR.prototype = NativeXHR.prototype; ShimXHR.UNSENT = 0; ShimXHR.OPENED = 1; ShimXHR.HEADERS_RECEIVED = 2; ShimXHR.LOADING = 3; ShimXHR.DONE = 4; }
  // t2300c: <img src="/api/comms/av/<h>-256.webp"> (profile, chat, presence) -> the same file on a node (immutable, content-addressed;
  // CORP cross-origin on the node; CSP img-src already allows https:). Hooks the src property + setAttribute; nothing else is rewritten.
  var AVP = /^\/api\/comms\/av\/[0-9a-f]{32}-(256|64)\.webp$/;
  function avFix(img, v, set) { var x = sameOrigin(v); if (!x || !AVP.test(x.pathname)) return false;
    var n = S.nodes.length && live()[0]; if (n) { set(n.base + x.pathname); return true; }
    S.ready.then(function () { var m = live()[0]; if (m) set(m.base + x.pathname); }); return true; }
  function hookImg() {
    var P = root.HTMLImageElement && root.HTMLImageElement.prototype, d = P && Object.getOwnPropertyDescriptor(P, 'src'); if (!d || !d.set || P._shAv) return; P._shAv = true;
    Object.defineProperty(P, 'src', { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { var self = this; if (!avFix(self, String(v), function (u) { d.set.call(self, u); })) d.set.call(self, v); } });
    var sa = root.Element.prototype.setAttribute;
    P.setAttribute = function (k, v) { var self = this; if (String(k).toLowerCase() === 'src' && avFix(self, String(v), function (u) { sa.call(self, 'src', u); })) return; return sa.apply(self, arguments); };
  }
  var api = {
    route: route, state: S, DeferredSocket: DeferredSocket, ShimXHR: ShimXHR, hookImg: hookImg,
    install: function () { root.fetch = shimFetch; if (NativeWS) root.WebSocket = ShimWS; if (NativeES) root.EventSource = ShimES; if (NativeXHR) root.XMLHttpRequest = ShimXHR; try { hookImg(); } catch (e) {} return api; },
    setNodes: function (nodes, info) { S.nodes = nodes || []; S.info = info || null; S.resolve(S.nodes); },
    setPkce: function (p) { S.pkce = p; S.pkceResolve(p); },
    start: function (base) {
      base = base || '/';
      var cfgP = NativeFetch(base + 'sh-config.json', { cache: 'no-store' }).then(function (r) { return r.json(); });
      return Promise.all([cfgP, import(base + 'sh-discovery.js'), NativeFetch(base + 'sh-nodes.seed.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
        NativeFetch(base + 'sh-roster.seed.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })])
        .then(function (a) {
          var cfg = a[0], D = a[1];
          import(base + 'sh-xaman-qr.js?v=t2320-t2330-t2320-xaman-v1-t2350-finish-smooth-v1-t2716u-refresh-v1-t2802v5-t2803v1-t2804v1-t2805v1').then(function (m) { api.setPkce(m.makeQr({ fetchImpl: NativeFetch, nodeFetch: nodeFetch, nodeEventSource: function (p) { return new DeferredES(p); } })); }).catch(function () { api.setPkce(null); });   // t2320: QR sign-in (DO flow), no PKCE
          return D.discover({ fetchImpl: NativeFetch, seed: a[2], rosterSeed: a[3], ns: cfg.bankNs, rpcs: cfg.rpcs, storage: root.localStorage });
        })
        .then(function (res) { root.SH_DISCOVERY = { from: res.from, sv: res.sv, trace: res.trace, nodes: res.nodes.map(function (n) { return { id: n.id, base: n.base, up: n.up, ms: n.ms, publicOk: n.publicOk }; }) }; api.setNodes(res.nodes, res); return res; })
        .catch(function (e) { root.SH_DISCOVERY = { error: String(e && e.message || e) }; api.setNodes([], null); api.setPkce(S.pkce); });
    }
  };
  root.SHBoot = api;
  if (root.document && !root.SH_BOOT_MANUAL) { api.install(); api.start('/'); }
})(typeof window !== 'undefined' ? window : globalThis);
