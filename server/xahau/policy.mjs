// Решение о возврате. Допуск = билет в room.paid на момент beginHunt (admitted).
// holdingForNext: оплата следующей сессии, пока она ещё не стала входным билетом лобби.
export function refundDecision({ phase, admitted, holdingForNext }) {
  if (admitted) return null;
  if (holdingForNext) return null;
  if (phase === 'lobby' || phase === 'verify') return 'left-before-start';
  if (phase === 'hunt' || phase === 'extract' || phase === 'end') return 'missed-window';
  return null;
}

export function payoutPlan(rows, dropsPerCoin) {
  const per = BigInt(dropsPerCoin);
  const out = [];
  for (const row of rows || []) {
    const balance = Math.floor(Number(row.balance) || 0);
    if (!row.address || balance <= 0) continue;
    out.push({
      address: row.address,
      balance,
      drops: (BigInt(balance) * per).toString(),
    });
  }
  return out;
}

// ОТКРЫТЫЙ билет: Payment на пул без мемо, DestinationTag = destinationTag(kind, сессия, '*'); ворон = Account платежа.
// Выплата и возврат — только на этот Account (плательщик). Проверку «есть ли ворон» держит сервер (карта Odin).
// Хук пула (hooks/pool-hook.c) умеет то же по реестру в hook state, но гейт ВЫКЛЮЧЕН (RAVEN_GATE=0) до mainnet.
export const OPEN_ADDRESS = '*';
export function ticketAdmission({ account, isRaven }) {
  if (!account) return { ok: false, why: 'account' };
  if (typeof isRaven === 'function' && !isRaven(account)) return { ok: false, why: 'not-raven' };
  return { ok: true, address: account };
}
export const NOT_RAVEN_RU = 'У этого аккаунта нет ворона — вход запрещён';
