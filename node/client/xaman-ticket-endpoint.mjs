// Server-side helper (STAGED, not installed): POST /api/cluster-ticket {sid, pubHex, account?} -> Xaman payload for the ticket Payment
// (client/ticket.js). The Xaman API key/secret stay on the web server (env XAMAN_API_KEY / XAMAN_API_SECRET, never sent to the
// browser, never logged). The server only builds a sign REQUEST; the player signs in Xaman; no server key touches the game.
// Before creating a payload it checks the session on the ledger (read-only): open, not full, before its deadline.
import { ticketTxjson } from './ticket.js';
export function makeTicketEndpoint({ tickets, pool = 'rshuntDAo3451etRiKw18juAknirjTtsnL', priceDrops = '10000000', fetchImpl = globalThis.fetch,
  apiUrl = 'https://xumm.app/api/v1/platform/payload', env = process.env, returnUrl = 'https://spacehunt.space/' } = {}) {
  return async function handle(body) {
    const sid = Number(body && body.sid), pubHex = String(body && body.pubHex || '').toUpperCase();
    if (!Number.isInteger(sid) || sid <= 0) return { status: 400, json: { error: 'sid' } };
    if (!/^ED[0-9A-F]{64}$/.test(pubHex)) return { status: 400, json: { error: 'game key' } };
    const [s, ledger] = await Promise.all([tickets.session(sid), tickets.validatedLedger()]);
    if (!s || s.status !== 1) return { status: 409, json: { error: 'session not open' } };
    if (s.seats >= s.cap) return { status: 409, json: { error: 'session full' } };
    if (ledger >= s.deadline) return { status: 409, json: { error: 'session expired' } };
    const txjson = ticketTxjson({ sid, pubHex, pool, priceDrops, account: body.account && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(body.account) ? body.account : undefined });
    if (!env.XAMAN_API_KEY || !env.XAMAN_API_SECRET) return { status: 503, json: { error: 'xaman not configured' } };
    const r = await fetchImpl(apiUrl, { method: 'POST', headers: { 'content-type': 'application/json', 'X-API-Key': env.XAMAN_API_KEY, 'X-API-Secret': env.XAMAN_API_SECRET },
      body: JSON.stringify({ txjson, options: { submit: true, expire: 5, return_url: { web: returnUrl } }, custom_meta: { identifier: `shevr-${sid}-${pubHex.slice(2, 14)}`, instruction: `Space Hunt ticket, session ${sid}` } }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.uuid) return { status: 502, json: { error: 'xaman' } };
    return { status: 200, json: { uuid: j.uuid, next: j.next && j.next.always, qr: j.refs && j.refs.qr_png, txjson } };
  };
}
