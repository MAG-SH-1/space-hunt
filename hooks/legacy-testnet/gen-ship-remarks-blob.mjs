// Генерирует hooks/ship-remarks-blob.h — готовые Remarks (xahau-nft-remark/v1, IPFS-мета) для 20 обликов, которые хук
// ship-mint-hook.c сам вешает SetRemarks'ом (v3). В блобе меняются только 4 места (serial): имя «#SSSS», onchain.uri «:SSSS»,
// attributes Serial и onchain.serial (число + пробелы до 5 символов — валидный JSON, длина фиксирована → границы частей тоже).
// Источник = nft-ships/ipfs-cards-manifest.json (как ship-ipfs-meta.mjs). После смены карточек/CID:
//   node hooks/gen-ship-remarks-blob.mjs && hooks/build-ship-mint.sh && переустановить хук.
import { writeFileSync } from 'node:fs';
import { loadManifest, loadXls35Manifest, ipfsUriOf, shipMeta } from './ship-ipfs-meta.mjs';
const man = loadManifest();
const ships = [...man.ships].sort((a, b) => a.look - b.look);
ships.forEach((s, i) => { if (s.look !== i + 1) throw new Error('looks must be 1..L'); });
const W = 4, PART = 249;
const pad = (n, w) => String(n).padStart(w, '0');
// v3 (2026-10-31): URI = ipfs://<meta_dir_cid>/LLLL.json#SSSS (nft-ships/xls35-manifest.json). Serial — последние W символов URI.
const X = loadXls35Manifest();
if (!X || !X.meta_dir_cid) throw new Error('nft-ships/xls35-manifest.json: meta_dir_cid missing (node nft-ships/build-xls35-meta.mjs --pin)');
// v5 (2026-10-31): URI снова паспорт spacehunt:ship:v2:LLLL:SSSS (как XahauCards), см. ship-mint-tx.mjs URI_BASE/SEP.
import { URI_BASE, SEP } from './ship-mint-tx.mjs';
export const uriOf = (look, serial) => URI_BASE.startsWith('ipfs://') ? ipfsUriOf(X.meta_dir_cid, look, serial) : URI_BASE + pad(look, W) + SEP + pad(serial, W);
// мета с маркерами вместо serial
function metaTemplate(look) {
  let j = JSON.stringify(shipMeta(uriOf(look, 0), man));
  const rep = (from, to) => { const i = j.indexOf(from); if (i < 0 || j.indexOf(from, i + 1) >= 0) throw new Error('marker ' + from); j = j.replace(from, to); };
  rep(` #${pad(0, W)}","description"`, ` #\x01\x01\x01\x01","description"`);
  rep(`"uri":"${uriOf(look, 0)}"`, `"uri":"${uriOf(look, 0).slice(0, -W)}\x02\x02\x02\x02"`);
  rep(`{"trait_type":"Serial","value":0}`, `{"trait_type":"Serial","value":\x03\x03\x03\x03\x03}`);
  rep(`"serial":0}}`, `"serial":\x04\x04\x04\x04\x04}}`);
  return j;
}
// Части ≤249 Б по границам символов; серия маркеров (\x01..\x04) не рвётся — граница переносится перед её началом.
function split(j) {
  const parts = []; let cur = '';
  const chs = [...j];
  for (let i = 0; i < chs.length; i++) {
    const ch = chs[i];
    if (Buffer.byteLength(cur + ch) > PART) {
      let k = cur.length;   // откат к началу серии маркеров, если граница внутри неё
      if (ch.charCodeAt(0) <= 4) while (k > 0 && cur.charCodeAt(k - 1) === ch.charCodeAt(0)) k--;
      parts.push(cur.slice(0, k)); cur = cur.slice(k);
    }
    cur += ch;
  }
  if (cur) parts.push(cur); return parts;
}
const vl = n => n <= 192 ? [n] : [193 + ((n - 193) >> 8), (n - 193) & 0xff];
const remark = (name, val) => [0xE0, 0x61, 0x22, 0, 0, 0, 1, 0x70, 0x62, ...vl(val.length), ...val, 0x70, 0x63, ...vl(name.length), ...Buffer.from(name), 0xE1];
const blobs = [], marks = [];
for (const s of ships) {
  const parts = split(metaTemplate(s.look));
  const schema = Buffer.from(JSON.stringify({ std: 'xahau-nft-remark/v1', meta: { parts: parts.length } }));
  let b = remark('schema', [...schema]);
  const map = [];   // байт меты → позиция в блобе
  parts.forEach((p, i) => {
    const pb = [...Buffer.from(p, 'utf8')], hdr = 9 + vl(pb.length).length;
    for (let k = 0; k < pb.length; k++) map.push(b.length + hdr + k);
    b = b.concat(remark('meta.' + i, pb));
  });
  const mb = [...Buffer.from(parts.join(''), 'utf8')];
  const pos = k => mb.flatMap((x, i) => x === k ? [map[i]] : []);
  const m = [1, 2, 3, 4].map(k => { const p = pos(k); const n = k <= 2 ? W : 5; if (p.length !== n || p[n - 1] - p[0] !== n - 1) throw new Error(`look ${s.look} marker ${k} split/absent: ${p}`); return p[0]; });
  // контроль: маркеры не могли попасть в байты длины/флагов (они ≠ 1..4 — проверено выше уникальностью позиций)
  blobs.push(b); marks.push(m);
}
// JS-эталон патча (тот же алгоритм, что в C): serial → блоб
export function patchBlob(look, serial) {
  const b = blobs[look - 1].slice(), [p1, p2, p3, p4] = marks[look - 1], d = pad(serial, W), n = String(serial).padEnd(5, ' ');
  for (let i = 0; i < W; i++) { b[p1 + i] = d.charCodeAt(i); b[p2 + i] = d.charCodeAt(i); }
  for (let i = 0; i < 5; i++) { b[p3 + i] = n.charCodeAt(i); b[p4 + i] = n.charCodeAt(i); }
  return b;
}
// самопроверка: JSON.parse(склейка частей) ≡ shipMeta(uri) для всех обликов и пачки serial
function decode(b) { const out = []; let i = 0; while (i < b.length) { i += 9; let n = b[i++]; if (n > 192) n = 193 + ((n - 193) << 8) + b[i++]; const v = b.slice(i, i + n); i += n + 2; const nl = b[i++]; const name = Buffer.from(b.slice(i, i + nl)).toString(); i += nl + 1; out.push([name, Buffer.from(v).toString('utf8')]); } return out; }
let checked = 0, maxLen = 0;
for (const s of ships) for (const serial of [1, 7, 10, 99, 100, 123, 499, 500, 9999]) {
  const rs = decode(patchBlob(s.look, serial));
  const meta = JSON.parse(rs.filter(([n]) => n.startsWith('meta.')).map(([, v]) => v).join(''));
  const want = shipMeta(uriOf(s.look, serial), man);
  if (JSON.stringify(meta) !== JSON.stringify(want)) throw new Error(`mismatch look ${s.look} serial ${serial}`);
  if (JSON.parse(rs[0][1]).meta.parts !== rs.length - 1) throw new Error('parts');
  checked++;
}
maxLen = Math.max(...blobs.map(b => b.length));
// Полный SetRemarks-tx на облик (хук эмитит прямо отсюда, без циклов копирования): заголовок как XahauCards mint.c
// TT 94 | Flags tfFullyCanonicalSig | Seq 0 | FLS | LLS | ObjectID | Fee | SigningPubKey пусто | Account | EmitDetails(116) | Remarks[
const HDR = [0x12, 0x00, 0x5E, 0x22, 0x80, 0, 0, 0, 0x24, 0, 0, 0, 0, 0x20, 0x1A, 0, 0, 0, 0, 0x20, 0x1B, 0, 0, 0, 0,
  0x5E, ...Array(32).fill(0), 0x68, 0x40, 0, 0, 0, 0, 0, 0, 0, 0x73, 0x21, ...Array(33).fill(0), 0x81, 0x14, ...Array(20).fill(0),
  ...Array(116).fill(0), 0xF0, 0x61];
if (HDR.length !== 242) throw new Error('hdr ' + HDR.length);
const txs = blobs.map(b => [...HDR, ...b, 0xF1]);
const total = txs.reduce((a, b) => a + b.length, 0);
const off = [0]; txs.forEach(b => off.push(off[off.length - 1] + b.length));
let h = `// AUTO-GENERATED by hooks/gen-ship-remarks-blob.mjs from nft-ships/ipfs-cards-manifest.json — не править руками.\n`;
h += `// Готовые SetRemarks-tx по обликам (заголовок ${HDR.length} Б + Remarks F0 61 … F1). SRT_P[look][0..3] = позиции serial от начала tx:\n`;
h += `// имя «#SSSS»(${W}), onchain.uri «:SSSS»(${W}), Serial(5, число+пробелы), onchain.serial(5). Хук патчит serial/шапку на месте и эмитит.\n`;
h += `#define SRT_LOOKS ${ships.length}\n#define SRT_W ${W}\n#define SRT_URI_LEN ${uriOf(1, 0).length}\n#define SRT_HDR ${HDR.length}\n`;
h += `#define SRT_FLS 15\n#define SRT_LLS 21\n#define SRT_OBJ 26\n#define SRT_FEE 59\n#define SRT_ACC 104\n#define SRT_EMIT 124\n`;
h += `static uint8_t SRT[${total}] = {\n` + txs.flat().join(',').replace(/(([^,]*,){40})/g, '$1\n') + '\n};\n';
h += `static const uint16_t SRT_OFF[${off.length}] = {${off.join(',')}};\n`;
h += `static const uint16_t SRT_P[${ships.length}][4] = {\n` + marks.map(m => '  {' + m.map(x => x + HDR.length).join(',') + '}').join(',\n') + '\n};\n';
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  writeFileSync(new URL('./ship-remarks-blob.h', import.meta.url), h);
  console.log('ship-remarks-blob.h:', ships.length, 'looks,', total, 'bytes, self-check', checked, 'ok');
}
