// t2800 v3: the ONE place that turns the node's 'hull' reply into client actions (node cwqehrzi: {t:'hull',nft,max,hp} or {t:'hull',denied:true,why:'not-owned'|'unknown-hull'};
// older nodes: {denied:<id>, reason}). The node is the authority for the hull it simulates: its max/hp are applied as they are (no min-clamp against the client's own number),
// and a hull the node did not apply is shown as what the node runs (the base ship) instead of a 86/110 mismatch. Pure: main.js applies the result.
// cur = { nftId: selected NFT ship id or 0, hp: current client hp }; returns { skin, save, hp, note } — skin: null (keep) | id to apply (0 = base ship); hp: null (keep) | number; note: i18n key (+args) or null
export function hullReply(m, cur) {
  const out = { skin: null, save: false, hp: null, note: null, noteArgs: null, clampToHull: false };
  if (!m || typeof m !== 'object') return out;
  if (m.denied) {   // true (new) or the refused ship id (old node)
    if (cur.nftId && (m.denied === true || Number(m.denied) === cur.nftId)) {
      out.skin = 0; out.save = true; out.clampToHull = true;   // the selection is not owned: forget it, base ship (saved, as before)
      out.note = m.why === 'unknown-hull' ? 'hull.unknown' : (m.why === 'not-owned' || m.denied === true || !m.reason) ? 'm0369' : null; out.noteArgs = null;
      if (out.note === null) { out.note = 'reason'; out.noteArgs = { reason: m.reason, id: cur.nftId }; }   // old node text, localized by main.js
    }
    return out;
  }
  const max = Number(m.max);
  if (Number.isFinite(max) && max > 0) {
    const nid = m.nft != null ? Number(m.nft) || 0 : cur.nftId;
    if (nid !== cur.nftId) {   // the node runs another hull than the one selected (e.g. nft flag not on yet): show that one, never save it as the selection
      out.skin = nid; out.save = false;
      if (nid === 0) { out.note = 'hull.notApplied'; }
    }
    const hp = Number(m.hp);
    out.hp = Number.isFinite(hp) && hp > 0 ? Math.min(hp, max) : Math.min(cur.hp, max);
  }
  return out;
}
