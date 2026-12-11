// t2800 v3: the ONE place that turns the node's 'hull' reply into client actions (node cwqehrzi: {t:'hull',nft,max,hp} or {t:'hull',denied:true,why:'not-owned'|'unknown-hull'};
// older nodes: {denied:<id>, reason}). The node is the authority for the hull it simulates: its max/hp are applied as they are (no min-clamp against the client's own number),
// and a hull the node did not apply is shown as what the node runs (the base ship) instead of a 86/110 mismatch. Pure: main.js applies the result.
// t2801 (hunt #126: Moon Barnacle selected, node ran the base Needlefly 86/86 because settings game.nftHullsFromSid = 127 and the hunt was #126): the threshold is read from the node's
// GET /api/settings (settings.session.game.nftHullsFromSid; it is NOT in /health settingsInfo). nftFromSid() parses it, nftPending() says 'the selected NFT hull is not applied yet', hullReply()
// words it ('hull.nftFromSid') and always returns what the node granted (grant) so the screen shows the real hull. Pure; main.js fetches and paints.
export function nftFromSid(j) {
  const n = j && j.settings && j.settings.session && j.settings.session.game ? j.settings.session.game.nftHullsFromSid : null;
  return Number.isInteger(n) && n > 0 ? n : null;
}
export function nftPending({ nftId, sid, from }) { return nftId && Number.isInteger(from) && from > 0 && Number.isInteger(sid) && sid > 0 && sid < from ? from : null; }
export function grantText(name, g) {
  const hp = Math.round(Number(g && g.hp)), max = Math.round(Number(g && g.max));
  return name && Number.isFinite(hp) && Number.isFinite(max) && max > 0 ? name + ' ' + hp + '/' + max : '';
}
// cur = { nftId: selected NFT ship id or 0, hp: current client hp, sid: hunt number, from: nftHullsFromSid or null }; returns { skin, save, hp, note, noteArgs, grant } — skin: null (keep) | id to apply (0 = base ship); hp: null (keep) | number; note: i18n key (+args) or null; grant: {nft,max,hp} the node ran
export function hullReply(m, cur) {
  const out = { skin: null, save: false, hp: null, note: null, noteArgs: null, clampToHull: false, grant: null };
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
      if (nid === 0) { const pend = nftPending({ nftId: cur.nftId, sid: cur.sid, from: cur.from }); if (pend) { out.note = 'hull.nftFromSid'; out.noteArgs = { p0: pend }; } else out.note = 'hull.notApplied'; }
    }
    const hp = Number(m.hp);
    out.hp = Number.isFinite(hp) && hp > 0 ? Math.min(hp, max) : Math.min(cur.hp, max);
    out.grant = { nft: nid, max, hp: out.hp };
  }
  return out;
}
