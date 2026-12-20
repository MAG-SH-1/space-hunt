var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// _lib/sh.js
var CAPTAIN = "rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN";
var R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
var isAddr = /* @__PURE__ */ __name((a) => typeof a === "string" && R_ADDR.test(a), "isAddr");
var ISS = "https://spacehunt.space/xaman-auth";
var AUD = "sh-nodes";
var SESSION_TTL_S = 24 * 3600;
var SESSION_REFRESH = true;   // t2716u/t2718u: sliding refresh ON (captain approved 01:44). false = the old fixed 24 h session.
var SESSION_MAX_S = 7 * 24 * 3600;   // t2716u: hard cap from the original Xaman sign-in (signed claim "aat" in the token)
var enc = new TextEncoder();
var dec = new TextDecoder();
var b64u = /* @__PURE__ */ __name((u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "b64u");
var unb64u = /* @__PURE__ */ __name((s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0)), "unb64u");
var rnd = /* @__PURE__ */ __name((n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join(""), "rnd");
async function sha256hex(s) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(String(s))))].map((x) => x.toString(16).padStart(2, "0")).join("");
}
__name(sha256hex, "sha256hex");
function eqConst(a, b) {
  a = String(a);
  b = String(b);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
__name(eqConst, "eqConst");
var J = /* @__PURE__ */ __name((o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra } }), "J");
function allowlist(env) {
  const v = String(env && env.AUTH_ALLOWLIST || "").trim();
  if (v.toLowerCase() === "off") return { has: /* @__PURE__ */ __name(() => true, "has") };
  const s = new Set(v.split(/[\s,]+/).filter(isAddr));
  return s.size ? s : /* @__PURE__ */ new Set([CAPTAIN]);
}
__name(allowlist, "allowlist");
function xummBase(env) {
  const b = String(env && env.XUMM_API_BASE || "");
  if (b && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/api\/v1\/platform$/.test(b)) return b;
  return "https://xumm.app/api/v1/platform";
}
__name(xummBase, "xummBase");
function xummConfigured(env) {
  return !!(env && env.XUMM_API_KEY && env.XUMM_API_SECRET);
}
__name(xummConfigured, "xummConfigured");
async function xumm(env, method, path, body) {
  if (!xummConfigured(env)) throw new Error("xaman-not-configured");
  const r = await fetch(xummBase(env) + path, {
    method,
    headers: { "X-API-Key": env.XUMM_API_KEY, "X-API-Secret": env.XUMM_API_SECRET, "content-type": "application/json", accept: "application/json" },
    body: body ? JSON.stringify(body) : void 0,
    signal: AbortSignal.timeout(8e3)
  });
  let j = null;
  try {
    j = await r.json();
  } catch {
    j = null;
  }
  if (!r.ok) {
    const e = new Error("xaman " + (j && j.error && (j.error.code || j.error.reference) || r.status));
    e.status = r.status;
    throw e;
  }
  return j;
}
__name(xumm, "xumm");
function present(j) {
  const uuid = j && j.uuid;
  if (!uuid) throw new Error("xaman: no uuid");
  return {
    uuid,
    web: j.next && j.next.always || `https://xumm.app/sign/${uuid}`,
    qr: j.refs && j.refs.qr_png || `https://xumm.app/sign/${uuid}_q.png`,
    deeplink: `xumm://xumm.app/sign/${uuid}`,
    ws: j.refs && j.refs.websocket_status || `wss://xumm.app/sign/${uuid}`
  };
}
__name(present, "present");
var blobOf = /* @__PURE__ */ __name((j) => {
  const b = j && j.custom_meta && j.custom_meta.blob;
  if (b && typeof b === "object") return b;
  try {
    return typeof b === "string" ? JSON.parse(b) : {};
  } catch {
    return {};
  }
}, "blobOf");
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var keyCache = null;
async function signingKey(env) {
  if (!env || !env.SH_SESSION_KEY) throw new Error("session-key-missing");
  if (keyCache && keyCache.src === env.SH_SESSION_KEY) return keyCache.key;
  const key = await crypto.subtle.importKey("pkcs8", unb64u(env.SH_SESSION_KEY), { name: "Ed25519" }, false, ["sign"]);
  keyCache = { src: env.SH_SESSION_KEY, key };
  return key;
}
__name(signingKey, "signingKey");
async function issueSession(env, { address, sid, now = Date.now(), aat = null }) {
  const kid = String(env.SH_SESSION_KID || "shp1"), iat = Math.floor(now / 1e3);
  const hdr = b64u(enc.encode(JSON.stringify({ alg: "EdDSA", typ: "JWT", kid })));
  const claims = { iss: ISS, aud: AUD, sub: address, sid, iat, exp: iat + SESSION_TTL_S };
  if (SESSION_REFRESH) { claims.aat = Number.isInteger(aat) && aat > 0 ? aat : iat; claims.exp = Math.min(iat + SESSION_TTL_S, claims.aat + SESSION_MAX_S); }   // t2716u: original sign-in time, signed (the client cannot extend it)
  const pl = b64u(enc.encode(JSON.stringify(claims)));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, await signingKey(env), enc.encode(hdr + "." + pl)));
  return { token: hdr + "." + pl + "." + b64u(sig), exp: claims.exp * 1e3 };
}
__name(issueSession, "issueSession");
async function verifySession(env, token, now = Date.now()) {
  try {
    if (typeof token !== "string" || token.length > 2048) return null;
    const [h, p, s] = token.split(".");
    if (!h || !p || !s) return null;
    const hdr = JSON.parse(dec.decode(unb64u(h))), pl = JSON.parse(dec.decode(unb64u(p)));
    if (hdr.alg !== "EdDSA" || hdr.kid !== String(env.SH_SESSION_KID || "shp1") || !env.SH_SESSION_PUB) return null;
    const key = await crypto.subtle.importKey("raw", unb64u(env.SH_SESSION_PUB), { name: "Ed25519" }, false, ["verify"]);
    if (!await crypto.subtle.verify({ name: "Ed25519" }, key, unb64u(s), enc.encode(h + "." + p))) return null;
    if (pl.iss !== ISS || pl.aud !== AUD || !isAddr(pl.sub) || typeof pl.sid !== "string" || !(pl.exp * 1e3 > now)) return null;
    if (!allowlist(env).has(pl.sub)) return null;
    return { address: pl.sub, sid: pl.sid, exp: pl.exp * 1e3, aat: Number.isInteger(pl.aat) && pl.aat > 0 ? pl.aat : pl.iat };
  } catch {
    return null;
  }
}
__name(verifySession, "verifySession");
var bearer = /* @__PURE__ */ __name((req) => {
  const a = req.headers.get("authorization") || "";
  const m = a.match(/^Bearer ([A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+)$/);
  return m ? m[1] : null;
}, "bearer");

// t2802 v4 (Lexx c): ONE owner for "is this sh-session still the current sign-in of its wallet?" The worker cannot reach the nodes (they listen on
//   host:26321-36725, no 443 path), so it never fetches one. The browser asks a node GET /api/xaman-auth/status (Bearer = the old token) and passes the
//   node's signed answer on: header x-sh-session-proof = {m, ts, node, pub, sig}; m = "SHEVR-SESSCHK1|address|sid|status|current|ts|node", sig = the node's
//   ed25519 (hex) over the UTF-8 of m (CONTRACTS 14b). Used by /refresh, the ticket payload and the mint payload (same verdict, same function).
//   Rules, in this order:
//     no proof, header x-sh-session-check: unavailable (no node had the route or none answered: rollout / all nodes down) -> issue (fail-open)
//     no proof otherwise                                  -> refuse 'proof-required'
//     proof.pub not in the effective keys: a VALID record newer than the seed (seq > 84) is held -> refuse 'unknown-node-key' (t2802 v5 strict, Lexx);
//       seed alone, or the record expired / bad / seq 84   -> issue (same as "no node answered"), logged
//     proof.pub known, signature / node id wrong          -> refuse 'bad-proof'
//     status revoked | ended, or address / sid differ from the old token -> refuse 'session-revoked'
//     ts older than 60 s or more than 5 s in the future   -> refuse 'stale-proof'
//     status current                                      -> issue
//   The node public keys: node-keys.mjs (SEED = settings v84, the root of trust) + the signed record the browser passes in x-sh-node-keys
//   (base64url JSON = the GET /api/node-keys body incl. chain). verifyRecord checks the quorum chain from the seed; any failure -> the seed alone.
//   Rule B (ledger anchor): a record that fails the chain is still accepted when >= max(1, M) keys of the rshunt hook roster (read from public Xahau RPC by node-keys.mjs,
//   only then) signed it; if the RPC fails or the ledger is stale, B fails -> seed. B judges a link against TODAY's roster (current-state only).
//   The worker is stateless: a record is covered by the chain (> half of the previous record's nodes) and its validUntil (ts + 72 h); it does NOT stop an
//   older, still-valid record from being replayed inside its own validity window (the browser refuses lower (seq,ts)).
import { SEED, verifyRecord, keysOf, makeAnchor } from "./node-keys.mjs";
var anchorReader = makeAnchor();   // rule B (ledger anchor): public Xahau JSON-RPC reads, only when a record fails the quorum chain; memo <= 60 s
var PROOF_MAX_AGE_MS = 60e3, PROOF_SKEW_MS = 5e3, SESSCHK = "SHEVR-SESSCHK1";
var hexBytes = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
async function sessionCurrent(env, request, who) {
  const raw = request.headers.get("x-sh-session-proof");
  if (!raw) return request.headers.get("x-sh-session-check") === "unavailable" ? { ok: true, via: "unavailable" } : { ok: false, reason: "proof-required" };
  let p = null; try { p = raw.length <= 1500 ? JSON.parse(raw) : null; } catch {}
  if (!p || typeof p !== "object" || typeof p.m !== "string" || typeof p.pub !== "string" || typeof p.sig !== "string" || p.m.length > 400) return { ok: false, reason: "bad-proof" };
  let keys = SEED.nodes, strict = false; const nk = request.headers.get("x-sh-node-keys");
  if (nk) {
    let rec = null; try { rec = nk.length <= 16000 ? JSON.parse(new TextDecoder().decode(unb64u(nk))) : null; } catch {}
    const v = rec ? await verifyRecord(rec, { anchor: anchorReader }) : { ok: false, why: "bad-header" };
    if (v.ok) { keys = keysOf(v); strict = v.seq > SEED.seq; } else { try { console.warn("[session-check] node-keys record rejected (" + v.why + (v.anchorWhy ? ", ledger anchor: " + v.anchorWhy : "") + "): the seed keys apply"); } catch {} }
  }
  const pub = p.pub.toUpperCase(), known = keys.find((k) => k.pub === pub);
  if (!known && strict) return { ok: false, reason: "unknown-node-key" };
  if (!known) { try { console.warn("[session-check] proof signed by an unknown node key (" + String(p.node).slice(0, 8) + " " + pub.slice(0, 10) + "): no verdict, issuing"); } catch {} return { ok: true, via: "unknown-key" }; }
  const f = p.m.split("|");
  let good = false;
  try { good = f.length === 7 && f[0] === SESSCHK && f[6] === String(known.id) && /^[0-9a-fA-F]{128}$/.test(p.sig) &&
    await crypto.subtle.verify({ name: "Ed25519" }, await crypto.subtle.importKey("raw", hexBytes(pub.slice(2)), { name: "Ed25519" }, false, ["verify"]), hexBytes(p.sig), enc.encode(p.m)); } catch {}
  if (!good) return { ok: false, reason: "bad-proof" };
  const [, address, sid, status, , ts] = f, age = Date.now() - Number(ts);
  if (address !== who.address || sid !== (who.sid || "")) return { ok: false, reason: "session-revoked" };
  if (!(age <= PROOF_MAX_AGE_MS && age >= -PROOF_SKEW_MS)) return { ok: false, reason: "stale-proof" };
  return status === "current" ? { ok: true, via: "node" } : { ok: false, reason: "session-revoked" };
}
__name(sessionCurrent, "sessionCurrent");
// t2802 v2 (Lexx a): 24 h licence proof. The worker keeps no state: when the ledger shows the Odin licence it signs a proof (same Ed25519
//   session key, aud 'sh-licence') that the browser keeps; a ticket request carries it (x-sh-licence-proof). It counts ONLY when the ledger
//   cannot be read; a readable ledger without the licence always refuses. No new Cloudflare bindings.
var PROOF_TTL_S = 24 * 3600, PROOF_AUD = "sh-licence";
async function issueLicenceProof(env, address, now = Date.now()) {
  try {
    const kid = String(env.SH_SESSION_KID || "shp1"), iat = Math.floor(now / 1e3);
    const hdr = b64u(enc.encode(JSON.stringify({ alg: "EdDSA", typ: "SHLP", kid })));
    const pl = b64u(enc.encode(JSON.stringify({ iss: ISS, aud: PROOF_AUD, sub: address, lic: 1, iat, exp: iat + PROOF_TTL_S })));
    const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, await signingKey(env), enc.encode(hdr + "." + pl)));
    return { token: hdr + "." + pl + "." + b64u(sig), exp: (iat + PROOF_TTL_S) * 1e3 };
  } catch { return null; }
}
async function licenceProofOk(env, token, address, now = Date.now()) {
  try {
    if (typeof token !== "string" || token.length > 2048 || !env.SH_SESSION_PUB) return false;
    const [h, p, s] = token.split("."); if (!h || !p || !s) return false;
    const hdr = JSON.parse(dec.decode(unb64u(h))), pl = JSON.parse(dec.decode(unb64u(p)));
    if (hdr.alg !== "EdDSA" || hdr.typ !== "SHLP" || hdr.kid !== String(env.SH_SESSION_KID || "shp1")) return false;
    const key = await crypto.subtle.importKey("raw", unb64u(env.SH_SESSION_PUB), { name: "Ed25519" }, false, ["verify"]);
    if (!await crypto.subtle.verify({ name: "Ed25519" }, key, unb64u(s), enc.encode(h + "." + p))) return false;
    return pl.iss === ISS && pl.aud === PROOF_AUD && pl.sub === address && pl.lic === 1 && pl.exp * 1e3 > now;
  } catch { return false; }
}
var ODIN_ISSUER = "rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb";
var TICKET_STAFF = /* @__PURE__ */ new Set(["rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN", "rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto"]);
var TICKET_DENIED = "Tickets are only issued to licensed ravens and the crew.";
var TICKET_LICENCE_UNAVAILABLE = "The raven licence could not be verified. Ticket request refused.";
var XAHAU_RPC_DEFAULT = "https://xahau.network";
var XAHAU_RPC_FALLBACK = "https://xahau.org";
async function odinOnRpc(url, address) {
  try {
    let marker, pages = 0;
    while (pages < 8) {
      pages++;
      const params = { account: address, type: "uri_token", ledger_index: "validated", limit: 200 };
      if (marker) params.marker = marker;
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(8e3),
        body: JSON.stringify({ method: "account_objects", params: [params] })
      });
      if (!r.ok) return { ok: false };
      const j = await r.json();
      const res = j && j.result;
      if (!res) return { ok: false };
      if (res.error === "actNotFound") return { ok: true, hasOdin: false };
      if (res.error || !Array.isArray(res.account_objects)) return { ok: false };
      if (res.account_objects.some((o) => o && o.LedgerEntryType === "URIToken" && o.Issuer === ODIN_ISSUER)) return { ok: true, hasOdin: true };
      if (!res.marker) return { ok: true, hasOdin: false };
      marker = res.marker;
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}
__name(odinOnRpc, "odinOnRpc");
// t2802: the one raven-licence check (sign-in hasRaven, the licence re-check route and the ticket gate). On-ledger Odin URIToken; two public RPCs, no map.
async function odinUriToken(env, address) {
  if (!isAddr(address)) return { ok: false };
  const first = env && env.XAHAU_RPC || XAHAU_RPC_DEFAULT;
  for (const url of first === XAHAU_RPC_FALLBACK ? [first] : [first, XAHAU_RPC_FALLBACK]) {
    const r = await odinOnRpc(url, address);
    if (r.ok) return r;
  }
  return { ok: false };
}
__name(odinUriToken, "odinUriToken");
async function ravenLicence(env, address) {
  const led = await odinUriToken(env, address);
  const out = { hasRaven: !!(led.ok && led.hasOdin), licenceChecked: !!led.ok };
  if (out.hasRaven) { const pf = await issueLicenceProof(env, address); if (pf) out.licenceProof = pf; }   // t2802 v2: 24 h proof for a later ledger outage
  return out;
}
__name(ravenLicence, "ravenLicence");
async function ticketAllowed(env, address, proof = null) {
  if (TICKET_STAFF.has(address)) return { ok: true, via: "staff" };
  const led = await odinUriToken(env, address);
  if (!led.ok) return await licenceProofOk(env, proof, address) ? { ok: true, via: "proof" } : { ok: false, error: "ticket-licence-unavailable", reason: TICKET_LICENCE_UNAVAILABLE };   // t2802 v2: fail-closed unless a 24 h proof
  if (led.hasOdin) return { ok: true, via: "odin" };
  return { ok: false, error: "ticket-raven-required", reason: TICKET_DENIED };
}
__name(ticketAllowed, "ticketAllowed");
var hits = /* @__PURE__ */ new Map();
function limited(request, { max = 12, windowMs = 6e4, key = "start" } = {}) {
  const ip = request.headers.get("cf-connecting-ip") || "local", k = key + "|" + ip, now = Date.now();
  const a = (hits.get(k) || []).filter((t) => now - t < windowMs);
  if (a.length >= max) {
    hits.set(k, a);
    return true;
  }
  a.push(now);
  hits.set(k, a);
  if (hits.size > 5e3) hits.clear();
  return false;
}
__name(limited, "limited");

// _lib/ticket.js
var POOL = "rshuntDAo3451etRiKw18juAknirjTtsnL";
var TICKET_DROPS = "10000000";
var hex = /* @__PURE__ */ __name((s) => [...new TextEncoder().encode(s)].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase(), "hex");
function ticketTx({ sid, pub, account }) {
  return {
    TransactionType: "Payment",
    Account: account,
    Destination: POOL,
    Amount: TICKET_DROPS,
    DestinationTag: (1 << 29 | sid) >>> 0,
    NetworkID: 21337,
    Memos: [{ Memo: { MemoType: hex("sh-evr/session"), MemoData: hex(`SHEVR-SESS1|${sid}|${pub}`) } }, humanMemo("spacehunt/ticket", "Space Hunt: sector ticket")]
  };
}
__name(ticketTx, "ticketTx");
var memoHex = /* @__PURE__ */ __name((s) => [...new TextEncoder().encode(s)].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase(), "memoHex");
var humanMemo = /* @__PURE__ */ __name((type, text) => ({ Memo: { MemoType: memoHex(type), MemoData: memoHex(text) } }), "humanMemo");
function loginTx({ account }) {
  return {
    TransactionType: "Payment",
    Account: account,
    Destination: POOL,
    Amount: "1",
    DestinationTag: (5 << 29 | 1) >>> 0,
    NetworkID: 21337,
    Memos: [humanMemo("spacehunt/login", "Space Hunt: one-time registration")]
  };
}
__name(loginTx, "loginTx");
async function onRequestTicket({ request, env }) {
  const url = new URL(request.url), method = request.method.toUpperCase();
  try {
    if (!xummConfigured(env)) return J({ error: "not-live" }, 503);
    const who = await verifySession(env, bearer(request));
    if (!who) return J({ error: "auth-required" }, 401);
    const m = url.pathname.match(/^\/api\/xaman-pay\/ticket(?:\/([0-9a-f-]{36}))?\/?$/i);
    if (!m) return J({ error: "not found" }, 404);
    if (method === "POST" && !m[1]) {
      { const sc = await sessionCurrent(env, request, who); if (!sc.ok) return J({ error: "auth-required", reason: sc.reason }, 401); }   // t2802 v4: the node's signed verdict (a new ticket payload only; status polls need none)
      if (limited(request, { key: "ticket", max: 20 })) return J({ error: "rate" }, 429);
      let b = {};
      try {
        const t = await request.text();
        if (t.length > 2e3) return J({ error: "size" }, 413);
        b = JSON.parse(t || "{}");
      } catch {
        return J({ error: "bad request" }, 400);
      }
      const login = b.kind === "login", sid = Number(b.sid), pub = String(b.pub || ""), account = String(b.account || "");
      if (account !== who.address || !login && (!Number.isInteger(sid) || sid < 1 || sid >= 1 << 29 || !/^ED[0-9A-F]{64}$/.test(pub))) return J({ error: "bad request" }, 400);
      const gate2 = await ticketAllowed(env, who.address, request.headers.get("x-sh-licence-proof"));
      if (!gate2.ok) return J({ error: gate2.error, reason: gate2.reason }, 403);
      const body = {
        txjson: login ? loginTx({ account }) : ticketTx({ sid, pub, account }),
        options: { submit: true, expire: 5, force_network: "XAHAU" },
        custom_meta: { instruction: login ? (/^ru\b/i.test(request.headers.get("accept-language") || "") ? "Space Hunt: регистрация, один раз" : "Space Hunt: one-time registration") : (/^ru\b/i.test(request.headers.get("accept-language") || "") ? "Space Hunt: билет в сектор" : "Space Hunt: sector ticket"), blob: { k: login ? "login" : "ticket", a: await sha256hex(account) } }
      };
      const ut = request.headers.get("x-xaman-user-token") || "";
      if (/^[0-9a-f-]{36}$/i.test(ut)) body.user_token = ut;
      const j = await xumm(env, "POST", "/payload", body);
      return J({ uuid: j.uuid, next: j.next, refs: { qr_png: j.refs && j.refs.qr_png, websocket_status: j.refs && j.refs.websocket_status }, pushed: !!j.pushed });
    }
    if (method === "GET" && m[1] && UUID_RE.test(m[1])) {
      const j = await xumm(env, "GET", "/payload/" + m[1]), bl = blobOf(j);
      if (bl.k !== "ticket" && bl.k !== "login" || bl.a !== await sha256hex(who.address)) return J({ error: "not found" }, 404);
      const me = j.meta || {};
      return J({ resolved: !!me.resolved, signed: !!me.signed, expired: !!me.expired, cancelled: !!me.cancelled, txid: j.response && j.response.txid || null, dispatched: j.response && j.response.dispatched_result || null });
    }
    return J({ error: "not found" }, 404);
  } catch (e) {
    return J({ error: "xaman" }, 502);
  }
}
__name(onRequestTicket, "onRequestTicket");

// _lib/auth.js
var SIGNIN_INSTRUCTION = "Sign in with Xaman \u2014 verify your raven account";
var DENIED_REASON = "Space Hunt is closed for a mainnet test. Back soon.";
var SIGNED_TTL_MS = 10 * 6e4;
async function keyOk(j, key) {
  const b = blobOf(j);
  return b.k === "signin" && typeof key === "string" && key.length >= 24 && eqConst(b.pk || "", await sha256hex(key));
}
__name(keyOk, "keyOk");
async function start(env, request, url) {
  if (!xummConfigured(env) || !env.SH_SESSION_KEY) return { live: false };
  if (limited(request, { key: "auth-start" })) return { live: true, error: "slow-down" };
  const pollKey = rnd(24);
  const j = await xumm(env, "POST", "/payload", {
    txjson: { TransactionType: "SignIn" },
    options: { submit: false, expire: 5 },
    custom_meta: { instruction: SIGNIN_INSTRUCTION, blob: { k: "signin", pk: await sha256hex(pollKey), cid: String(url.searchParams.get("cid") || "").slice(0, 64) } }
  });
  const p = present(j);
  const pu = request.headers.get("x-auth-prev-uuid") || "", pk = request.headers.get("x-auth-prev-key") || "";
  if (UUID_RE.test(pu) && pk) {
    try {
      const prev = await xumm(env, "GET", "/payload/" + pu);
      if (await keyOk(prev, pk) && !(prev.meta && prev.meta.signed)) await xumm(env, "DELETE", "/payload/" + pu);
    } catch {
    }
  }
  return { live: true, uuid: p.uuid, web: p.web, qr: p.qr, deeplink: p.deeplink, pollKey };
}
__name(start, "start");
async function poll(env, uuid, key, now = Date.now()) {
  if (!xummConfigured(env) || !env.SH_SESSION_KEY) return { live: false };
  if (!UUID_RE.test(uuid)) return { live: true, uuid, status: "unknown" };
  let j;
  try {
    j = await xumm(env, "GET", "/payload/" + uuid);
  } catch (e) {
    return e.status === 404 ? { live: true, uuid, status: "unknown" } : { live: true, uuid, status: "pending" };
  }
  if (!await keyOk(j, key)) return { live: true, uuid, status: "unknown" };
  const meta = j.meta || {}, resp = j.response || {};
  if (meta.signed && isAddr(resp.account)) {
    const at = Date.parse(resp.resolved_at || "") || 0;
    if (at && now - at > SIGNED_TTL_MS) return { live: true, uuid, status: "expired" };
    if (!allowlist(env).has(resp.account)) return { live: true, uuid, status: "denied", address: resp.account, reason: DENIED_REASON };
    const address = resp.account, sid = rnd(16), app = j.application || {};
    const userToken = typeof app.issued_user_token === "string" && app.issued_user_token ? app.issued_user_token : null;
    const session = await issueSession(env, { address, sid, now });
    const lic = await ravenLicence(env, address);
    return { live: true, uuid, status: "signed", address, hasRaven: lic.hasRaven, licenceChecked: lic.licenceChecked, licenceProof: lic.licenceProof || null, pushedReady: !!userToken, userToken, sid, analyticsOnly: false, session };
  }
  if (meta.signed === false && meta.resolved) return { live: true, uuid, status: "rejected" };
  if (meta.cancelled) return { live: true, uuid, status: "rejected" };
  if (meta.expired) return { live: true, uuid, status: "expired" };
  return { live: true, uuid, status: meta.opened ? "opened" : "pending" };
}
__name(poll, "poll");
async function onRequestAuth(ctx) {
  const { request, env } = ctx, url = new URL(request.url), p = url.pathname.replace(/\/+$/, ""), method = request.method.toUpperCase();
  try {
    if (p === "/api/xaman-auth") {
      if (method === "POST") {
        const v = await start(env, request, url);
        return J(v, v.error === "slow-down" ? 429 : 200);
      }
      if (method !== "GET" && method !== "HEAD") return J({ error: "method" }, 405);
      const uuid = url.searchParams.get("uuid");
      if (uuid) return J(await poll(env, uuid, request.headers.get("x-auth-key") || ""));
      return J({ live: xummConfigured(env) && !!env.SH_SESSION_KEY });
    }
    if (p === "/api/xaman-auth/session") {
      const v = await verifySession(env, bearer(request));
      return J({ ok: !!(v && v.address === url.searchParams.get("address") && v.sid === url.searchParams.get("sid")), analyticsOnly: false });
    }
    if (p === "/api/xaman-auth/licence") {   // t2802: saved sign-ins re-ask the ledger (same check as sign-in and tickets)
      if (method !== "GET") return J({ error: "method" }, 405);
      const v = await verifySession(env, bearer(request));
      if (!v) return J({ ok: false, reason: "invalid-or-expired" }, 401);
      return J({ ok: true, address: v.address, ...await ravenLicence(env, v.address) });
    }
    if (p === "/api/xaman-auth/end") return method === "POST" ? J({ ok: true }) : J({ error: "method" }, 405);
    if (p === "/api/xaman-auth/refresh" && SESSION_REFRESH) {   // t2716u: an active authenticated visit renews the 24 h session, capped 7 days after the Xaman sign-in
      if (method !== "POST") return J({ error: "method" }, 405);
      const now = Date.now(), v = await verifySession(env, bearer(request), now);
      if (!v) return J({ ok: false, reason: "invalid-or-expired" }, 401);
      if ((v.aat + SESSION_MAX_S) * 1e3 <= now) return J({ ok: false, reason: "cap" }, 401);
      { const sc = await sessionCurrent(env, request, v); if (!sc.ok) return J({ ok: false, reason: sc.reason }, 401); }   // t2802 v4: the node's signed verdict
      const session = await issueSession(env, { address: v.address, sid: v.sid, now, aat: v.aat });
      return J({ ok: true, address: v.address, sid: v.sid, session, cap: (v.aat + SESSION_MAX_S) * 1e3 });
    }
    if (p === "/api/xaman-auth/watch") {
      const v = await verifySession(env, bearer(request) || url.searchParams.get("token"));
      const ok = !!(v && v.address === url.searchParams.get("address") && v.sid === url.searchParams.get("sid"));
      return new Response(ok ? "retry: 2000\nevent: ok\ndata: {}\n\n" : "event: revoked\ndata: {}\n\n", { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" } });
    }
    return J({ error: "not-found" }, 404);
  } catch (e) {
    return J({ live: true, error: "xaman-unavailable" }, 502);
  }
}
__name(onRequestAuth, "onRequestAuth");

// _lib/cluster-status.js
var RPCS = ["https://xahau.network", "https://xahau.org"];
var BANK = "rshuntDAo3451etRiKw18juAknirjTtsnL";
var BANK_NS = "2275C97536C097703093D1C36D13522A684140B56FFD46D8BB2868D4806FF149";
var LEASE_NS = "8EF8A36C4E47E59C631239FBDE16BAB2FD892B0D7BFAC7D84754586301D4C169";
var EPOCH = 946684800;
var WINDOW = 86400;
var HOOK_TOPUP_DAY_CAP = 150;
var HOOK_TOPUP_NODE_CAP = 35;
var LIV = 21600;
var FORBIDDEN = /\b(ip|port|pubkey|seed|key|url|host|address|wallet|secret)\b/i;
var NAMES = {
  FE07D355: { id: "node25", region: "US", role: "voting", roster: 0 },
  F7EDE82C: { id: "aguiar", role: "voting", roster: 1 },
  FA808289: { id: "xsh", role: "voting", roster: 2 },
  FD16127D: { id: "flow24", role: "voting", roster: 3 },
  FC7E0368: { id: "aleph", role: "voting", roster: 4 },
  "14198141": { id: "evernd2", role: "standby" },
  FAF417DE: { id: "nvevernodex", role: "standby" },
  A98FCA50: { id: "evernd4", region: "SE", role: "standby" },
  // t2320-xaman: rebased on 19e1e69c (t14 LID names)
  FA68404E: { id: "node5", region: "NL", role: "standby" },
  F4B555E2: { id: "flow12", role: "voting" },
  FA238901: { id: "jino", role: "voting" },
  F7A4F97C: { id: "virtum", role: "voting" },
  FCD524BB: { id: "x32", role: "voting" },
  FE1529B6: { id: "h104", role: "standby" },
  FFEF8FED: { id: "gb", role: "standby" }
};
async function rpc(method, params, fetchImpl = fetch) {
  let err;
  for (const url of RPCS) {
    try {
      const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method, params: [params] }) });
      const j = await r.json();
      if (j.result) return j.result;
      err = new Error(method + " failed");
    } catch (e) {
      err = e;
    }
  }
  throw err;
}
__name(rpc, "rpc");
var H = /* @__PURE__ */ __name((s) => Uint8Array.from(s.match(/.{2}/g), (x) => parseInt(x, 16)), "H");
var be = /* @__PURE__ */ __name((u, o, n) => {
  let v = 0;
  for (let i = 0; i < n; i++) v = v * 256 + u[o + i];
  return v;
}, "be");
var hx = /* @__PURE__ */ __name((u) => [...u].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase(), "hx");
var isoUtc = /* @__PURE__ */ __name((unixSec) => new Date(unixSec * 1e3).toISOString(), "isoUtc");
function assertPublic(obj) {
  const s = JSON.stringify(obj);
  if (FORBIDDEN.test(s)) throw new Error("status.json would contain a forbidden term");
  if (/(?:\d{1,3}\.){3}\d{1,3}/.test(s)) throw new Error("status.json would contain an IPv4");
  if (/[A-Za-z0-9.-]+\.(?:com|net|org|xyz|dev|io|nl|space|app|fun|online)(?::\d+)?/i.test(s)) throw new Error("status.json would contain a hostname");
  if (/\b(r[0-9a-zA-Z]{24,34})\b/.test(s)) throw new Error("status.json would contain a classic address");
  if (/0x[0-9a-fA-F]{16,}/.test(s)) throw new Error("status.json would contain a hex key");
  return obj;
}
__name(assertPublic, "assertPublic");
async function ns(id, fetchImpl) {
  const r = await rpc("account_namespace", { account: BANK, namespace_id: id, ledger_index: "validated", limit: 400 }, fetchImpl);
  const o = [];
  for (const e of r.namespace_entries || []) {
    const h = e.HookState || e;
    if (h.HookStateKey) o.push([H(h.HookStateKey), H(h.HookStateData)]);
  }
  return o;
}
__name(ns, "ns");
function countryOf(d) {
  if (d.length < 54) return "";
  const a = d[52], b = d[53];
  if (a >= 65 && a <= 90 && b >= 65 && b <= 90) return String.fromCharCode(a, b);
  return "";
}
__name(countryOf, "countryOf");
async function buildClusterStatus(fetchImpl = fetch) {
  const [ln, bn, ls] = await Promise.all([
    rpc("account_lines", { account: BANK, ledger_index: "validated" }, fetchImpl),
    ns(BANK_NS, fetchImpl),
    ns(LEASE_NS, fetchImpl)
  ]);
  const now = (Date.now() / 1e3 | 0) - EPOCH;
  let evr = 0, rvn = 0;
  for (const l of ln.lines || []) {
    if (l.currency === "EVR") evr = +l.balance;
    if (l.currency === "RVN") rvn = +l.balance;
  }
  let G = 0, GB = 0, GV = 0, n = 0, M = 0, E = 0, BC = 0, bk, kg = 0, kd = 0, has = [0, 0, 0, 0, 0], lv = [0, 0, 0, 0, 0], lh = [], rows = [];
  for (const [k, d] of bn) {
    const a = k[0], b = k[1], z = k[31];
    if (a === 71 && ![...k.slice(1, 31)].some(Boolean)) {
      if (z === 71) G = be(d, 0, 8);
      else if (z === 66) GB = be(d, 0, 8);
      else if (z === 86) GV = be(d, 0, 4);
    } else if (a === 66 && b === 75) bk = d;
    else if (a === 66 && b === 67) BC = be(d, 0, 4);
    else if (a === 75 && b === 78) n = d[0];
    else if (a === 75 && b === 77) M = d[0];
    else if (a === 75 && b === 69 && d.length >= 4) E = be(d, 0, 4);
    else if (a === 75 && b === 107 && z < 5) has[z] = 1;
    else if (a === 75 && b === 71 && d.length > 11) {
      kd = be(d, 0, 4);
      kg = be(d, 4, 8);
    }
  }
  for (const [k, d] of ls) {
    if (k[0] === 76 && k[1] === 86 && k[31] < 5) lv[k[31]] = be(d, 0, 4);
    if (k[0] === 76 && k[1] === 72) lh.push([hx(k.subarray(2, 6)), be(d, 0, 4)]);
    if (k[0] === 76 && k[1] === 83 && d.length >= 54) {
      rows.push({ slot: k[31], lease: hx(d.subarray(0, 4)), region: countryOf(d) });
    }
  }
  const leaseUntil = Object.fromEntries(lh);
  const liveSigners = has.map((h, i) => h && lv[i] && lv[i] + LIV >= now).filter(Boolean).length;
  const nodes = rows.sort((a, b) => a.slot - b.slot).map((r) => {
    const meta = NAMES[r.lease] || {};
    const row = {
      id: meta.id || r.lease,
      role: meta.role || "standby",
      lease: r.lease
    };
    const region = r.region || meta.region;
    if (region) row.region = region;
    const until = leaseUntil[r.lease];   // t2800 v4: LH ('L''H'+LID, the lease hook's prepaid-until, ripple secs) is the ledger lease data this worker reads itself.
    // EXPIRED lease -> down; ACTIVE lease -> up if fresh; NO LH row for the lease -> up = null = 'unknown' (grey on the status page), never up or down.
    const fresh = typeof meta.roster === "number" ? !!(lv[meta.roster] && lv[meta.roster] + LIV >= now) : true;
    row.up = until == null ? null : until > now && fresh;
    return row;
  });
  let vAt = null, vDetail = "no daily V recorded";
  if (GV) {
    vDetail = "ledger #" + GV;
    try {
      const lr = await rpc("ledger", { ledger_index: GV, transactions: false }, fetchImpl);
      const ct = (lr.ledger || lr).close_time;
      if (ct) vAt = isoUtc(ct + EPOCH);
    } catch {
    }
  }
  if (rvn >= 2) vDetail += "; follow-up if RVN \u2265 2 (now " + rvn.toFixed(2) + ")";
  else vDetail += "; follow-up waits for RVN \u2265 2";
  let bkState = "wait", bkDetail = "no BK", bkAt = null;
  if (bk && bk.length > 75) {
    bkState = "ok";
    bkAt = isoUtc(be(bk, 0, 8) + EPOCH);
    bkDetail = "BC " + BC;
  }
  const today = now / WINDOW | 0;
  const topState = kd === today && kg ? "ok" : "wait";
  const topDetail = kd === today ? (kg / 1e6).toFixed(2) + " XAH today of " + HOOK_TOPUP_DAY_CAP + "/day cap, " + HOOK_TOPUP_NODE_CAP + "/node" : "no top-up today";
  const recent = lh.filter(([, t]) => t >= now - 24 * 3600 && t < now + 12 * 3600).sort((a, b) => a[1] - b[1]);
  const expired = recent.filter(([, t]) => t < now);
  const soon = recent.filter(([, t]) => t >= now);
  const lab = /* @__PURE__ */ __name((id) => NAMES[id] ? id + " " + NAMES[id].id : id, "lab");
  let leaseState = "ok", leaseDetail = "leases current", leaseEvents = [];
  const evOf = /* @__PURE__ */ __name((list, kind) => list.slice(0, 3).map(([id, t]) => ({ id: lab(id), kind, at: isoUtc(t + EPOCH) })), "evOf");
  if (expired.length) {
    leaseState = "warn";
    leaseEvents = evOf(expired, "ended");
    leaseDetail = expired.length + " ended in the last 24h";
  } else if (soon.length) {
    leaseState = "wait";
    leaseEvents = evOf(soon, "until");
    leaseDetail = soon.length + " due in the next 12h";
  }
  const status = {
    v: 1,
    updated: (/* @__PURE__ */ new Date()).toISOString(),
    nodes,
    mesh: {
      online: nodes.filter((row) => row.up === true).length,
      voting: nodes.length,
      min: M,
      signers: liveSigners,
      n,
      e: E
    },
    processes: [
      { id: "dailyV", label: "Daily V", state: GV ? "ok" : "wait", detail: vDetail.slice(0, 160), ...vAt ? { at: vAt } : {} },
      { id: "backup", label: "Filecoin BK", state: bkState, detail: bkDetail.slice(0, 160), ...bkAt ? { at: bkAt } : {} },
      { id: "topup", label: "Node top-ups", state: topState, detail: topDetail.slice(0, 160) },
      { id: "lease", label: "Leases", state: leaseState, detail: leaseDetail.slice(0, 160), ...leaseEvents.length ? { events: leaseEvents } : {} }
    ]
  };
  return assertPublic(status);
}
__name(buildClusterStatus, "buildClusterStatus");

// cluster/status.json.js
var HDR = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "content-type",
  "cache-control": "public, max-age=15, s-maxage=15, must-revalidate"
};
function onRequestOptions() {
  return new Response(null, { status: 204, headers: HDR });
}
__name(onRequestOptions, "onRequestOptions");
async function onRequest({ request }) {
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") return onRequestOptions();
  if (method !== "GET" && method !== "HEAD") {
    return new Response(JSON.stringify({ error: "method" }), { status: 405, headers: { ...HDR, "cache-control": "no-store" } });
  }
  try {
    const status = assertPublic(await buildClusterStatus());
    const body = JSON.stringify(status);
    return new Response(method === "HEAD" ? null : body, { status: 200, headers: HDR });
  } catch {
    return new Response('{"v":1,"updated":"' + (/* @__PURE__ */ new Date()).toISOString() + '"}', { status: 503, headers: { ...HDR, "cache-control": "no-store" } });
  }
}
__name(onRequest, "onRequest");

// _lib/mint-price.js
var TESTNET_SHIP_ISSUER = "rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp";
var SHIP_MINT_MAINNET = true;
var MAINNET_SHIP_ISSUER = "rMintN287Tm38htZAV9Xn1Hkzqu1no1g49";
var SHIP_MINT_ISSUER_EXPECTED = SHIP_MINT_MAINNET ? MAINNET_SHIP_ISSUER : TESTNET_SHIP_ISSUER;
var SHIP_MINT_DROPS = SHIP_MINT_MAINNET ? "250000000" : "10000000";
var SHIP_MINT_ALLOWED_DROPS = Object.freeze(SHIP_MINT_MAINNET ? ["250000000", "1000000000"] : ["10000000"]);
var SHIP_MINT_XAH = SHIP_MINT_MAINNET ? 250 : 10;
var SHIP_MINT_NETWORK_ID = SHIP_MINT_MAINNET ? 21337 : 21338;
var SHIP_MINT_HOOK_HASH = "655B7A54171DE10A984F9B31766BE8D68608DE4CB3201B4730DFA4CC8ABFB7D6";
var SHIP_MINT_NAMESPACE = "0C3C7E114BDCF5ED70A6D869207332383E3D59FF26C1539B577DE29D45F7B9F0";
function effectiveAmount(definition, installed) {
  let value = null;
  for (const params of [definition, installed]) for (const row of params || []) {
    const p = row.HookParameter || row;
    if (String(p.HookParameterName || "").toUpperCase() === "414D4F554E54") {
      const h = String(p.HookParameterValue || "");
      if (!/^[0-9A-Fa-f]{16}$/.test(h)) throw Error("mint-amount-invalid");
      value = BigInt("0x" + h).toString();
    }
  }
  if (value === null) throw Error("mint-amount-missing");
  return value;
}
__name(effectiveAmount, "effectiveAmount");
var SHIP_MINT_HOOK_ON = "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFBFFFFE";
var SHIP_MINT_CAN_EMIT = "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF3FFFFFFFFFFFFFFFFFBFFFFF";
var SHIP_MINT_DEFINITION_PARAMETERS = { "AMOUNT": "0000000000989680", "URI": "737061636568756E743A736869703A76323A", "NUM": "000001F4", "RAR": "0102010001030002040102000203040000020003", "WGT": "281C120A04" };
var SHIP_MINT_V6_HOOK_HASH = "1CCAACC2B716BC0A58016995049413B61994EA20D25BEF3BD86DCE6A1A933742";
var SHIP_MINT_V6_DEFINITION_PARAMETERS = { "AMOUNT": "0000000000989680", "URI": "68747470733A2F2F76696F6C65742D64656665617465642D686F766572666C792D3530312E6D7970696E6174612E636C6F75642F697066732F6261667962656966376C346E7967617A766B376C75326B336A61687776796A636A697A67653674786C337661756C7632637072756A6A7770637A612F", "NUM": "000001F4", "RAR": "0102010001030002040102000203040000020003", "WGT": "281C120A04", "SEP": "2E6A736F6E3F733D" };
var SHIP_MINT_MAINNET_HOOK_HASH = "486FFFE31213BDE0A5DBB972A88CEEF53ECD9C679635F43B7EBDFD7276DB4F7D";
var SHIP_MINT_MAINNET_DEFINITION_PARAMETERS = { "AMOUNT": "000000003B9ACA00", "URI": "68747470733A2F2F76696F6C65742D64656665617465642D686F766572666C792D3530312E6D7970696E6174612E636C6F75642F697066732F62616679626569627178696F327333336C7637346A346D74776B71786C6E32667669347974357837323368657565786C7368786570656D79736B792F", "NUM": "000001F4", "RAR": "0102010001030002040102000203040000020003", "WGT": "281C120A04", "SEP": "2E6A736F6E3F733D" };
var SHIP_MINT_KNOWN_HOOKS = Object.freeze(SHIP_MINT_MAINNET ? { [SHIP_MINT_MAINNET_HOOK_HASH]: SHIP_MINT_MAINNET_DEFINITION_PARAMETERS } : { [SHIP_MINT_HOOK_HASH]: SHIP_MINT_DEFINITION_PARAMETERS, [SHIP_MINT_V6_HOOK_HASH]: SHIP_MINT_V6_DEFINITION_PARAMETERS });
var knownHook = /* @__PURE__ */ __name((x) => typeof x === "string" && Object.hasOwn(SHIP_MINT_KNOWN_HOOKS, x), "knownHook");
var hexText = /* @__PURE__ */ __name((h) => new TextDecoder().decode(Uint8Array.from(h.match(/../g) || [], (x) => parseInt(x, 16))), "hexText");
function checkedParameters(rows) {
  const out = {};
  if (!Array.isArray(rows)) throw Error("mint-parameters-unproven");
  for (const row of rows) {
    const p = row?.HookParameter;
    if (!p || Object.keys(row).length !== 1 || Object.keys(p).some((k2) => !["HookParameterName", "HookParameterValue"].includes(k2)) || !/^(?:[0-9a-f]{2})+$/i.test(p.HookParameterName || "") || !/^(?:[0-9a-f]{2})+$/i.test(p.HookParameterValue || "")) throw Error("mint-parameters-invalid");
    const k = hexText(p.HookParameterName);
    if (k in out) throw Error("mint-parameters-duplicate");
    out[k] = p.HookParameterValue.toUpperCase();
  }
  return out;
}
__name(checkedParameters, "checkedParameters");
function verifiedMintHook(objects, definition) {
  const rows = objects.account_objects;
  if (objects.account !== SHIP_MINT_ISSUER_EXPECTED || !Array.isArray(rows) || rows.length !== 1 || objects.marker || !Array.isArray(rows[0].Hooks) || rows[0].Hooks.length !== 1) throw Error("mint-chain-unproven");
  const h = rows[0].Hooks[0]?.Hook, d = definition.node;
  if (!h || !knownHook(h.HookHash) || d?.HookHash !== h.HookHash || d.LedgerEntryType !== "HookDefinition") throw Error("mint-hook-changed");
  const expected = SHIP_MINT_KNOWN_HOOKS[h.HookHash];
  const allowed = ["HookHash", "HookNamespace", "HookOn", "HookCanEmit", "HookApiVersion", "Flags", "HookParameters", "HookGrants"];
  if (Object.keys(h).some((k) => !allowed.includes(k)) || "HookOnIncoming" in d || "HookOnOutgoing" in d || "HookName" in d) throw Error("mint-hook-fields-unproven");
  if (d.HookNamespace !== SHIP_MINT_NAMESPACE || (Object.hasOwn(h, "HookNamespace") ? h.HookNamespace : d.HookNamespace) !== SHIP_MINT_NAMESPACE) throw Error("mint-namespace-changed");
  if (d.HookOn !== SHIP_MINT_HOOK_ON || (Object.hasOwn(h, "HookOn") ? h.HookOn : d.HookOn) !== SHIP_MINT_HOOK_ON) throw Error("mint-payment-trigger-changed");
  if (d.HookCanEmit !== SHIP_MINT_CAN_EMIT || (Object.hasOwn(h, "HookCanEmit") ? h.HookCanEmit : d.HookCanEmit) !== SHIP_MINT_CAN_EMIT) throw Error("mint-emissions-changed");
  if (d.Flags !== 0 || (Object.hasOwn(h, "Flags") ? h.Flags : 0) !== 0 || d.HookApiVersion !== 0 || (Object.hasOwn(h, "HookApiVersion") ? h.HookApiVersion : 0) !== 0 || h.HookGrants !== void 0 && (!Array.isArray(h.HookGrants) || h.HookGrants.length)) throw Error("mint-hook-flags-changed");
  const dp = checkedParameters(d.HookParameters);
  if (Object.keys(dp).length !== Object.keys(expected).length || Object.entries(expected).some(([k, v]) => dp[k] !== v)) throw Error("mint-defaults-changed");
  const hp = checkedParameters(Object.hasOwn(h, "HookParameters") ? h.HookParameters : []);
  for (const [k, v] of Object.entries(hp)) if (!(k in dp) || k !== "AMOUNT" && v !== dp[k]) throw Error("mint-parameter-override-changed");
  return effectiveAmount(d.HookParameters, h.HookParameters);
}
__name(verifiedMintHook, "verifiedMintHook");
function provenEnvelope(v, { ledger, hash } = {}) {
  if (v.validated !== true || !Number.isSafeInteger(v.ledger_index) || v.ledger_index <= 0 || !/^[0-9a-f]{64}$/i.test(v.ledger_hash || "") || ledger !== void 0 && v.ledger_index !== ledger || hash !== void 0 && v.ledger_hash !== hash) throw Error("mint-ledger-unproven");
}
__name(provenEnvelope, "provenEnvelope");
function createMintPriceGate({ cfg, issuer = SHIP_MINT_ISSUER_EXPECTED, fetchImpl = globalThis.fetch, now = Date.now, ttlMs = 3e3 } = {}) {
  let cached = null, inflight = null;
  async function rpc2(method, params) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 8e3);
    try {
      const r = await fetchImpl(cfg.rpc, { method: "POST", signal: ac.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ method, params: [params] }) });
      if (!r.ok) throw Error("mint-price-rpc");
      const j = await r.json(), v = j.result || j;
      if (v.error) throw Error("mint-price-rpc");
      return v;
    } finally {
      clearTimeout(t);
    }
  }
  __name(rpc2, "rpc");
  async function inspect({ fresh = false } = {}) {
    if (!fresh && cached && now() - cached.at < ttlMs) return cached;
    if (inflight) {
      await inflight;
      if (!fresh) return cached;
    }
    inflight = (async () => {
      try {
        if (cfg?.networkId !== SHIP_MINT_NETWORK_ID || issuer !== SHIP_MINT_ISSUER_EXPECTED) throw Error("mint-network-issuer");
        const network = await rpc2("server_info", {});
        if (network.info?.network_id !== SHIP_MINT_NETWORK_ID) throw Error("mint-network-unproven");
        const objects = await rpc2("account_objects", { account: issuer, type: "hook", ledger_index: "validated" });
        provenEnvelope(objects);
        const installed = objects.account_objects?.[0]?.Hooks?.[0]?.Hook?.HookHash;
        if (!knownHook(installed)) throw Error("mint-hook-changed");
        const ledger = objects.ledger_index, hash = objects.ledger_hash, def = await rpc2("ledger_entry", { hook_definition: installed, ledger_index: ledger });
        provenEnvelope(def, { ledger, hash });
        const amount = verifiedMintHook(objects, def);
        const allowed = SHIP_MINT_ALLOWED_DROPS.includes(amount);
        cached = { ready: allowed, configuredDrops: SHIP_MINT_DROPS, authoritativeDrops: amount, networkId: SHIP_MINT_NETWORK_ID, ledger_index: ledger, ledger_hash: hash, at: now(), error: allowed ? null : "mint-price-not-ready" };
      } catch (e) {
        cached = { ready: false, configuredDrops: SHIP_MINT_DROPS, authoritativeDrops: null, at: now(), error: String(e.message || e) };
      }
      return cached;
    })().finally(() => {
      inflight = null;
    });
    return inflight;
  }
  __name(inspect, "inspect");
  return { inspect };
}
__name(createMintPriceGate, "createMintPriceGate");

// _lib/mint.js
var RPC = "https://xahau.network";
var CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "authorization, x-hunt-sid, x-mint-prev-uuid, x-xaman-user-token, x-sh-session-proof, x-sh-session-check, x-sh-node-keys" };
var mintInstruction = /* @__PURE__ */ __name((lang, xah = SHIP_MINT_XAH) => lang === "ru" ? `\u041C\u0438\u043D\u0442 NFT \u043A\u043E\u0440\u0430\u0431\u043B\u044F Space Hunt \xB7 ${xah} XAH \xB7 \u0445\u0443\u043A \u0441\u043C\u0438\u043D\u0442\u0438\u0442 \u043A\u043E\u0440\u0430\u0431\u043B\u044C \u0441\u043B\u0443\u0447\u0430\u0439\u043D\u043E\u0439 \u0440\u0435\u0434\u043A\u043E\u0441\u0442\u0438` : `Mint a Space Hunt NFT ship \xB7 ${xah} XAH \xB7 random-rarity ship minted by the Hook`, "mintInstruction");
var MINT_INSTRUCTION = { en: mintInstruction("en"), ru: mintInstruction("ru") };
function buildShipMintPayload({ account, drops }) {
  if (!isAddr(account)) throw Error("mint-session-required");
  if (!SHIP_MINT_ALLOWED_DROPS.includes(String(drops))) throw Error("mint-price-not-ready");
  return { TransactionType: "Payment", Account: account, Destination: SHIP_MINT_ISSUER_EXPECTED, Amount: String(drops), NetworkID: SHIP_MINT_NETWORK_ID };
}
__name(buildShipMintPayload, "buildShipMintPayload");
var gate = null;
var priceGate = /* @__PURE__ */ __name((env) => gate || (gate = createMintPriceGate({ cfg: { rpc: env && env.XAHAU_RPC || RPC, networkId: SHIP_MINT_NETWORK_ID } })), "priceGate");
async function info(env, fresh) {
  const price = await priceGate(env).inspect({ fresh });
  const drops = price.ready ? price.authoritativeDrops : SHIP_MINT_DROPS;
  return {
    live: xummConfigured(env),
    issuer: SHIP_MINT_ISSUER_EXPECTED,
    drops,
    xah: Number(drops) / 1e6,
    networkId: SHIP_MINT_NETWORK_ID,
    priceReady: !!price.ready,
    priceError: price.error || null,
    authoritativeDrops: price.authoritativeDrops ?? null
  };
}
__name(info, "info");
var mine = /* @__PURE__ */ __name(async (j, address) => {
  const b = blobOf(j);
  return b.k === "mint" && b.a === await sha256hex(address);
}, "mine");
async function onRequestMint({ request, env }) {
  const url = new URL(request.url), method = request.method.toUpperCase();
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    const uuid = url.searchParams.get("uuid");
    if (method === "GET" && !uuid) return J(await info(env, url.searchParams.get("fresh") === "1"), 200, CORS);
    const who = await verifySession(env, bearer(request));
    if (method === "GET") {
      if (!UUID_RE.test(uuid || "") || !who || !xummConfigured(env)) return J({ live: xummConfigured(env), uuid, status: "unknown" }, 200, CORS);
      let j2;
      try {
        j2 = await xumm(env, "GET", "/payload/" + uuid);
      } catch {
        return J({ live: true, uuid, status: "unknown" }, 200, CORS);
      }
      if (!await mine(j2, who.address)) return J({ live: true, uuid, status: "unknown" }, 200, CORS);
      const meta = j2.meta || {}, resp = j2.response || {};
      if (meta.signed) return J({ live: true, uuid, status: "signed", account: resp.account || null, txid: resp.txid || null, dispatched: resp.dispatched_result || null }, 200, CORS);
      if (meta.cancelled || meta.signed === false && meta.resolved) return J({ live: true, uuid, status: "rejected" }, 200, CORS);
      if (meta.expired) return J({ live: true, uuid, status: "expired" }, 200, CORS);
      return J({ live: true, uuid, status: meta.opened ? "opened" : "pending" }, 200, CORS);
    }
    if (method !== "POST") return J({ error: "method" }, 405, CORS);
    const base = await info(env, true);
    if (!base.live) return J({ ...base, error: "not-live" }, 200, CORS);
    if (!base.priceReady) return J({ ...base, error: "mint-price-not-ready" }, 200, CORS);
    const address = String(url.searchParams.get("address") || "").trim();
    if (!who || who.address !== address || who.sid !== (request.headers.get("x-hunt-sid") || "")) return J({ ...base, error: "mint-session-required" }, 200, CORS);
    { const sc = await sessionCurrent(env, request, who); if (!sc.ok) return J({ ...base, error: "mint-session-required", reason: sc.reason }, 401, CORS); }   // t2802 v4: the node's signed verdict
    if (limited(request, { key: "mint-start", max: 12 })) return J({ ...base, error: "slow-down" }, 429, CORS);
    const prev = request.headers.get("x-mint-prev-uuid") || "";
    if (UUID_RE.test(prev)) {
      try {
        const pj = await xumm(env, "GET", "/payload/" + prev);
        if (await mine(pj, address) && !(pj.meta && pj.meta.signed)) await xumm(env, "DELETE", "/payload/" + prev);
      } catch {
      }
    }
    const ut = request.headers.get("x-xaman-user-token") || "";
    const lang = /^ru\b/i.test(request.headers.get("accept-language") || "") ? "ru" : "en";
    const body = {
      txjson: buildShipMintPayload({ account: address, drops: base.drops }),
      options: { submit: true, expire: 10 },
      custom_meta: { instruction: mintInstruction(lang, base.xah), blob: { k: "mint", a: await sha256hex(address) } }
    };
    if (/^[0-9a-f-]{36}$/i.test(ut)) body.user_token = ut;
    const j = await xumm(env, "POST", "/payload", body), p = present(j);
    return J({ ...base, uuid: p.uuid, web: p.web, qr: p.qr, deeplink: p.deeplink, pushed: !!j.pushed, ws: p.ws }, 200, CORS);
  } catch (e) {
    return J({ live: xummConfigured(env), error: "xaman-unavailable" }, 502, CORS);
  }
}
__name(onRequestMint, "onRequestMint");
var RIPPLE_EPOCH_MS = 9466848e5;
var hexToUtf8 = /* @__PURE__ */ __name((h) => {
  try {
    return new TextDecoder().decode(Uint8Array.from(String(h || "").match(/.{2}/g) || [], (x) => parseInt(x, 16)));
  } catch {
    return "";
  }
}, "hexToUtf8");
var V6 = /^https:\/\/violet-defeated-hoverfly-501\.mypinata\.cloud\/ipfs\/bafybeibqxio2s33lv74j4mtwkqxln2fvi4yt5x723heuexlshxepemysky\/(\d{4})\.json\?s=(\d{4,8})$/;
function shipIdFromUri(uri) {
  const s = String(uri || "").trim();
  if (s.length > 256) return null;
  const m = s.match(/^spacehunt:ship:v(\d+):(\d{1,4})(?::(\d{1,8}))?$/i), v3 = m ? null : s.match(/^ipfs:\/\/b[a-z2-7]{40,100}\/(\d{4})\.json#(\d{4,8})$/) || s.match(V6);
  if (!m && !v3) return null;
  const id = Number(m ? m[2] : v3[1]);
  return Number.isFinite(id) && id >= 1 && id <= 99 ? id : null;
}
__name(shipIdFromUri, "shipIdFromUri");
function parseIssuerTxs(entries, { issuer = SHIP_MINT_ISSUER_EXPECTED, drops = SHIP_MINT_ALLOWED_DROPS } = {}) {
  const payments = [], mints = [], okDrops = [].concat(drops).map(String);
  for (const e of entries || []) {
    const tx = e.tx || e.tx_json || e.transaction || {}, meta = e.meta || e.metaData || {};
    if (e.validated === false || meta.TransactionResult !== "tesSUCCESS") continue;
    const hash = tx.hash || e.hash || null, at = tx.date != null ? tx.date * 1e3 + RIPPLE_EPOCH_MS : 0, ledger = tx.ledger_index || e.ledger_index || null;
    if (tx.TransactionType === "Payment" && tx.Destination === issuer && tx.Account !== issuer && okDrops.includes(String(tx.Amount))) payments.push({ txid: hash, account: tx.Account, at, ledger });
    else if (tx.TransactionType === "Remit" && tx.Account === issuer && tx.MintURIToken) {
      const uri = hexToUtf8(tx.MintURIToken.URI);
      let tokenId = null;
      for (const n of meta.AffectedNodes || []) {
        const c = n.CreatedNode;
        if (c && c.LedgerEntryType === "URIToken") {
          tokenId = c.LedgerIndex;
          break;
        }
      }
      mints.push({ txid: hash, account: tx.Destination, parent: tx.EmitDetails && tx.EmitDetails.EmitParentTxnID || null, serial: tx.DestinationTag ?? null, uri, shipId: shipIdFromUri(uri), tokenId, at, ledger });
    }
  }
  return { payments, mints };
}
__name(parseIssuerTxs, "parseIssuerTxs");
function matchMint({ payments, mints }, { address = "", since = 0, slackMs = 15e3 } = {}) {
  const pay = payments.find((p) => p.at >= since - slackMs && (!address || p.account === address));
  if (!pay) return { paid: null, minted: null };
  return { paid: pay, minted: mints.find((m) => m.parent === pay.txid) || mints.find((m) => m.account === pay.account && m.at >= pay.at) || null };
}
__name(matchMint, "matchMint");
async function onRequestMintWatch({ request, env }) {
  const url = new URL(request.url), address = String(url.searchParams.get("address") || "").trim(), since = Number(url.searchParams.get("since")) || 0;
  const H2 = { "access-control-allow-origin": "*" };
  if (address && !isAddr(address)) return J({ ok: false, error: "bad-address" }, 400, H2);
  try {
    const r = await fetch(env && env.XAHAU_RPC || RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(8e3),
      body: JSON.stringify({ method: "account_tx", params: [{ account: SHIP_MINT_ISSUER_EXPECTED, limit: 60, forward: false, ledger_index_min: -1, ledger_index_max: -1 }] })
    });
    const j = await r.json(), res = j.result || j;
    if (res.error) throw new Error(res.error_message || res.error);
    return J({ ok: true, issuer: SHIP_MINT_ISSUER_EXPECTED, address: address || null, since, ...matchMint(parseIssuerTxs(res.transactions), { address, since }) }, 200, H2);
  } catch (e) {
    return J({ ok: false, error: String(e.message || e).slice(0, 80) }, 200, H2);
  }
}
__name(onRequestMintWatch, "onRequestMintWatch");

// ../.wrangler/tmp/pages-Nx1KhB/functionsRoutes-0.6863883843297132.mjs
var routes = [
  {
    routePath: "/api/xaman-pay/ticket/:path*",
    mountPath: "/api/xaman-pay/ticket",
    method: "",
    middlewares: [],
    modules: [onRequestTicket]
  },
  {
    routePath: "/api/xaman-pay/ticket",
    mountPath: "/api/xaman-pay/ticket",
    method: "",
    middlewares: [],
    modules: [onRequestTicket]
  },
  {
    routePath: "/api/xaman-auth/:path*",
    mountPath: "/api/xaman-auth",
    method: "",
    middlewares: [],
    modules: [onRequestAuth]
  },
  {
    routePath: "/cluster/status.json",
    mountPath: "/cluster",
    method: "OPTIONS",
    middlewares: [],
    modules: [onRequestOptions]
  },
  {
    routePath: "/api/ship-mint",
    mountPath: "/api",
    method: "",
    middlewares: [],
    modules: [onRequestMint]
  },
  {
    routePath: "/api/ship-mint-watch",
    mountPath: "/api",
    method: "",
    middlewares: [],
    modules: [onRequestMintWatch]
  },
  {
    routePath: "/api/xaman-auth",
    mountPath: "/api/xaman-auth",
    method: "",
    middlewares: [],
    modules: [onRequestAuth]
  },
  {
    routePath: "/cluster/status.json",
    mountPath: "/cluster",
    method: "",
    middlewares: [],
    modules: [onRequest]
  }
];

// ../../../home/box/.npm/_npx/32026684e21afda6/node_modules/path-to-regexp/dist.es2015/index.js
function lexer(str) {
  var tokens = [];
  var i = 0;
  while (i < str.length) {
    var char = str[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", index: i, value: str[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: str[i++] });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: str[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: str[i++] });
      continue;
    }
    if (char === ":") {
      var name = "";
      var j = i + 1;
      while (j < str.length) {
        var code = str.charCodeAt(j);
        if (
          // `0-9`
          code >= 48 && code <= 57 || // `A-Z`
          code >= 65 && code <= 90 || // `a-z`
          code >= 97 && code <= 122 || // `_`
          code === 95
        ) {
          name += str[j++];
          continue;
        }
        break;
      }
      if (!name)
        throw new TypeError("Missing parameter name at ".concat(i));
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      var count = 1;
      var pattern = "";
      var j = i + 1;
      if (str[j] === "?") {
        throw new TypeError('Pattern cannot start with "?" at '.concat(j));
      }
      while (j < str.length) {
        if (str[j] === "\\") {
          pattern += str[j++] + str[j++];
          continue;
        }
        if (str[j] === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (str[j] === "(") {
          count++;
          if (str[j + 1] !== "?") {
            throw new TypeError("Capturing groups are not allowed at ".concat(j));
          }
        }
        pattern += str[j++];
      }
      if (count)
        throw new TypeError("Unbalanced pattern at ".concat(i));
      if (!pattern)
        throw new TypeError("Missing pattern at ".concat(i));
      tokens.push({ type: "PATTERN", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: str[i++] });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}
__name(lexer, "lexer");
function parse(str, options) {
  if (options === void 0) {
    options = {};
  }
  var tokens = lexer(str);
  var _a = options.prefixes, prefixes = _a === void 0 ? "./" : _a, _b = options.delimiter, delimiter = _b === void 0 ? "/#?" : _b;
  var result = [];
  var key = 0;
  var i = 0;
  var path = "";
  var tryConsume = /* @__PURE__ */ __name(function(type) {
    if (i < tokens.length && tokens[i].type === type)
      return tokens[i++].value;
  }, "tryConsume");
  var mustConsume = /* @__PURE__ */ __name(function(type) {
    var value2 = tryConsume(type);
    if (value2 !== void 0)
      return value2;
    var _a2 = tokens[i], nextType = _a2.type, index = _a2.index;
    throw new TypeError("Unexpected ".concat(nextType, " at ").concat(index, ", expected ").concat(type));
  }, "mustConsume");
  var consumeText = /* @__PURE__ */ __name(function() {
    var result2 = "";
    var value2;
    while (value2 = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR")) {
      result2 += value2;
    }
    return result2;
  }, "consumeText");
  var isSafe = /* @__PURE__ */ __name(function(value2) {
    for (var _i = 0, delimiter_1 = delimiter; _i < delimiter_1.length; _i++) {
      var char2 = delimiter_1[_i];
      if (value2.indexOf(char2) > -1)
        return true;
    }
    return false;
  }, "isSafe");
  var safePattern = /* @__PURE__ */ __name(function(prefix2) {
    var prev = result[result.length - 1];
    var prevText = prefix2 || (prev && typeof prev === "string" ? prev : "");
    if (prev && !prevText) {
      throw new TypeError('Must have text between two parameters, missing text after "'.concat(prev.name, '"'));
    }
    if (!prevText || isSafe(prevText))
      return "[^".concat(escapeString(delimiter), "]+?");
    return "(?:(?!".concat(escapeString(prevText), ")[^").concat(escapeString(delimiter), "])+?");
  }, "safePattern");
  while (i < tokens.length) {
    var char = tryConsume("CHAR");
    var name = tryConsume("NAME");
    var pattern = tryConsume("PATTERN");
    if (name || pattern) {
      var prefix = char || "";
      if (prefixes.indexOf(prefix) === -1) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || safePattern(prefix),
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    var value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    var open = tryConsume("OPEN");
    if (open) {
      var prefix = consumeText();
      var name_1 = tryConsume("NAME") || "";
      var pattern_1 = tryConsume("PATTERN") || "";
      var suffix = consumeText();
      mustConsume("CLOSE");
      result.push({
        name: name_1 || (pattern_1 ? key++ : ""),
        pattern: name_1 && !pattern_1 ? safePattern(prefix) : pattern_1,
        prefix,
        suffix,
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    mustConsume("END");
  }
  return result;
}
__name(parse, "parse");
function match(str, options) {
  var keys = [];
  var re = pathToRegexp(str, keys, options);
  return regexpToFunction(re, keys, options);
}
__name(match, "match");
function regexpToFunction(re, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.decode, decode = _a === void 0 ? function(x) {
    return x;
  } : _a;
  return function(pathname) {
    var m = re.exec(pathname);
    if (!m)
      return false;
    var path = m[0], index = m.index;
    var params = /* @__PURE__ */ Object.create(null);
    var _loop_1 = /* @__PURE__ */ __name(function(i2) {
      if (m[i2] === void 0)
        return "continue";
      var key = keys[i2 - 1];
      if (key.modifier === "*" || key.modifier === "+") {
        params[key.name] = m[i2].split(key.prefix + key.suffix).map(function(value) {
          return decode(value, key);
        });
      } else {
        params[key.name] = decode(m[i2], key);
      }
    }, "_loop_1");
    for (var i = 1; i < m.length; i++) {
      _loop_1(i);
    }
    return { path, index, params };
  };
}
__name(regexpToFunction, "regexpToFunction");
function escapeString(str) {
  return str.replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
__name(escapeString, "escapeString");
function flags(options) {
  return options && options.sensitive ? "" : "i";
}
__name(flags, "flags");
function regexpToRegexp(path, keys) {
  if (!keys)
    return path;
  var groupsRegex = /\((?:\?<(.*?)>)?(?!\?)/g;
  var index = 0;
  var execResult = groupsRegex.exec(path.source);
  while (execResult) {
    keys.push({
      // Use parenthesized substring match if available, index otherwise
      name: execResult[1] || index++,
      prefix: "",
      suffix: "",
      modifier: "",
      pattern: ""
    });
    execResult = groupsRegex.exec(path.source);
  }
  return path;
}
__name(regexpToRegexp, "regexpToRegexp");
function arrayToRegexp(paths, keys, options) {
  var parts = paths.map(function(path) {
    return pathToRegexp(path, keys, options).source;
  });
  return new RegExp("(?:".concat(parts.join("|"), ")"), flags(options));
}
__name(arrayToRegexp, "arrayToRegexp");
function stringToRegexp(path, keys, options) {
  return tokensToRegexp(parse(path, options), keys, options);
}
__name(stringToRegexp, "stringToRegexp");
function tokensToRegexp(tokens, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.strict, strict = _a === void 0 ? false : _a, _b = options.start, start2 = _b === void 0 ? true : _b, _c = options.end, end = _c === void 0 ? true : _c, _d = options.encode, encode = _d === void 0 ? function(x) {
    return x;
  } : _d, _e = options.delimiter, delimiter = _e === void 0 ? "/#?" : _e, _f = options.endsWith, endsWith = _f === void 0 ? "" : _f;
  var endsWithRe = "[".concat(escapeString(endsWith), "]|$");
  var delimiterRe = "[".concat(escapeString(delimiter), "]");
  var route = start2 ? "^" : "";
  for (var _i = 0, tokens_1 = tokens; _i < tokens_1.length; _i++) {
    var token = tokens_1[_i];
    if (typeof token === "string") {
      route += escapeString(encode(token));
    } else {
      var prefix = escapeString(encode(token.prefix));
      var suffix = escapeString(encode(token.suffix));
      if (token.pattern) {
        if (keys)
          keys.push(token);
        if (prefix || suffix) {
          if (token.modifier === "+" || token.modifier === "*") {
            var mod = token.modifier === "*" ? "?" : "";
            route += "(?:".concat(prefix, "((?:").concat(token.pattern, ")(?:").concat(suffix).concat(prefix, "(?:").concat(token.pattern, "))*)").concat(suffix, ")").concat(mod);
          } else {
            route += "(?:".concat(prefix, "(").concat(token.pattern, ")").concat(suffix, ")").concat(token.modifier);
          }
        } else {
          if (token.modifier === "+" || token.modifier === "*") {
            throw new TypeError('Can not repeat "'.concat(token.name, '" without a prefix and suffix'));
          }
          route += "(".concat(token.pattern, ")").concat(token.modifier);
        }
      } else {
        route += "(?:".concat(prefix).concat(suffix, ")").concat(token.modifier);
      }
    }
  }
  if (end) {
    if (!strict)
      route += "".concat(delimiterRe, "?");
    route += !options.endsWith ? "$" : "(?=".concat(endsWithRe, ")");
  } else {
    var endToken = tokens[tokens.length - 1];
    var isEndDelimited = typeof endToken === "string" ? delimiterRe.indexOf(endToken[endToken.length - 1]) > -1 : endToken === void 0;
    if (!strict) {
      route += "(?:".concat(delimiterRe, "(?=").concat(endsWithRe, "))?");
    }
    if (!isEndDelimited) {
      route += "(?=".concat(delimiterRe, "|").concat(endsWithRe, ")");
    }
  }
  return new RegExp(route, flags(options));
}
__name(tokensToRegexp, "tokensToRegexp");
function pathToRegexp(path, keys, options) {
  if (path instanceof RegExp)
    return regexpToRegexp(path, keys);
  if (Array.isArray(path))
    return arrayToRegexp(path, keys, options);
  return stringToRegexp(path, keys, options);
}
__name(pathToRegexp, "pathToRegexp");

// ../../../home/box/.npm/_npx/32026684e21afda6/node_modules/wrangler/templates/pages-template-worker.ts
var escapeRegex = /[.+?^${}()|[\]\\]/g;
function getOriginalPathPrefix(requestPath, normalizedPrefix) {
  let end = 0;
  for (let index = 0; index < normalizedPrefix.length; index++) {
    end++;
    if (normalizedPrefix[index] === "/") {
      while (requestPath[end] === "/") {
        end++;
      }
    }
  }
  return requestPath.slice(0, end);
}
__name(getOriginalPathPrefix, "getOriginalPathPrefix");
function* executeRequest(request) {
  const requestPath = new URL(request.url).pathname;
  const normalizedRequestPath = requestPath.replace(/\/+/g, "/");
  for (const route of [...routes].reverse()) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath) || routeMatcher(normalizedRequestPath);
    const originalMountMatch = mountMatcher(requestPath);
    const mountMatchResult = originalMountMatch || mountMatcher(normalizedRequestPath);
    if (matchResult && mountMatchResult) {
      const path = originalMountMatch ? originalMountMatch.path : getOriginalPathPrefix(requestPath, mountMatchResult.path);
      for (const handler of route.middlewares.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path
        };
      }
    }
  }
  for (const route of routes) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: true
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult && route.modules.length) {
      for (const handler of route.modules.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: matchResult.path
        };
      }
      break;
    }
  }
}
__name(executeRequest, "executeRequest");
var pages_template_worker_default = {
  async fetch(originalRequest, env, workerContext) {
    let request = originalRequest;
    const handlerIterator = executeRequest(request);
    let data = {};
    let isFailOpen = false;
    const next = /* @__PURE__ */ __name(async (input, init) => {
      if (input !== void 0) {
        let url = input;
        if (typeof input === "string") {
          url = new URL(input, request.url).toString();
        }
        request = new Request(url, init);
      }
      const result = handlerIterator.next();
      if (result.done === false) {
        const { handler, params, path } = result.value;
        const context = {
          request: new Request(request.clone()),
          functionPath: path,
          next,
          params,
          get data() {
            return data;
          },
          set data(value) {
            if (typeof value !== "object" || value === null) {
              throw new Error("context.data must be an object");
            }
            data = value;
          },
          env,
          waitUntil: workerContext.waitUntil.bind(workerContext),
          passThroughOnException: /* @__PURE__ */ __name(() => {
            isFailOpen = true;
          }, "passThroughOnException")
        };
        const response = await handler(context);
        if (!(response instanceof Response)) {
          throw new Error("Your Pages function should return a Response");
        }
        return cloneResponse(response);
      } else if ("ASSETS") {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      } else {
        const response = await fetch(request);
        return cloneResponse(response);
      }
    }, "next");
    try {
      return await next();
    } catch (error) {
      if (isFailOpen) {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      }
      throw error;
    }
  }
};
var cloneResponse = /* @__PURE__ */ __name((response) => (
  // https://fetch.spec.whatwg.org/#null-body-status
  new Response(
    [101, 204, 205, 304].includes(response.status) ? null : response.body,
    response
  )
), "cloneResponse");
export {
  pages_template_worker_default as default
};
