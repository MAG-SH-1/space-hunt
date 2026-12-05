// t2560 bug3: early leaver (dock exit, paid from room.owed) must get a row in /api/raven-sessions
const src = process.argv[2] || '../full';
const { recordFromHunt, createSessionMaps, stampTimes } = await import(src + '/src/session-maps.mjs');
const A = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', B = 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto';
const nodes = [{ address: A, type: 'raven', x: 1, y: 2, z: 3 }, { address: B, type: 'raven', x: 4, y: 5, z: 6 }, { address: 'rszqYGL3xxxxxxxxxxxxxxxxxxxxxxxxx', type: 'protocol', x: 0, y: 0, z: 0 }];
const byAddr = Object.fromEntries(nodes.map(n => [n.address, n]));
const mk = (peers, parked, owed, payouts) => ({ startTick: 0, result: { payouts }, room: { world: { nodes, byAddr, L: 48000 }, seed: 'rnd:x', tick: 100, result: { endTick: 100, reason: 'empty' },
  treasures: new Map([['t1', { address: A, coins: 0, coins0: 10, guards0: 1, by: A }]]), peers: new Map(peers.map(p => [p.address, p])), parked: new Map(parked), owed: new Map(owed), seats: new Set([A, B]) } });
let ok = true; const t = (n, c) => { ok &&= !!c; console.log(c ? 'ok  ' : 'FAIL', n); };
// hunt #108: MAG collected 10, unloaded, exited at the dock -> not in peers, owed 10; hunt ended 'empty'
const rec = recordFromHunt(108, mk([], [[A, { looted: 10, cargoBanked: 0 }]], [[A, 10]], [{ address: A, balance: 10 }]), { tickMs: 50 });
t('record built', !!rec);
const pl = rec && rec.players.find(p => p.a === A); t('leaver row present', !!pl); t('unloaded 10', pl && pl.unloaded === 10); t('collected 10', pl && pl.collected === 10);
const m = createSessionMaps(); t('saved', m.record(stampTimes(rec, 1764891691000, Date.now())));
const rows = m.listFor(A); t('listed for player', rows.length === 1 && rows[0].session === 'S108' && rows[0].unloaded === 10);
// still-present hunter unchanged
const rec2 = recordFromHunt(109, mk([{ address: B, looted: 7 }], [], [], [{ address: B, balance: 5 }]), { tickMs: 50 });
const p2 = rec2.players.find(p => p.a === B); t('present hunter unchanged', p2 && p2.collected === 7 && p2.unloaded === 5 && p2.lost === 2 && rec2.players.length === 1);
console.log(ok ? 'SESSMAP-LEAVER PASS' : 'SESSMAP-LEAVER FAIL'); process.exit(ok ? 0 : 1);
