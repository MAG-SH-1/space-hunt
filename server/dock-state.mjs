// t1120: persistent dock identity is keyed by verified wallet, never browser cache.
// Only snapshot dock appearance, not world coordinates/loot/session state.
const fields = ['size','status','name','rep','vig','stake','backed','classLabel','guard','odinNft','eye','eyeHex','bg','bgFamily','licenseNo','paint'];
export function dockNode(address, record = {}) {
  const saved = record.node || {};
  const node = { address, type: 'raven', size: 2, status: 4, name: null, rep: 0, vig: 50, stake: 0, backed: 0, classLabel: 'odin-nft', guard: 'v5', odinNft: true };
  for (const k of fields) if (saved[k] != null) node[k] = structuredClone(saved[k]);
  return node;
}
export function overlayDocks(sm, records) {
  if (!Array.isArray(sm.nodes)) sm.nodes = [];
  for (const [address, rec] of records) {
    const saved = dockNode(address, rec), node = sm.nodes.find(n => n && n.address === address);
    if (!node) sm.nodes.push(saved);
    else {
      if (node.type !== 'raven') { node.type = 'raven'; node.size = Math.max(2, saved.size || 2, node.size || 1); node.odinNft = true; }
      // External/cached map can temporarily omit appearance. Preserve the last known paint.
      for (const k of fields) if (node[k] == null && saved[k] != null) node[k] = structuredClone(saved[k]);
    }
  }
  if (records.size) sm._newRavens = [...records.keys()];
  return sm;
}
export function snapshotDock(node) {
  const out = {};
  for (const k of fields) if (node[k] != null) out[k] = structuredClone(node[k]);
  return out;
}
export function dockState(address, sm, room) {
  const node = sm?.nodes?.find(n => n?.address === address && n.type === 'raven');
  if (!node) return { address, state: 'pending', node: null };
  // A registry/map node is NOT proof that a running hunt has this dock.
  if (room?.world && room.phase === 'hunt' && room.world.byAddr[address]?.type !== 'raven')
    return { address, state: 'next-hunt', node: null };
  return { address, state: 'ready', node };
}
