import '../locales/runtime.js';
// t1119u: mint counter badge parts — label "MINT" stays in markup; only numbers update.
export function mintSupplyParts(v) {
  if (!v || !v.ok || v.minted == null || v.max == null) {
    return {
      num: '— / —',
      state: (v && v.error) ? 'bad' : 'wait',
      title: (v && v.error) ? (globalThis.SpaceHuntI18n.t("m1506",{p0:(v.error)})) : globalThis.SpaceHuntI18n.t("m0770"),
    };
  }
  return {
    num: String(v.minted) + ' / ' + String(v.max),
    state: '',
    title: 'Hook CNT/NUM · ' + (v.network || '') + ' · ' + (v.issuer || '')
      + (v.ledger_index != null ? ' · ledger ' + v.ledger_index : '')
      + (v.source ? ' · ' + v.source : ''),
  };
}

/** Ensure badge has fixed label + num child; returns num element. Does not wipe label on updates. */
export function ensureMintSupplyDom(el) {
  if (!el) return null;
  let lbl = el.querySelector('.pfMintSupplyLbl');
  let num = el.querySelector('.pfMintSupplyNum');
  if (!lbl || !num) {
    el.innerHTML = '<span class="pfMintSupplyLbl">MINT</span><span class="pfMintSupplyNum">— / —</span>';
    num = el.querySelector('.pfMintSupplyNum');
  }
  return num;
}

export function applyMintSupplyDom(el, v) {
  if (!el) return null;
  const num = ensureMintSupplyDom(el);
  const p = mintSupplyParts(v);
  num.textContent = p.num;
  el.className = 'pfMintSupply' + (p.state ? ' ' + p.state : '');
  el.title = p.title;
  // label must survive
  const lbl = el.querySelector('.pfMintSupplyLbl');
  if (lbl) lbl.textContent = 'MINT';
  return p;
}
