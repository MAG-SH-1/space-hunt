// t2835 (captain 12.12 00:43): TEMPORARY raven docks. Map of a hunt = baseline starmap (permanent docks, never changed here) + the session's payers
// whose raven licence the cluster proved on the K ledger (cfg.pub.docks, part of cfgHash). Pure function, no state: the next hunt starts again from
// the baseline, so a temp dock lives exactly one session. Same input -> same output on every node and in the client (Игра imports this file too).
// Slots: addresses are sorted; the i-th gets dockSlot i+1. cosmos buildWorld lays docks with a numeric dockSlot out LAST into the largest free gaps,
// so no baseline dock moves when temp docks come and go. An address already on the map with another type keeps its node (dockFrom = old type).
export const TEMP_DOCK_NODE = Object.freeze({ type: 'raven', size: 2, status: 4, classLabel: 'odin-licence', guard: 'v5', odinNft: true });
export const tempDockList = docks => Array.isArray(docks) ? [...new Set(docks.filter(a => typeof a === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a)))].sort() : [];
export function applyTempDocks(starmap, docks) {
  const sm = structuredClone(starmap), list = tempDockList(docks);
  if (!list.length) return sm;
  sm.nodes = Array.isArray(sm.nodes) ? sm.nodes : [];
  const have = new Map(sm.nodes.filter(Boolean).map(n => [n.address, n]));
  list.forEach((a, i) => { const n = have.get(a);
    if (!n) sm.nodes.push({ address: a, ...TEMP_DOCK_NODE, dockSlot: i + 1, tempDock: true });
    else if (n.type !== 'raven') { n.dockFrom = n.type; n.type = 'raven'; n.dockSlot = i + 1; n.tempDock = true; } });
  return sm;
}
