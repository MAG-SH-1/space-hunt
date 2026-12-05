// Общие константы и сборка SetHook для хука минта кораблей (ship-mint-hook.c). Только Xahau testnet.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { hex } from '../xahau/hook-tx.mjs';
import { loadXls35Manifest, parseShipUri as parseAnyShipUri } from './ship-ipfs-meta.mjs';

export const SHIP_NAMESPACE_SEED = 'space-hunt-ship-mint';
export const shipNamespace = () => createHash('sha256').update(SHIP_NAMESPACE_SEED).digest('hex').toUpperCase();
export const TT = { Payment: 0, SetHook: 22, SetRemarks: 94, Remit: 95 };
// HookOn/HookCanEmit: active-low, бит 22 (SetHook) active-high. Разрешаем ровно один тип tt.
export const onlyType = tt => {
  const all = (1n << 256n) - 1n;
  return (all & ~(1n << BigInt(tt)) & ~(1n << 22n)).toString(16).toUpperCase().padStart(64, '0');
};
export const types = (...tts) => {   // несколько tt (active-low), бит 22 (SetHook) active-high
  let v = ((1n << 256n) - 1n) & ~(1n << 22n);
  for (const tt of tts) v &= ~(1n << BigInt(tt));
  return v.toString(16).toUpperCase().padStart(64, '0');
};
export const HOOK_ON_PAYMENT = onlyType(TT.Payment);   // ...FFBFFFFE (v2)
export const HOOK_CAN_EMIT_REMIT = onlyType(TT.Remit); // (v2)
// v3 (2026-10-30, капитан «хук сам вешал»): на Payment хук эмитит SetRemarks (мета+картинка) и Remit (минт).
// (Хук НЕ срабатывает на свой эмитнутый Remit — проверено на testnet, поэтому цепочка Remit→SetRemarks невозможна.)
export const HOOK_ON_V3 = types(TT.Payment);
export const HOOK_CAN_EMIT_V3 = types(TT.Remit, TT.SetRemarks);
export const URI_BASE_V1 = 'spacehunt:ship:v1:';   // legacy: последовательные 0001..0004 (без случайности)
export const URI_BASE_V2 = 'spacehunt:ship:v2:';   // legacy v2: spacehunt:ship:v2:LLLL:SSSS (облик : серийный №), минты #5…#13
// v3 (2026-10-31, капитан t679u/t680u): URI = ipfs://<meta_dir_cid>/LLLL.json#SSSS → XLS-35 JSON (EN) с картинкой для Xaman.
export const SEP_V3 = '.json#';
// v5 (2026-10-31, капитан t681u/t682u): назад к паспорту как у XahauCards (xahaucards://…): URI = spacehunt:ship:v2:LLLL:SSSS,
// картинка — https в Remarks meta.image. ipfs-URI v3 (#16–#17) только читаем. Вернуть v3: SHIP_URI_MODE=ipfs.
export const URI_BASE = process.env.SHIP_URI_MODE === 'ipfs' ? ((loadXls35Manifest() || {}).uri_base || URI_BASE_V2) : URI_BASE_V2;
export const SEP = URI_BASE.startsWith('ipfs://') ? SEP_V3 : ':';
// RAR/WGT из nft-ships/catalog.json: редкость облика i+1 (0..4) и веса редкостей
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export function rarityParams(catalogPath = new URL('../nft-ships/catalog.json', import.meta.url)) {
  const c = JSON.parse(readFileSync(catalogPath, 'utf8'));
  const ships = [...c.ships].sort((a, b) => a.id - b.id);
  ships.forEach((x, i) => { if (x.id !== i + 1) throw new Error('catalog ids must be 1..L'); });
  const rar = ships.map(x => RARITY_ORDER.indexOf(x.rarity));
  if (rar.some(r => r < 0)) throw new Error('unknown rarity');
  const wgt = RARITY_ORDER.map(k => c.rarity[k].weight);
  return { rar, wgt, RAR: Buffer.from(rar).toString('hex').toUpperCase(), WGT: Buffer.from(wgt).toString('hex').toUpperCase() };
}
export const parseShipUri = uri => { const u = parseAnyShipUri(uri); return u ? { v: u.v, look: u.look, serial: u.serial } : null; };
// URI, который сминтит хук: base + LLLL + SEP + SSSS (v3: ipfs://…/0017.json#0014; legacy: spacehunt:ship:v2:0017:0014)
export const shipUriV2 = (look, serial, num = 20, base = URI_BASE, sep = SEP) => base + String(look).padStart(4, '0') + sep + String(serial).padStart(Math.max(String(num).length, 4), '0');
export const u64be = n => BigInt(n).toString(16).toUpperCase().padStart(16, '0');
export const u32be = n => Number(n).toString(16).toUpperCase().padStart(8, '0');
export const shipUri = (n, num = 20, ext = '') => URI_BASE_V1 + String(n).padStart(Math.max(String(num).length, 4), '0') + ext;

const P = (k, v) => ({ HookParameter: { HookParameterName: hex(k), HookParameterValue: v } });
export function shipMintParams({ amountDrops, num = 20, uri = URI_BASE, ext = '', sep = SEP }) {
  const { RAR, WGT } = rarityParams();
  const ps = [P('AMOUNT', u64be(amountDrops)), P('URI', hex(uri)), P('NUM', u32be(num)), P('RAR', RAR), P('WGT', WGT)];
  if (sep && sep !== ':') ps.push(P('SEP', hex(sep)));   // SEP опционален: нет → ':' (legacy-паспорт)
  if (ext) ps.push(P('EXT', hex(ext)));   // EXT опционален — для паспортов кораблей не нужен
  return ps;
}
export function shipSetHookTx({ account, networkId, wasm, amountDrops, num = 20, uri = URI_BASE, ext = '', sep = SEP }) {
  return {
    TransactionType: 'SetHook', Account: account, NetworkID: networkId,
    Hooks: [{ Hook: {
      CreateCode: Buffer.from(wasm).toString('hex').toUpperCase(),
      HookOn: HOOK_ON_V3, HookCanEmit: HOOK_CAN_EMIT_V3,
      HookNamespace: shipNamespace(), HookApiVersion: 0, Flags: 1,
      HookParameters: shipMintParams({ amountDrops, num, uri, ext, sep }),
    } }],
  };
}
// URIToken'ы аккаунта (account_objects type uri_token) → [{ id, uri, issuer }]
export async function uriTokens(rpc, account) {
  const r = await (await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method: 'account_objects', params: [{ account, type: 'uri_token', ledger_index: 'validated' }] }) })).json();
  return ((r.result && r.result.account_objects) || []).map(o => ({ id: o.index, uri: Buffer.from(o.URI || '', 'hex').toString('utf8'), issuer: o.Issuer, owner: o.Owner }));
}
export async function hookCounter(rpc, account) {
  const r = await (await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method: 'account_namespace', params: [{ account, namespace_id: shipNamespace(), ledger_index: 'validated' }] }) })).json();
  const e = ((r.result && r.result.namespace_entries) || []).find(x => x.HookStateKey && x.HookStateKey.toUpperCase().endsWith(hex('CNT')));
  return e ? parseInt(e.HookStateData, 16) : 0;
}
// Хэши эмитнутых tx из meta платежа
export async function emittedFrom(rpc, txid) {
  const r = await (await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method: 'tx', params: [{ transaction: txid }] }) })).json();
  const m = (r.result && r.result.meta) || {};
  const ex = (m.HookExecutions || []).map(h => h.HookExecution).map(h => ({ result: h.HookResult, returnCode: h.HookReturnCode, msg: Buffer.from(h.HookReturnString || '', 'hex').toString('utf8'), emits: h.HookEmitCount }));
  const em = (m.HookEmissions || []).map(h => h.HookEmission && h.HookEmission.EmittedTxnID);
  return { executions: ex, emitted: em };
}
