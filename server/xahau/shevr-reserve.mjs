// SH+Evr t1755: technical fee reserve on the bank (default 1000 XAH). The reserve is never counted into session banks, payouts,
// refunds or the house bonus, so the lease hook (EVR extends + alerts) and the raven hook (RSEEN reports) always have fee money.
// Session banks / payouts / refunds already come only from locked ticket money (hook state G..B); the only spend from the bank's
// own XAH is the house bonus (op B), so that is what this caps. The bank hook enforces the same floor on-chain with FLT (= reserve).
export const DEFAULT_FEE_RESERVE_DROPS = 1_000_000_000n;   // 1000 XAH
export const feeReserveDrops = (env = process.env) => {
  const v = env.SHEVR_FEE_RESERVE_DROPS;
  return v != null && v !== '' && /^\d+$/.test(String(v)) ? BigInt(v) : DEFAULT_FEE_RESERVE_DROPS;
};
const big = v => (typeof v === 'bigint' ? v : BigInt(v || 0));
// XAH the house may still spend on a bonus: balance - locked ticket money - fee reserve (never negative).
export const freeAboveReserve = ({ balanceDrops, lockedDrops, reserveDrops }) => {
  const f = big(balanceDrops) - big(lockedDrops) - big(reserveDrops);
  return f > 0n ? f : 0n;
};
// Bonus actually requested: min(want, room left under BMX, free above reserve).
export const bonusAllowance = ({ want, room, balanceDrops, lockedDrops, reserveDrops }) => {
  let a = big(want); const r = big(room), f = freeAboveReserve({ balanceDrops, lockedDrops, reserveDrops });
  if (r < a) a = r; if (f < a) a = f;
  return a > 0n ? a : 0n;
};
export const reserveStatus = ({ balanceDrops, lockedDrops, reserveDrops }) => {
  const b = big(balanceDrops), l = big(lockedDrops), r = big(reserveDrops);
  return { feeReserveDrops: r.toString(), freeAboveReserveDrops: freeAboveReserve({ balanceDrops: b, lockedDrops: l, reserveDrops: r }).toString(),
    belowReserve: b - l < r, shortfallDrops: (b - l < r ? r - (b - l) : 0n).toString() };
};

// Account reserve on the bank (Xahau base reserve). Existing env POOL_RESERVE_XAH, default 10 XAH.
// This is separate from the 1000 XAH technical fee reserve (SHEVR_FEE_RESERVE_DROPS) above.
export const DEFAULT_ACCOUNT_RESERVE_XAH = 10;
export const accountReserveXah = (env = process.env) => {
  const n = Number(env.POOL_RESERVE_XAH);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_ACCOUNT_RESERVE_XAH;
};
export const feeReserveXah = (env = process.env) => Number(feeReserveDrops(env)) / 1e6;
// Spendable bank XAH for session treasures, the pool badge and payouts:
// ledger balance − technical fee reserve − account reserve − owed payouts − hook-locked XAH of unsettled sessions (never below 0).
export const spendableBankXah = ({ ledgerXah, owed = 0, lockedXah = 0, env = process.env } = {}) => {
  const v = Math.floor(Number(ledgerXah || 0) - feeReserveXah(env) - accountReserveXah(env) - Number(owed || 0) - Number(lockedXah || 0));
  return v > 0 ? v : 0;
};

// t1813 / hook v0.5: spendable treasure is G from hook state, not the old 1000+10 reserve math.
// The 1000/10 helpers above stay only for a v0.4 hook (slot-2 hash is not v0.5).
export const TECH_BUDGET_START_DROPS = 1_000_000_000n;   // TIN: T starts at exactly 1000 XAH
export const T_LOW_DROPS = 300_000_000n;                 // TLO: flag and alert when T < 300 XAH
export function deriveBuckets({ balanceDrops, lockedDrops, gDrops } = {}) {
  const b = big(balanceDrops), l = big(lockedDrops);
  let migrated = !(gDrops == null || gDrops === '');
  let g;
  if (migrated) g = big(gDrops);
  else {
    const est = b - l - TECH_BUDGET_START_DROPS;
    g = est > 0n ? est : 0n;
  }
  const t = b - l - g;
  return { gDrops: g, tDrops: t, migrated, tLow: t < T_LOW_DROPS };
}
export const dropsToXah = d => {
  if (d == null || d === '') return null;
  const n = Number(typeof d === 'bigint' ? d : BigInt(d)) / 1e6;
  return Number.isFinite(n) ? n : null;
};
// Treasure the next hunt may take: G in XAH (never below 0). null if G is unknown.
export const gamePoolXah = ({ gDrops } = {}) => {
  const n = dropsToXah(gDrops);
  if (n == null) return null;
  return n > 0 ? n : 0;
};
