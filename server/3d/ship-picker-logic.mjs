import '../locales/runtime.js';
// t1117: pure ship-picker availability (no DOM). Base id=0 always ownable; NFT hulls need ownership.
/** @param {{ shipLocked: boolean, owned: number[], cur: number, id: number }} p */
export function shipCardState({ shipLocked, owned, cur, id }) {
  const isBase = id === 0;
  const ownedOk = isBase || (Array.isArray(owned) && owned.includes(id));
  const selectable = !shipLocked && ownedOk;
  const chosen = id === cur;
  const dimmed = shipLocked || !ownedOk; // lobby lock dims all; missing NFT dims that card only
  return {
    id,
    isBase,
    ownedOk,
    selectable,
    chosen,
    disabled: !selectable,
    dimmed: dimmed && !chosen, // chosen stays visible even in lobby lock (current hull)
    className: [
      'pfShip',
      isBase ? 'base' : '',
      ownedOk && !shipLocked ? 'avail' : '',
      chosen ? 'on' : '',
    ].filter(Boolean).join(' '),
  };
}

export function shipPickerBanner({ shipLocked, noNft }) {
  if (shipLocked) return { kind: 'lobby', text: globalThis.SpaceHuntI18n.t("m0141") };
  if (noNft) return { kind: 'nft-hint', text: globalThis.SpaceHuntI18n.t("m1023") };
  return { kind: null, text: '' };
}

/** Click gate: base always ok when not lobby-locked; NFT needs ownership. */
export function canSelectShip({ shipLocked, owned, id }) {
  if (shipLocked) return { ok: false, why: 'lobby-lock' };
  if (id === 0) return { ok: true, why: null };
  if (!(owned || []).includes(id)) return { ok: false, why: 'not-owned' };
  return { ok: true, why: null };
}
