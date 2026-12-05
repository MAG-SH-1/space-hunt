// Поля Payment игры. МЕМО НЕ СТАВИМ (ни в билете, ни в возврате, ни в выплате).
// Билет узнаём по: Destination = пул, Amount = drops билета, Account = плательщик, txid из Xaman payload,
// DestinationTag = destinationTag(kind, сессия, адрес). Вид платежа (ticket/next/refund/payout) зашит
// в старшие 3 бита тега — его читает статистика ворона без мемо (kindOfTag).
// parseMemos/huntMemo оставлены ТОЛЬКО для чтения старых tx в леджере (до отказа от мемо).

const CLASSIC = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

export function isClassicAddress(a) {
  return typeof a === 'string' && CLASSIC.test(a);
}

export function hexUtf8(s) {
  return Buffer.from(String(s), 'utf8').toString('hex').toUpperCase();
}

export function utf8Hex(hex) {
  if (hex == null) return '';
  const h = String(hex).replace(/\s+/g, '');
  if (!h || h.length % 2) return '';
  return Buffer.from(h, 'hex').toString('utf8');
}

export const TAG_KINDS = { ticket: 1, next: 2, refund: 3, payout: 4 };
const KIND_BY_CODE = Object.fromEntries(Object.entries(TAG_KINDS).map(([k, v]) => [v, k]));

// 32 бита: [kind:3][fnv1a(kind|session|address):29]. Тег никогда не 0.
export function destinationTag(kind, session, address) {
  const s = `${kind}|${session}|${address}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  const code = TAG_KINDS[kind] || 0;
  let low = (h >>> 0) & 0x1FFFFFFF;
  if (!code && !low) low = 1;
  return ((code << 29) >>> 0) + low;
}

export function kindOfTag(tag) {
  if (tag == null || !Number.isFinite(Number(tag))) return null;
  return KIND_BY_CODE[(Number(tag) >>> 29) & 7] || null;
}

// --- только чтение старых tx (legacy, до отказа от мемо) ---
export function parseMemos(memos) {
  const out = [];
  for (const wrap of memos || []) {
    const m = wrap && (wrap.Memo || wrap);
    if (!m) continue;
    const data = utf8Hex(m.MemoData);
    const parts = data.split('|');
    out.push({
      type: utf8Hex(m.MemoType), format: utf8Hex(m.MemoFormat), data,
      kind: parts[0] || '', session: parts[1] || '', address: parts[2] || '', extra: parts.slice(3).join('|'),
    });
  }
  return out;
}

export function huntMemo(memos) {
  return parseMemos(memos).find(m => m.type === 'hunt' || m.kind === 'ticket' || m.kind === 'next' || m.kind === 'refund' || m.kind === 'payout') || null;
}

// Платёж игрока → пул. Account не ставим: его подставит Xaman (= плательщик = адрес будущей выплаты).
export function buildTicketPayload({ pool, drops, networkId, session, address, kind }) {
  if (!isClassicAddress(pool)) throw new Error('pool address');
  if (address !== '*' && !isClassicAddress(address)) throw new Error('player address');   // '*' — открытый билет: ворон = подписант
  if (String(session).includes('|')) throw new Error('session contains |');
  const k = kind === 'next' ? 'next' : 'ticket';
  return {
    TransactionType: 'Payment',
    Destination: pool,
    Amount: String(drops),
    NetworkID: networkId,
    DestinationTag: destinationTag(k, session, address),
  };
}

// Платёж пула → игрок (возврат или выплата). `to` — ВСЕГДА Account платежа билета (плательщик).
export function buildPoolPayment({ pool, to, drops, networkId, kind, session, address }) {
  if (!isClassicAddress(pool) || !isClassicAddress(to)) throw new Error('address');
  if (to === pool) throw new Error('pool → pool');
  return {
    TransactionType: 'Payment',
    Account: pool,
    Destination: to,
    Amount: String(drops),
    NetworkID: networkId,
    DestinationTag: destinationTag(kind, session, address || to),
  };
}
