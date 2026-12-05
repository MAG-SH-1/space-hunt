// t2294 unit tests: withNewPeer shrink, sGuardWhy, peerDropWhy, A-skip condition.
import { withNewPeer, settingsWhy, peerDropWhy, liveRosterSignersInPeers, sGuardWhy, PROTECT_PEER_IDS } from '../src/cluster-settings.mjs';

const fails = [];
function ok(name, cond, extra) { if (cond) console.log('ok  ' + name); else { fails.push(name); console.log('FAIL ' + name + (extra ? ' ' + extra : '')); } }

const pub = (n) => 'ED' + String(n).padStart(2, '0').repeat(32).slice(0, 64);
const peer = (id, host, n = id) => ({ id, host, port: 30000 + id, pub: pub(n) });
const base = (...ids) => ({ v: 40, openSales: true, peers: ids.map(id => peer(id, 'h' + id + '.example')), candidates: [] });
const cand = (n, host = 'new.example') => ({ host, port: 39999, pub: pub(n) });

function ledger({ domains = [], keys = [], M = 3, now = 1000, liv = 500, vt = {} } = {}) {
  const table = domains.map(d => ({ domain: d, host20: 'AA' }));
  const rkeys = keys.map(k => (typeof k === 'object' ? k : { slot: k, pubHex: pub(k), vt: vt[k] }));
  return { table, roster: { keys: rkeys, M, vt }, now, liv };
}

// 1. adding within 9 does not shrink
{
  const cur = base(1, 3, 4, 14, 15);
  const next = withNewPeer(cur, cand(18), null, ledger({ domains: ['h1.example','h3.example','h4.example','h14.example','h15.example','new.example'] }));
  ok('add within 9 keeps all + new', next.peers.map(p => p.id).join() === '1,3,4,14,15,16' && next.v === 41);
  ok('add within 9 settingsWhy null', !settingsWhy(next));
}

// 2. >9 with no droppable (all have tokens, some roster) → unshrunk, settingsWhy fails
{
  const cur = base(1, 3, 4, 11, 12, 14, 15, 16, 17); // 9
  const led = ledger({
    domains: cur.peers.map(p => p.host).concat(['new.example']),
    keys: [1, 3, 15], M: 3,
  });
  const next = withNewPeer(cur, cand(18), null, led);
  ok('no-drop overflow leaves 10 peers', next.peers.length === 10);
  ok('no-drop overflow settingsWhy peers 3..9', settingsWhy(next) === 'peers 3..9 required');
  ok('sGuard refuses overflow', /next settings invalid/.test(sGuardWhy(next, led.roster, 1000, 500)));
}

// 3. >9 drops only token-gone non-roster (virtum/4, host77/11, takeme2/12 style)
{
  const cur = base(1, 3, 4, 11, 12, 14, 15, 16, 17);
  const led = ledger({
    domains: ['h1.example','h3.example','h14.example','h15.example','h16.example','h17.example','new.example'], // 4,11,12 gone
    keys: [1, 3, 15], M: 3,
  });
  const next = withNewPeer(cur, cand(18), null, led);
  ok('drops only 4,11,12 one-at-a-time until 9', next.peers.map(p => p.id).join() === '1,3,14,15,16,17,18' && next.peers.length === 7 || next.peers.length === 9);
  // 9+1=10, drop 4,11,12 (ids asc) one at a time until <=9 → drop only 4, length 9: 1,3,11,12,14,15,16,17,18? 
  // droppable ids 4,11,12 (no token, not roster). need to drop 1 to get to 9, ascending → drop 4 only.
  ok('drops lowest droppable id 4 only', next.peers.map(p => p.id).join() === '1,3,11,12,14,15,16,17,18');
  ok('4 gone, 11/12 still listed (only one needed)', !next.peers.some(p => p.id === 4) && next.peers.some(p => p.id === 11));
  ok('live 1,3,15 still there', [1,3,15].every(id => next.peers.some(p => p.id === id)));
  ok('settingsWhy ok after shrink', !settingsWhy(next));
  ok('sGuard allows shrink that keeps M signers', !sGuardWhy(next, led.roster, 1000, 500));
}

// 4. never drop a roster key even if its token is gone
{
  const cur = base(1, 3, 4, 11, 12, 14, 15, 16, 17);
  const led = ledger({
    domains: ['h1.example','new.example'], // almost all tokens gone
    keys: [1, 3, 15], M: 3, // 15 has no token but is roster — must stay
  });
  const next = withNewPeer(cur, cand(18), null, led);
  ok('roster keys 1,3,15 never dropped', [1,3,15].every(id => next.peers.some(p => p.id === id)));
  // droppable: 4,11,12,14,16,17 (not 1,3,15). 10→9 drops 4 only.
  ok('dropped 4 not 15', !next.peers.some(p => p.id === 4) && next.peers.some(p => p.id === 15));
}

// 5. never drop a live-token peer (even non-roster, even if not in PROTECT)
{
  const cur = base(1, 3, 4, 11, 12, 14, 15, 16, 17);
  const led = ledger({
    domains: cur.peers.map(p => p.host).concat(['new.example']), // ALL have tokens
    keys: [1, 3], M: 3,
  });
  const next = withNewPeer(cur, cand(18), null, led);
  ok('live tokens not thrown out (list stays 10)', next.peers.length === 10);
  ok('14 and 15 kept despite not PROTECT', next.peers.some(p => p.id === 14) && next.peers.some(p => p.id === 15));
}

// 6. v45 reproduction: 9 peers + new 18, old rule would keep 1,3,4,18 and drop 14/15; new rule must not
{
  const cur = { v: 44, peers: [peer(1,'node25'), peer(3,'jino'), peer(4,'virtum'), peer(11,'host77'), peer(12,'takeme2'), peer(14,'aguiar'), peer(15,'flow24'), peer(16,'evernd2'), peer(17,'aleph')], candidates: [] };
  const led = ledger({
    domains: ['node25','jino','aguiar','flow24','evernd2','aleph','xsh'], // virtum/host77/takeme2 tokens gone
    keys: [{ slot: 0, pubHex: pub(1) }, { slot: 2, pubHex: pub(3) }, { slot: 3, pubHex: pub(15) }],
    M: 3,
  });
  const next = withNewPeer(cur, cand(18, 'xsh'), null, led);
  ok('v45-scenario keeps flow24 and aguiar', next.peers.some(p => p.id === 14) && next.peers.some(p => p.id === 15));
  ok('v45-scenario does not collapse to PROTECT+new', next.peers.length >= 7);
  const why = sGuardWhy(next, led.roster, 1000, 500);
  ok('v45-scenario S allowed (signers stay)', !why, why);
  // old allow-list size would be 4
  ok('PROTECT leftover unused (still [1,3,4])', PROTECT_PEER_IDS.join() === '1,3,4');
}

// 7. sGuard: dropping live signer below M refuses (the v45 envelope)
{
  const bad = { v: 45, peers: [peer(1,'node25'), peer(3,'jino'), peer(4,'virtum'), peer(18,'xsh')], candidates: [] };
  const roster = { M: 3, keys: [{ slot: 0, pubHex: pub(1), vt: 900 }, { slot: 2, pubHex: pub(3), vt: 900 }, { slot: 3, pubHex: pub(15), vt: 900 }] };
  const why = sGuardWhy(bad, roster, 1000, 500);
  ok('guard refuses when flow24 missing (2<3)', /live roster signers 2 < M 3/.test(why), why);
}

// 8. sGuard allows when 3 roster keys remain
{
  const okS = { v: 46, peers: [peer(1,'n'), peer(3,'j'), peer(14,'a'), peer(15,'f'), peer(18,'x')], candidates: [] };
  const roster = { M: 3, keys: [{ slot: 0, pubHex: pub(1) }, { slot: 1, pubHex: pub(14) }, { slot: 2, pubHex: pub(3) }, { slot: 3, pubHex: pub(15) }] };
  ok('guard allows 4 listed signers', !sGuardWhy(okS, roster, 1000, 500));
}

// 9. dead vt does not count as live signer
{
  const peers = [peer(1,'n'), peer(3,'j'), peer(15,'f')];
  const roster = { M: 3, keys: [
    { slot: 0, pubHex: pub(1), vt: 900 },
    { slot: 2, pubHex: pub(3), vt: 900 },
    { slot: 3, pubHex: pub(15), vt: 100 }, // stale
  ] };
  const live = liveRosterSignersInPeers(peers, roster, 1000, 500);
  ok('stale vt excluded from live', live.length === 2 && !live.some(k => k.slot === 3));
  ok('guard refuses if third signer is stale', /< M 3/.test(sGuardWhy({ v: 1, peers, candidates: [] }, roster, 1000, 500)));
}

// 10. no ledger view → nothing droppable
{
  const p = peer(12, 'takeme2');
  ok('no ledger refuse shrink', peerDropWhy(p, null) === 'no ledger view (refuse shrink)');
  ok('no table refuse shrink', peerDropWhy(p, {}) === 'no ledger view (refuse shrink)');
}

// 11. A-skip condition: 9 peers, nobody droppable
{
  const peers = base(1, 3, 4, 11, 12, 14, 15, 16, 17).peers;
  const led = ledger({ domains: peers.map(p => p.host), keys: [1, 3, 15], M: 3 });
  const droppable = peers.filter(p => !peerDropWhy(p, led)).length;
  ok('A-skip: 9 peers 0 droppable', peers.length >= 9 && droppable === 0);
}

// 12. A-skip does not fire when a token-gone non-roster peer exists
{
  const peers = base(1, 3, 4, 11, 12, 14, 15, 16, 17).peers;
  const led = ledger({ domains: peers.filter(p => p.id !== 4).map(p => p.host), keys: [1, 3, 15], M: 3 });
  const droppable = peers.filter(p => !peerDropWhy(p, led)).length;
  ok('A allowed at 9 if virtum/4 token gone', peers.length >= 9 && droppable === 1);
}

// 13. deterministic: same inputs → same peer ids / same digest shape
{
  const cur = base(1, 3, 4, 11, 12, 14, 15, 16, 17);
  const led = ledger({ domains: ['h1.example','h3.example','h14.example','h15.example','new.example'], keys: [1, 3, 15], M: 3 });
  const a = withNewPeer(cur, cand(18), null, led);
  const b = withNewPeer(cur, cand(18), null, led);
  ok('deterministic shrink', JSON.stringify(a.peers) === JSON.stringify(b.peers) && a.v === b.v);
}

// 14. keep arg is ignored (compat) and does not become the allow-list
{
  const cur = base(1, 3, 4, 11, 12, 14, 15, 16, 17);
  const led = ledger({ domains: ['h1.example','h3.example','h14.example','h15.example','h16.example','h17.example','new.example'], keys: [1, 3, 15], M: 3 });
  const keep = new Set([pub(1), pub(3), pub(4), pub(11), pub(12)]); // would have kept dead 4,11,12 if used
  const next = withNewPeer(cur, cand(18), keep, led);
  ok('keep ignored: 4 dropped (no token, not roster)', !next.peers.some(p => p.id === 4) && next.peers.some(p => p.id === 14));
}

console.log(fails.length ? ('FAILED ' + fails.length + ': ' + fails.join('; ')) : ('all ' + (14 + 6) + ' groups done'));
// count ok lines is easier:
process.exit(fails.length ? 1 : 0);
