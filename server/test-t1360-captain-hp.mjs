// node test-t1360-captain-hp.mjs — t1360u: капитан убрал надбавку HP био-корабля.
// Био/база капитана (nftShip=0) имеет то же max HP, что любой другой игрок на том же корпусе.
// t1361u: CAPTAIN_SIZE теперь 1 (размер как у всех); HP NFT-корпусов не меняется.
import { createRequire } from 'node:module';
import { hullMaxFor, nftShipHp, baseShipHp } from './hunt-room.mjs';
const require = createRequire(import.meta.url);
const C = require('./3d/cosmos.js');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails++; };

const cap = C.CAPTAIN_SHIP_ADDR;
const other = 'rOtherPlayer0000000000000000001';

ok(C.CAPTAIN_SIZE === 1, `CAPTAIN_SIZE ${C.CAPTAIN_SIZE} (t1361u: надбавка размера тоже снята)`);
ok(C.CAPTAIN_HP_MULT === 1, `CAPTAIN_HP_MULT ${C.CAPTAIN_HP_MULT} (надбавка снята)`);
ok(C.isCaptainShip(cap) && !C.isCaptainShip(other), 'isCaptainShip по адресу жив');
ok(C.shipMaxHp(C.PLAYER_MAX_HP, cap) === C.shipMaxHp(C.PLAYER_MAX_HP, other)
  && C.shipMaxHp(C.PLAYER_MAX_HP, cap) === C.PLAYER_MAX_HP
  && C.shipMaxHp(200, cap) === 200
  && C.shipMaxHp(260, cap) === 260,
  `shipMaxHp не увеличивает капитана (база ${C.PLAYER_MAX_HP}, корвет 200, фрегат 260)`);

const base = hullMaxFor(cap, 0);
ok(base === hullMaxFor(other, 0) && base === 86 && baseShipHp() === 86,
  `без NFT (nftShip=0): капитан и остальные — Needlefly ${base}`);
ok(nftShipHp(3) === 118 && hullMaxFor(cap, 3) === 118 && hullMaxFor(other, 3) === 118,
  'NFT Scarab #3: HP 118 у капитана и остальных, без надбавки');
ok(nftShipHp(15) === hullMaxFor(cap, 15) && hullMaxFor(cap, 15) === hullMaxFor(other, 15) && nftShipHp(15) > 0,
  `NFT Iron Chrysalis #15: HP ${nftShipHp(15)} одинаков`);

if (fails) { console.error(fails + ' failed'); process.exit(1); }
console.log('t1360 captain HP: all passed');
