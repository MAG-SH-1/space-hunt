// Same math as bank-hook-v075 live_minout / cp_out_micro. Band-free. Read-only.
export const AMM_NS = '6691371A7C9EF8FAEC827FEA73FDA53E5A92DBB7FA42352B470595883D6A8744';
export const VTX_NS = '08B9E8E8760134BA58DC2640CE7128C59C6E91B0A8D65E165A6F9CF2E8FEDE55';
export const POOL_KEY = '0100000000000000000000000000000000000000000000000000000000000000';
export const AMM_FEE_BPS = 100;
export const VTX_FEE_BPS = 300;
export const AMM_DEFAULT = 'rRLPRi86xXjq8QmuvcpUfN6dg3etmCNHT';
export const VTX_DEFAULT = 'rVLPNDwoZLFbaQut1Eoo5VcGjG1WDnidG';

export function cpOutMicro(rin, rout, inn, feeBps) {
  rin = BigInt(rin); rout = BigInt(rout); inn = BigInt(inn);
  if (rin <= 0n || rout <= 0n || inn <= 0n || feeBps >= 10000) return 0n;
  const ineff = inn * (10000n - BigInt(feeBps)) / 10000n;
  if (ineff <= 0n) return 0n;
  return rout * ineff / (rin + ineff);
}
export function minoutMicro(rin, rout, inn, feeBps, slip) {
  const q = cpOutMicro(rin, rout, inn, feeBps);
  if (!q) return 0n;
  const s = BigInt(slip > 5000 ? 5000 : slip);
  return q * (10000n - s) / 10000n;
}
export function u64sFromHookState(hex) {
  const raw = Buffer.from(hex || '', 'hex');
  const out = [];
  for (let i = 0; i + 8 <= raw.length; i += 8) out.push(raw.readBigUInt64BE(i));
  return out;
}
export function parsePoolState(entries, wantLen) {
  const e = (entries || []).find(x => (x.HookStateKey || '').toUpperCase() === POOL_KEY);
  if (!e) return null;
  const u = u64sFromHookState(e.HookStateData);
  if (u64sFromHookState(e.HookStateData).length * 8 < wantLen && Buffer.from(e.HookStateData, 'hex').length < wantLen) return null;
  return u;
}
/** Quote both legs for a RVN balance. Returns null if either pool is unreadable or a reserve is 0. */
export function quoteLegs({ amm, vtx, rvn, slip = 300 }) {
  const bal = BigInt(Math.floor(Number(rvn) * 1e6 + 1e-6));
  if (bal < 2_000_000n) return { ok: false, why: 'below floor', bal };
  const leg = bal / 2n;
  if (!amm || !vtx || amm.length < 2 || vtx.length < 4) return { ok: false, why: 'missing state', bal, leg };
  const minx = minoutMicro(amm[1], amm[0], leg, AMM_FEE_BPS, slip);
  const mine = minoutMicro(vtx[2], vtx[3], leg, VTX_FEE_BPS, slip);
  if (!minx || !mine) return { ok: false, why: 'zero or unquotable reserve', bal, leg, minx, mine };
  return { ok: true, bal, leg, minx, mine, slip };
}
