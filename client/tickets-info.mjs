// t2802 item 3: GET /api/tickets (CONTRACTS §3). The node answer is checked field by field before the client uses it:
// live only when live===true AND price is a finite number, ticketDrops a decimal string, pool an r-address and networkId an integer.
// The pay note is built from text nodes (no innerHTML with node data).
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export function parseTicketInfo(j) {
  if (!j || typeof j !== 'object' || typeof j.live !== 'boolean') return null;
  const price = typeof j.price === 'number' && Number.isFinite(j.price) && j.price > 0 && j.price <= 1e6 ? j.price : null;
  const ticketDrops = typeof j.ticketDrops === 'string' && /^[0-9]{1,18}$/.test(j.ticketDrops) ? j.ticketDrops : null;
  const pool = typeof j.pool === 'string' && R_ADDR.test(j.pool) ? j.pool : null;
  const networkId = Number.isInteger(j.networkId) && j.networkId > 0 && j.networkId < 1e9 ? j.networkId : null;
  const c = j.cluster && typeof j.cluster === 'object' ? j.cluster : null;
  const reason = c && (c.reason === 'sales-paused' || c.reason === 'bank-unreadable') ? c.reason : (c && c.salesPaused === true ? 'sales-paused' : null);
  const live = j.live === true && price != null && ticketDrops != null && pool != null && networkId != null;
  return { live, price, ticketDrops, pool, networkId, reason: live ? null : reason };
}
export function payNoteFill(el, info, t) {
  const doc = el.ownerDocument, b = s => { const e = doc.createElement('b'); e.textContent = s; return e; };
  el.textContent = '';
  if (!info || !info.live) { if (info && info.reason === 'sales-paused') el.textContent = t('tickets.paused'); return; }
  el.append(doc.createTextNode(t('m0081') + ' '), b(info.price + ' XAH'), doc.createTextNode(' ' + t('m0082', { p1: info.ticketDrops }) + ' '), b(info.pool), doc.createTextNode(' ' + t('m0083', { p3: info.networkId })));
}
