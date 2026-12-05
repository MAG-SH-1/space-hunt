/**
 * SH+Evr bank hook (Xahau) — v0.7.5 (live-price, 2026-12-02): NOT INSTALLED until captain «да».
 * Same namespace sha256("sh-evr-bank"); no new state keys; no change to tickets, login, G/B/T, roster.
 * do_sweep reads AMM and Vortex hook state via state_foreign (no grant) and sets
 * MINOUT = constant-product quote_with_fee(leg) * (1-SLIP) only. No RATEX/RATEE, no price band.
 * If either leg is unreadable, missing, or has a zero reserve, BOTH legs are skipped, RVN stays,
 * and cursor V is set so GAP blocks a retry storm (inbound payments / extra Invokes).
 * Invoke OP 'V' is unchanged (RCLAIM then sweep). New OP 'U' is sweep-only (no RCLAIM) for the
 * node's same-day follow-up/retry. Recommended SLIP against the live quote: 300 (3%).
 * RVP layout v0.7.5: AMM20|VTX20|MIN8|GAP4|SLIP4 (56 bytes). A 72-byte v0.7.4 RVP is accepted
 * and the RATEX/RATEE tail is ignored.
 * Parent: v0.7.4 (t2185, 2026-11-28): pass Invoke OP 'P' (backup CID) to the roster hook, same as N/X.
 * No change to ticket, session, payout, lock, T/G or RVN swap logic. In-place upgrade of v0.7.3 (CF1E7C27…) in rshunt slot 2,
 * same namespace sha256("sh-evr-bank"); every v0.7/v0.6/v0.5 state key, format and parameter is kept.
 * v0.7.2 kept the legal emit window (FLS = ledger_seq()+1, LLS = FLS+4) and successfully claimed 60 RVN, but the 50/50
 * sweep failed: emit_swap called float_sto(..., field_code=0). In HookAPI.cpp field_code 0 is native XAH; with an IOU
 * issuer that returns INVALID_ARGUMENT (-7), so the hook rolled back "SHEVR: AMM emit failed" before emit(). The Vortex
 * leg uses the same helper and also needs HookParameter TOUT=0x03 (EVR). v0.7.3: float_sto uses sfAmount (0x00060001);
 * the Vortex emit adds TOUT=0x03; the emit window is unchanged.
 * v0.7.2 note (kept): v0.7.1 set LLS = FLS+20, which the network rejects (LLS must be <= current ledger + 5).
 * v0.7.1 note (kept for history): RCLAIM and SWAP in v0.7 used FLS = ledger_seq() (the parent ledger) and LLS = FLS+4;
 * the first live RCLAIM was emitted but expired. Correct FLS is ledger_seq()+1; the window cannot legally be wider than 4 ledgers after FLS.
 * v0.7 additions (kept; all v0.6 behaviour is kept):
 *   1. Invoke OP 'V' (no SID, no oracle sigs): emit Eye RCLAIM, then swap ALL RVN on the line 50/50 (AMM XAH + Vortex EVR).
 *      Floor 2 RVN (1 per leg). Slippage via MINOUT from RATEX/RATEE in param RVP (default 2%). GAP (default 100 ledgers)
 *      between sweeps so a node can claim, wait for the Remit, then Invoke 'V' again. First RCLAIM arms the cursor and pays 0.
 *   2. Incoming RVN Payment or Remit also tries a sweep (claimed Remit is often credited after the hook runs — next 'V' catches it).
 *   3. Incoming native XAH from the XAH/RVN AMM pool is credited to T, not G (same as memo "tech" from TA0..TA2).
 *   4. One new install param RVP (16-param limit): AMM20|VTX20|MIN8|GAP4|SLIP4|RATEX8|RATEE8. EYE issuer is existing ODN.
 *      Sweep last-ledger is G..'V' (new, unused in v0.6).
 *   v0.7.5 RVP is AMM20|VTX20|MIN8|GAP4|SLIP4 (56 bytes). RATEX/RATEE are removed; a 72-byte blob is accepted and the tail ignored.
 * v0.6 changes (kept):
 *   1. Signers of session ops come from the NODE ROSTER in hook state (same namespace, written by roster-hook-v1 in slot 3):
 *        'K''k'..i (i = 0..4) -> 33B node pubkey,  'K''M' -> threshold M (1B, roster hook keeps M >= majority of present keys).
 *      While no roster exists ('K''M' absent) the install params OK0..OK4 / OKM are used exactly as in v0.5, so the live server
 *      keeps working unchanged after the upgrade. The signed message format "SHEVR1" is unchanged.
 *   2. Invoke OP 'N' (node rotation), OP 'X' (cold roster overwrite) and OP 'P' (backup CID, v0.7.4) belong to the roster hook: this hook passes them untouched.
 *   3. TKN default is 0 (t1915u rule: tickets of a hunt are that hunt's treasure, R total <= session bank = tickets + bonus).
 *      In-game repair (5 XAH) is deducted from the player's winnings, so it stays in bank - payouts and goes to G = next hunt.
 *   4. cbak ignores emitted 1-drop signal payments of kind 6 (roster signal), like login returns.
 * Everything else is v0.5 (below).
 *
 * v0.5 "buckets" (t1824, 2026-11-20): two XAH buckets in hook state.
 *   G = game pool, STORED in state G..'G'. Changes only by game rules: + XAH top-ups without memo "tech", + tickets and uncollected
 *       treasure at R, + treasure back at C/F; - treasure moved into a session by op B. B has NO cap (BMX/BWD removed), only AMT <= G;
 *       overflow-safe (audit M5) + replay guard (signature binds PRV = bonus so far).
 *   T = tech budget = balance - locked - G, DERIVED. Every cost the game does not cover lands here by construction: fees of emitted
 *       payouts/refunds/claims/login returns, the lease hook's EVR payment fees, SetHook and admin tx fees, multisig admin spends.
 *       A pool-originated (admin) tx whose fee + XAH exceeds T is rejected. Payouts are never blocked by T (an exhausted T just goes
 *       negative by a few drops of fee; the flag stays up). Migration: first run with no G..'G' sets G = balance - locked - TIN.
 *   Tickets (TKN=1): stay locked in their session only as refund cover; R may pay out at most the session's bonus (treasure), so all
 *       tickets + uncollected treasure fall into G at settle and fund the NEXT session. No percentage is taken anywhere.
 *   Incoming XAH: memo "tech" (first Memo, MemoType or MemoData exactly 'tech') from TA0..TA2 -> T; XAH from the AMM pool (RVP) -> T; anything else -> G.
 *   T-low flag G..'Y' = 1 while T < TLO (300 XAH). EVR is not tracked (all EVR on the bank is technical).
 * v0.5-pre (FAB27BB9…, t1814/C1): B overflow fix, PRV replay guard, BMX/BWD caps — superseded by this build.
 * v0.4 (t1738/t1739: keyless login kind 5, login drop returned + permanent player tag, REG/LGD params, licence by LIC|InvoiceID|owner-dir scan). v0.3.2 (t1724: one master-signed exception, asfDisableMaster; v0.3.1 t1716 multisig detection fix). Installed on the SH+Evr pool account.
 * The pool holds NO hot key in production: money leaves the pool only as txs EMITTED by this hook
 * (payouts / refunds) or via a 2-of-3 multisig of cold admin keys. See ../DESIGN.md for the full spec.
 *
 * Install params (SetHook HookParameters):
 *   TKT 8B BE  ticket price, drops (required)
 *   OKM 1B     oracle threshold M (default 1)
 *   OK0..OK4   33B oracle pubkeys (ED-prefixed ed25519 or 02/03 secp256k1); N = number present
 *   MXD 4B BE  max session length in ledgers (default 20000)
 *   RVG 1B     raven gate: 0 = off (testnet), 1 = ticket must carry LIC = URITokenID owned by payer, issued by ODN
 *   ODN 20B    raven licence issuer AccountID (Odin's Eyes registry)
 *   TIN 8B BE  v0.5: tech budget T at migration (first run without G..'G' sets G = balance - locked - TIN), drops (default 1000 XAH)
 *   TLO 8B BE  v0.5: T-low threshold, drops (default 300 XAH)
 *   TA0..TA2   v0.5: 20B AccountIDs allowed to credit T with memo "tech"
 *   TKN 1B     1 = tickets fund only the next session (R total <= session bonus); 0 = tickets are this hunt's treasure (R <= tickets + bonus). v0.6 default 0
 *   (BMX, FLT, BWD, BWL are no longer read.)
 *   REG 1B     v0.4: 1 = a ticket needs a prior login (registered player tag 'P'+acc). Default 0
 *   LGD 8B BE  v0.4: exact login amount in drops (default 1 drop)
 *   LCK 1B     1 = pool-originated non-emitted txs must be multisigned and may not touch locked ticket money
 *              (v0.3.2: sole exception = a master-signed AccountSet whose ONLY effect is SetFlag=4 asfDisableMaster,
 *              because the ledger refuses asfDisableMaster unless the master key itself signs: tecNEED_MASTER_KEY)
 *
 * Ticket:  Payment -> pool, native XAH == TKT, DestinationTag = (1<<29)|SID (kind ticket) [or kind next=2].
 * Login (v0.4): Payment -> pool, native XAH == LGD, DestinationTag = (5<<29)|code (code = site's one-time code, not
 *   checked here). RVG=1: payer must hold a raven licence. First login assigns a permanent player tag:
 *   state 'P'+acc -> tag(4B BE), counter 'G'..'N'. t1739: the hook emits the login amount back to the sender
 *   (same tag; pool pays the emit fee). Return code = player tag.
 * Licence (RVG=1, login and ticket): HookParameter LIC (32B URITokenID) if present, else InvoiceID if present, else a
 *   bounded scan of the payer's owner directory (first 2 pages = 64 objects) for a URIToken issued by ODN.
 * Invoke (Destination = pool, any sender; authority = oracle signatures), params:
 *   OP 'O' open    SID(4) CAP(1) DLN(4)          + S0..S4
 *   OP 'K' close sales  SID(4)                   + S0..S4
 *   OP 'B' house bonus  SID(4) AMT(8); body = AMT(8) | PRV(8)  + S0..S4 (v0.5: PRV = this session's bonus so far, read from
 *                       hook state, NOT a param, so a signed B applies at most once; AMT <= G (stored game pool))
 *   OP 'R' result  SID(4) PAY(n*9: seat idx 1B + drops 8B BE) + S0..S4
 *   OP 'C' cancel  SID(4)  -> refund all seats   + S0..S4
 *   OP 'F' timeout refund SID(4) — no signature, only after the session deadline
 *   OP 'W' claim owed (v0.2): sender = owed account, optional TO(20) = other destination; no SID, no signature
 * Failed payments (v0.2): before emitting, the hook checks the destination exists and has no DepositAuth;
 *   otherwise the amount is recorded as owed['O'+acc] (still locked). cbak: an emitted Payment that applied
 *   with a non-tesSUCCESS result is also recorded as owed. The owner claims it with OP 'W'.
 *   Sx = keyIndex(1) + signature(64) over D = sha512h("SHEVR1" | pool(20) | OP(1) | SID(4) | body)
 */
#include <stdint.h>
#include "hookapi.h"

#define AI inline __attribute__((always_inline))
#define SBUF2(p) (uint32_t)(p), 32
#define MAX_SEATS   16
#define MAX_ORACLES 5
#define TAG_TICKET  1
#define TAG_NEXT    2
#define TAG_REFUND  3
#define TAG_PAYOUT  4
#define TAG_LOGIN   5   /* v0.4 */
#define TAG_SIGNAL  6   /* v0.6: 1-drop roster signal emitted by the roster hook (never locked) */
#define DIR_PAGES   2   /* v0.4 owner-dir scan bound: 2 pages = 64 objects (GuardCheck worst case 62 202 of 65 535) */
#define ST_OPEN     1
#define ST_CLOSED   2
#define MAX_DROPS   (1ULL << 56)   /* v0.5: sanity bound for any 64-bit drops value used in B (> total XAH supply) */

/* ---------- small loop-free helpers (guard counters are shared per call site) ---------- */
static AI void z32(uint8_t* k) { *(uint64_t*)(k) = 0; *(uint64_t*)(k + 8) = 0; *(uint64_t*)(k + 16) = 0; *(uint64_t*)(k + 24) = 0; }
static AI void cp20(uint8_t* d, const uint8_t* s) { *(uint64_t*)(d) = *(uint64_t*)(s); *(uint64_t*)(d + 8) = *(uint64_t*)(s + 8); *(uint32_t*)(d + 16) = *(uint32_t*)(s + 16); }
static AI uint32_t be32(const uint8_t* b) { return ((uint32_t)b[0] << 24) | ((uint32_t)b[1] << 16) | ((uint32_t)b[2] << 8) | (uint32_t)b[3]; }
static AI void wbe32(uint8_t* b, uint32_t v) { b[0] = v >> 24; b[1] = v >> 16; b[2] = v >> 8; b[3] = v; }
static AI uint64_t be64(const uint8_t* b) { return ((uint64_t)be32(b) << 32) | (uint64_t)be32(b + 4); }
static AI void wbe64(uint8_t* b, uint64_t v) { wbe32(b, (uint32_t)(v >> 32)); wbe32(b + 4, (uint32_t)v); }
static AI void wamt(uint8_t* b, uint64_t drops) { wbe64(b, drops); b[0] = 0x40U | (b[0] & 0x3FU); }

/* ---------- state keys ---------- */
static uint8_t K[32];
static AI uint8_t* key_session(uint32_t sid) { z32(K); K[0] = 'S'; wbe32(K + 28, sid); return K; }
static AI uint8_t* key_seat(uint32_t sid, uint8_t idx) { z32(K); K[0] = 'E'; wbe32(K + 27, sid); K[31] = idx; return K; }
static AI uint8_t* key_acc(const uint8_t* acc, uint32_t sid) { z32(K); K[0] = 'A'; cp20(K + 1, acc); wbe32(K + 21, sid); return K; }
static AI uint8_t* key_owed(const uint8_t* acc) { z32(K); K[0] = 'O'; cp20(K + 1, acc); return K; }
static AI uint8_t* key_player(const uint8_t* acc) { z32(K); K[0] = 'P'; cp20(K + 1, acc); return K; }   /* v0.4 */
static AI uint8_t* key_glob(uint8_t name) { z32(K); K[0] = 'G'; K[31] = name; return K; }

/* session value: [0]status [1]cap [2]seats [3]mode [4..7]deadline [8..15]bank [16..19]opened [20..27]bonus
 * t2538 draft: mode 0 = legacy (absolute DLN from O), 1 = window W not anchored yet ([4..7] = W ledgers, no deadline),
 * 2 = anchored at the first ticket ([4..7] = first-ticket ledger + W). */
static uint8_t SV[28];
static AI uint32_t dl_eff(void) { return SV[3] == 1 ? 0xFFFFFFFFU : be32(SV + 4); }
static uint8_t POOL[20];   /* + [20..27] house bonus added to this session (v0.3) */

static AI int64_t locked(void) { uint8_t b[8]; return state(SBUF(b), SBUF2(key_glob('B'))) == 8 ? (int64_t)be64(b) : 0; }
static AI void set_locked(int64_t v) {
    uint8_t b[8]; wbe64(b, (uint64_t)v);
    if (state_set(SBUF(b), (uint32_t)key_glob('B'), 32) < 0) rollback(SBUF("SHEVR: lock state"), __LINE__);
}

/* ---------- v0.5 buckets: G (game pool) is STORED in G..'G'; T (tech budget) = balance - locked - G is DERIVED ----------
 * Xahau runs no hook on a tx emitted by the account itself (only that hook's cbak), so fees of our payouts and of the lease hook's
 * EVR payments, SetHook fees, rejected-tx fees and reserve changes are never seen by this hook. Keeping G as the counter and T as
 * the remainder charges every such unobserved cost to T automatically; G changes only by explicit game rules.
 * Hooks may not call internal functions (GuardCheck whitelists imports only), so all of this is inlined with few call sites. */
static uint64_t EMITTED = 0;   /* drops emitted by this hook in the current call (not login-drop returns) */
static AI int64_t pool_balance(void) {
    uint8_t kl[34], bal[8];
    if (util_keylet(SBUF(kl), KEYLET_ACCOUNT, SBUF(POOL), 0, 0, 0, 0) != 34 || slot_set(SBUF(kl), 1) != 1 ||
        slot_subfield(1, sfBalance, 2) != 2 || slot(SBUF(bal), 2) != 8) rollback(SBUF("SHEVR: balance"), __LINE__);
    return AMOUNT_TO_DROPS(bal);
}
static AI void g_put(uint64_t g) { uint8_t b[8]; wbe64(b, g); if (state_set(SBUF(b), SBUF2(key_glob('G'))) != 8) rollback(SBUF("SHEVR: G state"), __LINE__); }
/* migration (v0.4 -> v0.5): the first execution with no G..'G' sets G = balance - locked - TIN (TIN default 1000 XAH), so T starts at TIN */
static AI uint64_t g_init(int64_t bal) {
    uint8_t b[8], tin[8] = { 0, 0, 0, 0, 0x3BU, 0x9AU, 0xCAU, 0x00U };   /* 1000 XAH */
    if (state(SBUF(b), SBUF2(key_glob('G'))) == 8) return be64(b);
    hook_param(SBUF(tin), "TIN", 3);
    int64_t lk = locked();
    int64_t g = bal - (lk > 0 ? lk : 0) - (int64_t)be64(tin);
    uint64_t gu = g > 0 ? (uint64_t)g : 0;
    g_put(gu);
    return gu;
}
/* T-low flag G..'Y' = 1 while T < TLO (default 300 XAH); t is the (signed) tech budget */
static AI void t_flag(int64_t t) {
    uint8_t tlo[8] = { 0, 0, 0, 0, 0x11U, 0xE1U, 0xA3U, 0x00U }, f[1];
    hook_param(SBUF(tlo), "TLO", 3);
    f[0] = t < (int64_t)be64(tlo) ? 1 : 0;
    if (state_set(SBUF(f), SBUF2(key_glob('Y'))) != 1) rollback(SBUF("SHEVR: T-low flag state"), __LINE__);
}
static AI uint64_t native_drops(uint8_t* a8) { return (a8[0] & 0x80U) ? 0 : (uint64_t)AMOUNT_TO_DROPS(a8); }

#define EMIT_LLS 4u    /* v0.7.2: emit LLS = FLS+4 = current+5, the network maximum; FLS is always ledger_seq()+1 */

/* ---------- emitted Payment template (same layout as ship-mint Remit skeleton) ---------- */
static uint8_t PT[127 + 138] = {
/*   0 */ 0x12U, 0x00U, 0x00U,                        /* TransactionType = Payment */
/*   3 */ 0x22U, 0x80U, 0x00U, 0x00U, 0x00U,          /* Flags = tfCanonical */
/*   8 */ 0x24U, 0x00U, 0x00U, 0x00U, 0x00U,          /* Sequence = 0 */
/*  13 */ 0x2EU, 0x00U, 0x00U, 0x00U, 0x00U,          /* DestinationTag */
/*  18 */ 0x20U, 0x1AU, 0x00U, 0x00U, 0x00U, 0x00U,   /* FirstLedgerSequence */
/*  24 */ 0x20U, 0x1BU, 0x00U, 0x00U, 0x00U, 0x00U,   /* LastLedgerSequence */
/*  30 */ 0x61U, 0x40U, 0,0,0,0,0,0,0,               /* Amount (native) */
/*  39 */ 0x68U, 0x40U, 0,0,0,0,0,0,0,               /* Fee */
/*  48 */ 0x73U, 0x21U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
/*  83 */ 0x81U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   /* Account = pool */
/* 105 */ 0x83U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   /* Destination */
/* 127 */ 0 /* EmitDetails 138 bytes (with EmitCallback, hook exports cbak) */
};
static AI void add_owed(const uint8_t* acc, uint64_t drops) {
    uint8_t b[8];
    uint64_t cur = state(SBUF(b), SBUF2(key_owed(acc))) == 8 ? be64(b) : 0;
    wbe64(b, cur + drops);
    if (state_set(SBUF(b), SBUF2(key_owed(acc))) != 8) rollback(SBUF("SHEVR: owed state"), __LINE__);
}
/* 1 if a Payment to dest would land: account exists and has no DepositAuth */
static AI int can_receive(const uint8_t* dest) {
    uint8_t kl[34], fb[4];
    if (util_keylet(SBUF(kl), KEYLET_ACCOUNT, (uint32_t)dest, 20, 0, 0, 0, 0) != 34) return 0;
    if (slot_set(SBUF(kl), 10) != 10) return 0;
    if (slot_subfield(10, sfFlags, 11) != 11 || slot(SBUF(fb), 11) != 4) return 0;
    return (be32(fb) & 0x01000000U) ? 0 : 1;
}
/* emits a Payment, or records owed when the destination cannot receive. Returns 1 if emitted. */
static AI int pay_or_owe(const uint8_t* dest, uint64_t drops, uint32_t tag);
static AI void emit_pay(const uint8_t* dest, uint64_t drops, uint32_t tag) {
    wbe32(PT + 14, tag);
    uint32_t fls = (uint32_t)ledger_seq() + 1;
    wbe32(PT + 20, fls); wbe32(PT + 26, fls + EMIT_LLS);
    wamt(PT + 31, drops);
    cp20(PT + 85, POOL);
    cp20(PT + 107, dest);
    if (etxn_details((uint32_t)(PT + 127), 138U) != 138) rollback(SBUF("SHEVR: etxn_details"), __LINE__);
    int64_t fee = etxn_fee_base(SBUF(PT));
    if (fee <= 0) rollback(SBUF("SHEVR: fee"), __LINE__);
    wamt(PT + 40, (uint64_t)fee);
    uint8_t h[32];
    if (emit(SBUF(h), SBUF(PT)) != 32) rollback(SBUF("SHEVR: emit failed"), __LINE__);
    EMITTED += drops;
}
static AI int pay_or_owe(const uint8_t* dest, uint64_t drops, uint32_t tag) {
    if (!can_receive(dest)) { add_owed(dest, drops); return 0; }
    emit_pay(dest, drops, tag); return 1;
}

/* ---------- oracle signatures: >= M distinct valid keys ---------- */
static uint8_t MSG[6 + 20 + 1 + 4 + MAX_SEATS * 9];
static AI void require_sigs(uint32_t msg_len) {
    uint8_t d[32];
    if (util_sha512h(SBUF(d), (uint32_t)MSG, msg_len) != 32) rollback(SBUF("SHEVR: hash"), __LINE__);
    uint8_t m[1] = { 1 }, rk[32];
    /* v0.6: node roster in state ('K''M' present) wins over the install params OK0..OK4/OKM */
    z32(rk); rk[0] = 'K'; rk[1] = 'M';
    int roster = state(SBUF(m), SBUF2(rk)) == 1;
    if (!roster) hook_param(SBUF(m), "OKM", 3);
    if (m[0] == 0 || m[0] > MAX_ORACLES) rollback(SBUF("SHEVR: bad OKM"), __LINE__);
    rk[1] = 'k';
    uint32_t used = 0, good = 0;
    uint8_t sn[2] = { 'S', '0' }, kn[3] = { 'O', 'K', '0' };
    uint8_t sig[65], pk[33];
    for (int i = 0; GUARD(MAX_ORACLES), i < MAX_ORACLES; ++i) {
        sn[1] = '0' + i;
        if (otxn_param(SBUF(sig), SBUF(sn)) != 65) continue;
        uint8_t ki = sig[0];
        if (ki >= MAX_ORACLES || (used & (1U << ki))) rollback(SBUF("SHEVR: duplicate/bad key index"), __LINE__);
        used |= 1U << ki;
        kn[2] = '0' + ki; rk[31] = ki;
        if ((roster ? state(SBUF(pk), SBUF2(rk)) : hook_param(SBUF(pk), SBUF(kn))) != 33) rollback(SBUF("SHEVR: unknown oracle key"), __LINE__);
        if (util_verify(SBUF(d), (uint32_t)(sig + 1), 64, SBUF(pk)) != 1) rollback(SBUF("SHEVR: bad signature"), __LINE__);
        good++;
    }
    if (good < m[0]) rollback(SBUF("SHEVR: not enough oracle signatures"), __LINE__);
}

static AI uint32_t build_msg(uint8_t op, uint32_t sid) {
    MSG[0] = 'S'; MSG[1] = 'H'; MSG[2] = 'E'; MSG[3] = 'V'; MSG[4] = 'R'; MSG[5] = '1';
    cp20(MSG + 6, POOL); MSG[26] = op; wbe32(MSG + 27, sid);
    return 31;
}

static AI void load_session(uint32_t sid) {
    if (state(SBUF(SV), SBUF2(key_session(sid))) != 28) rollback(SBUF("SHEVR: no such session"), __LINE__);
}
static AI void save_session(uint32_t sid) {
    if (state_set(SBUF(SV), SBUF2(key_session(sid))) != 28) rollback(SBUF("SHEVR: session state"), __LINE__);
}

/* refund every seat, wipe the session (used by 'C' and 'F') */
static AI void refund_all(uint32_t sid) {
    uint8_t seats = SV[2];
    if (seats) etxn_reserve(seats);
    uint8_t sv[28];
    uint64_t owed = 0;
    for (int i = 0; GUARD(MAX_SEATS), i < MAX_SEATS; ++i) {
        if (i >= seats) continue;
        if (state(SBUF(sv), SBUF2(key_seat(sid, (uint8_t)i))) != 28) rollback(SBUF("SHEVR: seat missing"), __LINE__);
        if (!pay_or_owe(sv, be64(sv + 20), ((uint32_t)TAG_REFUND << 29) | sid)) owed += be64(sv + 20);
        state_set(0, 0, SBUF2(key_seat(sid, (uint8_t)i)));
        state_set(0, 0, SBUF2(key_acc(sv, sid)));
    }
    set_locked(locked() - (int64_t)be64(SV + 8) + (int64_t)owed + (int64_t)EMITTED);   /* v0.5: emitted refunds stay locked until cbak */
    state_set(0, 0, SBUF2(key_session(sid)));
}

/* v0.3.2: the ONE single-signed pool tx allowed under LCK=1 is AccountSet SetFlag=4 (asfDisableMaster) and nothing else.
 * Strict, loop-free check of the WHOLE serialized originating tx in canonical field order (type, field): it must be exactly
 *   TransactionType=AccountSet, [NetworkID], [Flags in {0, tfFullyCanonicalSig}], Sequence, [LastLedgerSequence],
 *   SetFlag=4, Fee (native), SigningPubKey, [TxnSignature], Account   — and end there.
 * Any other field (ClearFlag, Domain, EmailHash, MessageKey, TransferRate, TickSize, NFTokenMinter, WalletLocator,
 * Memos, SourceTag, TicketSequence, AccountTxnID, ...) breaks the layout => not allowed. */
static AI int only_disable_master(void) {
    uint8_t t[320];
    if (otxn_slot(3) != 3) return 0;
    int64_t n = slot(SBUF(t), 3);
    if (n < 40 || n > (int64_t)sizeof(t)) return 0;
    uint8_t* p = t; uint8_t* e = t + n;
    if (p[0] != 0x12 || p[1] != 0 || p[2] != ttACCOUNT_SET) return 0;                 p += 3;   /* TransactionType */
    if (p[0] == 0x21) p += 5;                                                                    /* NetworkID */
    if (p[0] == 0x22) { uint32_t f = be32(p + 1); if (f != 0 && f != 0x80000000U) return 0; p += 5; } /* Flags */
    if (p[0] != 0x24) return 0;                                                         p += 5;   /* Sequence */
    if (p[0] == 0x20 && p[1] == 0x1B) p += 6;                                                    /* LastLedgerSequence */
    if (p[0] != 0x20 || p[1] != 0x21 || be32(p + 2) != 4) return 0;                     p += 6;   /* SetFlag = 4 */
    if (p > e - 40) return 0;
    if (p[0] != 0x68 || (p[1] & 0x80U)) return 0;                                       p += 9;   /* Fee, native */
    if (p[0] != 0x73 || p[1] > 33) return 0;                                            p += 2 + p[1]; /* SigningPubKey */
    if (p > e - 22) return 0;
    if (p[0] == 0x74) { if (p[1] > 80) return 0;                                        p += 2 + p[1]; } /* TxnSignature */
    if (p != e - 22 || p[0] != 0x81 || p[1] != 20) return 0;                                     /* Account, last */
    return 1;
}

/* v0.4: rollback unless `from` holds a raven licence (URIToken, Owner = from, Issuer = ODN).
 * LIC param or InvoiceID (32 B) names the token and decides alone; otherwise scan the owner directory (bounded). */
static AI void require_licence(const uint8_t* from) {
    uint8_t lic[32], odn[20], kl[34], who[20];
    if (hook_param(SBUF(odn), "ODN", 3) != 20) rollback(SBUF("SHEVR: ODN param missing"), __LINE__);
    int64_t ll = otxn_param(SBUF(lic), "LIC", 3);
    if (ll != 32) ll = otxn_field(SBUF(lic), sfInvoiceID);
    if (ll == 32) {
        if (util_keylet(SBUF(kl), KEYLET_UNCHECKED, SBUF(lic), 0, 0, 0, 0) != 34) rollback(SBUF("SHEVR: lic keylet"), __LINE__);
        if (slot_set(SBUF(kl), 3) != 3) rollback(SBUF("SHEVR: licence not found"), __LINE__);
        if (slot_subfield(3, sfOwner, 4) != 4 || slot(SBUF(who), 4) != 20 || !BUFFER_EQUAL_20(who, from))
            rollback(SBUF("SHEVR: licence not owned by payer"), __LINE__);
        if (slot_subfield(3, sfIssuer, 5) != 5 || slot(SBUF(who), 5) != 20 || !BUFFER_EQUAL_20(who, odn))
            rollback(SBUF("SHEVR: licence not issued by raven registry"), __LINE__);
        return;
    }
    uint8_t root[34], pk[34], ids[32 * 32 + 2], nb[8];
    if (util_keylet(SBUF(root), KEYLET_OWNER_DIR, (uint32_t)from, 20, 0, 0, 0, 0) != 34) rollback(SBUF("SHEVR: dir keylet"), __LINE__);
    uint64_t page = 0;
    int found = 0, done = 0;
    uint32_t off = 0, cnt = 0;
    /* ONE flat loop (nested guards multiply in GuardCheck): step k = page k/32, entry k%32 */
    for (int k = 0; GUARD(DIR_PAGES * 32), k < DIR_PAGES * 32; ++k) {
        if (found || done) break;
        int i = k & 31;
        if (i == 0) {
            if (k == 0) { *(uint64_t*)pk = *(uint64_t*)root; *(uint64_t*)(pk + 8) = *(uint64_t*)(root + 8); *(uint64_t*)(pk + 16) = *(uint64_t*)(root + 16); *(uint64_t*)(pk + 24) = *(uint64_t*)(root + 24); *(uint16_t*)(pk + 32) = *(uint16_t*)(root + 32); }
            else {
                if (slot_subfield(6, sfIndexNext, 7) != 7 || slot(SBUF(nb), 7) != 8 || !(page = be64(nb))) { done = 1; continue; }
                if (util_keylet(SBUF(pk), KEYLET_PAGE, (uint32_t)(root + 2), 32, (uint32_t)(page >> 32), (uint32_t)page, 0, 0) != 34) { done = 1; continue; }
            }
            if (slot_set(SBUF(pk), 6) != 6 || slot_subfield(6, sfIndexes, 7) != 7) { done = 1; continue; }   /* no directory: no objects */
            int64_t n = slot(SBUF(ids), 7);                    /* VL-prefixed Vector256 */
            if (n < 0) { done = 1; continue; }
            off = (uint32_t)(n % 32); cnt = (uint32_t)(n / 32);
        }
        if ((uint32_t)i >= cnt) continue;
        if (util_keylet(SBUF(kl), KEYLET_UNCHECKED, (uint32_t)(ids + off + i * 32), 32, 0, 0, 0, 0) != 34) continue;
        if (slot_set(SBUF(kl), 8) != 8) continue;
        /* a top-level sfIssuer exists only on URIToken among owner-dir objects on Xahau */
        if (slot_subfield(8, sfIssuer, 9) == 9 && slot(SBUF(who), 9) == 20 && BUFFER_EQUAL_20(who, odn)) found = 1;
    }
    if (!found) rollback(SBUF("SHEVR: raven licence required (none found)"), __LINE__);
}


/* ---------- v0.7 RVN inflow (claim + 50/50 AMM XAH / Vortex EVR; no per-call cap) ---------- */
static const uint8_t D_EYE[20] = {0x08,0xD1,0xE4,0x4D,0xE7,0x8C,0x0B,0xC0,0xC0,0xD5,0x83,0xEF,0xEB,0x84,0xA7,0x82,0x7F,0x92,0x2F,0xDF};
static const uint8_t D_AMM[20] = {0x04,0x9A,0x2A,0x91,0xA7,0xCE,0x63,0x2B,0x49,0x92,0x3B,0x8E,0xFF,0x39,0xD3,0xF2,0xCF,0xA9,0x8B,0x33};
static const uint8_t D_VTX[20] = {0x05,0x5B,0xD3,0xC6,0x1B,0xCB,0xC8,0x54,0x14,0x31,0xA9,0xDC,0xAE,0x90,0xE1,0xD4,0x9E,0xF6,0x65,0xA3};
static uint8_t EYE[20], AMM[20], VTX[20], CURRVN[20];
static uint64_t RVN_MIN;
static uint32_t RVN_GAP, RVN_SLIP;

static AI void load_rvp(void) {
    if (hook_param(SBUF(EYE), (uint32_t)"ODN", 3) != 20) cp20(EYE, D_EYE);
    cp20(AMM, D_AMM); cp20(VTX, D_VTX);
    RVN_MIN = 1000000ULL; RVN_GAP = 100; RVN_SLIP = 300;
    uint8_t p[72];
    /* v0.7.5: 56-byte RVP (AMM20|VTX20|MIN8|GAP4|SLIP4). A 72-byte v0.7.4 value is accepted; RATE tail ignored. */
    if (hook_param(SBUF(p), (uint32_t)"RVP", 3) >= 56) {
        cp20(AMM, p); cp20(VTX, p + 20);
        RVN_MIN = be64(p + 40); RVN_GAP = be32(p + 48); RVN_SLIP = be32(p + 52);
    }
    *(uint64_t*)CURRVN = 0; *(uint64_t*)(CURRVN+8) = 0; *(uint32_t*)(CURRVN+16) = 0;
    CURRVN[12] = 'R'; CURRVN[13] = 'V'; CURRVN[14] = 'N';
}

static AI int eq20(const uint8_t* a, const uint8_t* b) {
    return *(uint64_t*)a == *(uint64_t*)b && *(uint64_t*)(a + 8) == *(uint64_t*)(b + 8) && *(uint32_t*)(a + 16) == *(uint32_t*)(b + 16);
}

static AI int64_t rvn_micro(void) {
    uint8_t kl[34];
    if (util_keylet(SBUF(kl), KEYLET_LINE, SBUF(POOL), SBUF(EYE), SBUF(CURRVN)) != 34) return -1;
    if (slot_set(SBUF(kl), 10) != 10) return -1;
    if (slot_subfield(10, sfBalance, 11) != 11) return -1;
    int64_t b = slot_float(11);
    if (b < 0) return -1;
    int low = 0;
    for (int i = 0; i < 20; ++i) { GUARD(20); if (POOL[i] != EYE[i]) { low = POOL[i] < EYE[i]; break; } }
    if (!low) b = float_negate(b);
    if (float_sign(b)) return 0;
    int64_t u = float_int(b, 6, 0);
    return u < 0 ? 0 : u;
}

#define IC_ED  113
#define IC_PAR 251
static uint8_t IC[320] = {
    0x12U, 0x00U, 0x63U, 0x22U, 0x80U, 0,0,0, 0x24U, 0,0,0,0,
    0x20U, 0x1AU, 0,0,0,0, 0x20U, 0x1BU, 0,0,0,0,
    0x68U, 0x40U, 0,0,0,0,0,0,0,
    0x73U, 0x21U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
    0x81U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
    0x83U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
};
#define SP_AMT 25
#define SP_FEE 74
#define SP_ED  162
#define SP_PAR 300
static uint8_t SP[400];
static AI void put_fls(uint8_t* t, uint32_t fls) { wbe32(t + 15, fls); wbe32(t + 21, fls + EMIT_LLS); }

static AI int emit_rclaim(uint32_t fls) {
    uint8_t h[32];
    uint8_t* c = IC;
    put_fls(c, fls);
    hook_account(c + 71, 20);
    cp20(c + 93, EYE);
    uint32_t q = IC_PAR;
    c[q++] = 0xF0U; c[q++] = 0x13U;
    c[q++] = 0xE0U; c[q++] = 0x17U;
    c[q++] = 0x70U; c[q++] = 0x18U; c[q++] = 0x03U; c[q++] = 'C'; c[q++] = 'M'; c[q++] = 'D';
    c[q++] = 0x70U; c[q++] = 0x19U; c[q++] = 0x06U; c[q++] = 'R'; c[q++] = 'C'; c[q++] = 'L'; c[q++] = 'A'; c[q++] = 'I'; c[q++] = 'M';
    c[q++] = 0xE1U; c[q++] = 0xF1U;
    if (etxn_details((uint32_t)(c + IC_ED), 138) < 138) return 0;
    int64_t fb = etxn_fee_base((uint32_t)c, q);
    if (fb < 0) return 0;
    wamt(c + 26, (uint64_t)fb);
    if (emit(SBUF(h), (uint32_t)c, q) != 32) return 0;
    return 1;
}

/* tout < 0: AMM (CMD=SWAP + MINOUT only). tout >= 0: Vortex, add TOUT as 1 byte (0x03 = EVR). */
static AI int emit_swap(const uint8_t* dest, int64_t amt, uint64_t minout, uint32_t fls, int tout) {
    uint8_t h[32];
    /* fields we don't touch stay 0 from BSS; rewrite header each emit */
    SP[0] = 0x12U; SP[1] = 0x00U; SP[2] = 0x00U;
    SP[3] = 0x22U; SP[4] = 0x80U; SP[5]=0; SP[6]=0; SP[7]=0;
    SP[8] = 0x24U; SP[9]=0; SP[10]=0; SP[11]=0; SP[12]=0;
    SP[13] = 0x20U; SP[14] = 0x1AU;
    SP[19] = 0x20U; SP[20] = 0x1BU;
    put_fls(SP, fls);
    if (float_sto((uint32_t)(SP + 25), 49, (uint32_t)CURRVN, 20, (uint32_t)EYE, 20, amt, sfAmount) != 49) return 0;
    SP[74] = 0x68U; SP[75] = 0x40U;
    SP[83] = 0x73U; SP[84] = 0x21U;
    SP[118] = 0x81U; SP[119] = 0x14U;
    hook_account(SP + 120, 20);
    SP[140] = 0x83U; SP[141] = 0x14U;
    cp20(SP + 142, dest);
    if (etxn_details((uint32_t)(SP + SP_ED), 138) < 138) return 0;
    uint32_t q = SP_PAR;
    SP[q++] = 0xF0U; SP[q++] = 0x13U;
    SP[q++] = 0xE0U; SP[q++] = 0x17U;
    SP[q++] = 0x70U; SP[q++] = 0x18U; SP[q++] = 0x03U; SP[q++] = 'C'; SP[q++] = 'M'; SP[q++] = 'D';
    SP[q++] = 0x70U; SP[q++] = 0x19U; SP[q++] = 0x04U; SP[q++] = 'S'; SP[q++] = 'W'; SP[q++] = 'A'; SP[q++] = 'P';
    SP[q++] = 0xE1U;
    SP[q++] = 0xE0U; SP[q++] = 0x17U;
    SP[q++] = 0x70U; SP[q++] = 0x18U; SP[q++] = 0x06U; SP[q++] = 'M'; SP[q++] = 'I'; SP[q++] = 'N'; SP[q++] = 'O'; SP[q++] = 'U'; SP[q++] = 'T';
    SP[q++] = 0x70U; SP[q++] = 0x19U; SP[q++] = 0x08U;
    wbe64(SP + q, minout); q += 8;
    SP[q++] = 0xE1U;
    if (tout >= 0) {
        SP[q++] = 0xE0U; SP[q++] = 0x17U;
        SP[q++] = 0x70U; SP[q++] = 0x18U; SP[q++] = 0x04U; SP[q++] = 'T'; SP[q++] = 'O'; SP[q++] = 'U'; SP[q++] = 'T';
        SP[q++] = 0x70U; SP[q++] = 0x19U; SP[q++] = 0x01U; SP[q++] = (uint8_t)tout;
        SP[q++] = 0xE1U;
    }
    SP[q++] = 0xF1U;
    int64_t fb = etxn_fee_base((uint32_t)SP, q);
    if (fb < 0) return 0;
    wamt(SP + 75, (uint64_t)fb);
    if (emit(SBUF(h), (uint32_t)SP, q) != 32) return 0;
    return 1;
}

static AI int64_t micro_xfl(uint64_t v) { return v == 0 ? 0 : float_set(-6, (int64_t)v); }

/* Live pool state (stable as of 2.12.2026). AMM hook 834741D6 ns 6691371A… key 01, 72 bytes: [0]=XAH [1]=RVN.
   Vortex hook CE848653 ns 08B9E8E8… key 01, 128 bytes: [2]=RVN [3]=EVR (already net of pending fees).
   Trustlines overstate Vortex reserves by the pending-fee fields; do not use raw lines. */
static const uint8_t AMM_NS[32] = {
    0x66,0x91,0x37,0x1A,0x7C,0x9E,0xF8,0xFA,0xEC,0x82,0x7F,0xEA,0x73,0xFD,0xA5,0x3E,
    0x5A,0x92,0xDB,0xB7,0xFA,0x42,0x35,0x2B,0x47,0x05,0x95,0x88,0x3D,0x6A,0x87,0x44
};
static const uint8_t VTX_NS[32] = {
    0x08,0xB9,0xE8,0xE8,0x76,0x01,0x34,0xBA,0x58,0xDC,0x26,0x40,0xCE,0x71,0x28,0xC5,
    0x9C,0x6E,0x91,0xB0,0xA8,0xD6,0x5E,0x16,0x5A,0x6F,0x9C,0xF2,0xE8,0xFE,0xDE,0x55
};
static const uint8_t POOL_STK[32] = { 0x01 };
#define AMM_FEE_BPS 100u    /* 1% CONSTANT_PRODUCT, verified against executed AMM SWAP on 2.12 */
#define VTX_FEE_BPS 300u    /* 3% RVN->EVR, verified against vx: SWAP slippage / tesSUCCESS quotes */

/* out = reserve_out * in_eff / (reserve_in + in_eff), in_eff = in * (10000-fee)/10000, all micro, rounded down. */
static AI uint64_t cp_out_micro(uint64_t rin, uint64_t rout, uint64_t inn, uint32_t fee_bps) {
    if (!rin || !rout || !inn || fee_bps >= 10000) return 0;
    if (rin > 9000000000000000ULL || rout > 9000000000000000ULL || inn > 9000000000000000ULL) return 0;
    int64_t xin = micro_xfl(inn), xrin = micro_xfl(rin), xrout = micro_xfl(rout);
    if (xin <= 0 || xrin <= 0 || xrout <= 0) return 0;
    int64_t xeff = float_mulratio(xin, 0, 10000 - fee_bps, 10000);
    if (xeff <= 0) return 0;
    int64_t xden = float_sum(xrin, xeff);
    if (xden <= 0) return 0;
    int64_t xnum = float_multiply(xrout, xeff);
    if (xnum <= 0) return 0;
    int64_t xout = float_divide(xnum, xden);
    if (xout <= 0) return 0;
    int64_t u = float_int(xout, 6, 0);
    return u > 0 ? (uint64_t)u : 0;
}

/* Read foreign hook state; return 0 on short/missing. No grant required (state_foreign is read-only). */
static AI int foreign_u64(const uint8_t* acc, const uint8_t* ns, uint8_t* buf, int32_t need) {
    int64_t n = state_foreign((uint32_t)buf, (uint32_t)need, SBUF(POOL_STK), (uint32_t)ns, 32, (uint32_t)acc, 20);
    return n >= need;
}

/* Live MINOUT for one leg, or 0 if unreadable / missing / zero reserve. */
static AI uint64_t live_minout(const uint8_t* acc, const uint8_t* ns, int rin_i, int rout_i, int slen,
                               uint64_t leg, uint32_t fee_bps, uint32_t slip) {
    uint8_t buf[128];
    if (slen > 128 || rin_i < 0 || rout_i < 0 || (rin_i + 1) * 8 > slen || (rout_i + 1) * 8 > slen) return 0;
    if (!foreign_u64(acc, ns, buf, slen)) return 0;
    uint64_t q = cp_out_micro(be64(buf + rin_i * 8), be64(buf + rout_i * 8), leg, fee_bps);
    if (!q) return 0;
    return q * (10000ULL - slip) / 10000ULL;
}


/* returns 1 if swaps were emitted (caller should accept), 0 if no-op already accepted */
static AI int do_sweep(int64_t now, uint32_t fls) {
    uint8_t last[4];
    if (state(SBUF(last), SBUF2(key_glob('V'))) == 4) {
        uint32_t prev = be32(last);
        if (now >= 0 && (uint32_t)now < prev + RVN_GAP) { accept(SBUF("SHEVR: RVN sweep gap"), 0); return 0; }
    }
    int64_t bm = rvn_micro();
    if (bm < 0) { accept(SBUF("SHEVR: no RVN line"), 0); return 0; }
    uint64_t bal = (uint64_t)bm;
    if (bal < RVN_MIN * 2) { accept(SBUF("SHEVR: RVN below min (need 2 legs)"), 0); return 0; }
    uint64_t leg = bal / 2;
    if (leg < RVN_MIN) { accept(SBUF("SHEVR: RVN below min (need 2 legs)"), 0); return 0; }
    uint32_t slip = RVN_SLIP > 5000 ? 5000 : RVN_SLIP;
    /* Both legs must produce a live quote; otherwise skip both, leave the RVN, and set V so GAP blocks a retry storm. */
    uint64_t minx = live_minout(AMM, AMM_NS, 1, 0, 72, leg, AMM_FEE_BPS, slip);
    uint64_t mine = live_minout(VTX, VTX_NS, 2, 3, 128, leg, VTX_FEE_BPS, slip);
    if (!minx || !mine) {
        uint8_t gb[4]; wbe32(gb, now >= 0 ? (uint32_t)now : 0);
        state_set(SBUF(gb), SBUF2(key_glob('V')));
        accept(SBUF("SHEVR: live price"), 0);
        return 0;
    }
    int64_t xfl = micro_xfl(leg);
    if (xfl <= 0) { accept(SBUF("SHEVR: RVN amount"), 0); return 0; }
    if (!emit_swap(AMM, xfl, minx, fls, -1)) rollback(SBUF("SHEVR: AMM emit failed"), __LINE__);
    if (!emit_swap(VTX, xfl, mine, fls, 3)) rollback(SBUF("SHEVR: Vortex emit failed"), __LINE__);
    uint8_t nb[4]; wbe32(nb, now >= 0 ? (uint32_t)now : 0);
    state_set(SBUF(nb), SBUF2(key_glob('V')));
    accept(SBUF("SHEVR: RVN swept 50/50 AMM+Vortex"), 0);
    return 1;
}

int64_t hook(uint32_t reserved) {
    (void)reserved;
    _g(1, 1);
    uint8_t from[20];
    if (hook_account(SBUF(POOL)) != 20) rollback(SBUF("SHEVR: hook_account"), __LINE__);
    if (otxn_field(SBUF(from), sfAccount) != 20) rollback(SBUF("SHEVR: otxn account"), __LINE__);
    load_rvp();
    int rvn_op = 0;   /* v0.7: one claim/sweep site only (GuardCheck) */
    int outgoing = BUFFER_EQUAL_20(POOL, from);
    int64_t tt = otxn_type();
    uint8_t ed[1];
    int emitted = otxn_field(SBUF(ed), sfEmitDetails) != DOESNT_EXIST;   /* TOO_SMALL => present */
    int64_t BAL = pool_balance();       /* balance before this tx applies */
    uint64_t G0 = g_init(BAL);          /* stored game pool (initialised on the first run after the upgrade) */

    /* ===== pool-originated txs (never our own emitted ones: Xahau does not run hooks on them) ===== */
    if (outgoing && tt != ttINVOKE) {
        if (emitted) accept(SBUF("SHEVR: emitted by a hook"), 0);
        uint8_t lck[1] = { 0 };
        hook_param(SBUF(lck), "LCK", 3);
        if (lck[0] == 1) {
            uint8_t spk[40];
            /* Multisigned txs carry an EMPTY SigningPubKey. On Xahau otxn_field returns the field VL-prefixed:
             * multisig -> 1 byte (0x00); single-signed -> 34 bytes (0x21 + key), or TOO_SMALL with a 33-byte buffer.
             * Seen on testnet (t1716). Accept only len 0 or (len 1 and byte 0x00); anything else is a single-key tx. */
            int64_t spl = otxn_field(SBUF(spk), sfSigningPubKey);
            if (!(spl == 0 || (spl == 1 && spk[0] == 0))) {
                if (tt == ttACCOUNT_SET && only_disable_master()) accept(SBUF("SHEVR: master-signed asfDisableMaster only (v0.3.2)"), 0);
                rollback(SBUF("SHEVR: pool txs must be multisigned"), __LINE__);
            }
            if (tt == ttACCOUNT_DELETE && locked() > 0) rollback(SBUF("SHEVR: open sessions, no AccountDelete"), __LINE__);
        }
        /* v0.5: fee + native XAH leaving with this tx (Amount, else SendMax) must fit in T = balance - locked - G; G is never spent */
        uint8_t a[48];
        uint64_t spend = 0;
        if (otxn_field(SBUF(a), sfFee) == 8) spend = native_drops(a);
        int64_t al = otxn_field(SBUF(a), sfAmount);
        if (al == 8) spend += native_drops(a);
        else if (otxn_field(SBUF(a), sfSendMax) == 8) spend += native_drops(a);
        int64_t lk = locked();
        int64_t t = BAL - (lk > 0 ? lk : 0) - (int64_t)G0;
        if (spend > MAX_DROPS || (int64_t)spend > t) rollback(SBUF("SHEVR: tech budget T too low for this spend"), __LINE__);
        t_flag(t - (int64_t)spend);
        accept(SBUF("SHEVR: pool-originated tx, paid from T"), lck[0]);
    }

    /* ===== Invoke: session ops ===== */
    if (tt == ttINVOKE) {
        uint8_t op[1], sidb[4];
        if (otxn_param(SBUF(op), "OP", 2) != 1) accept(SBUF("SHEVR: invoke without OP"), 0);
        if (op[0] == 'N' || op[0] == 'X' || op[0] == 'P') accept(SBUF("SHEVR: roster op, handled by the roster hook"), 0);   /* v0.6 N/X, v0.7.4 P (backup CID) */
        if (op[0] == 'V') { rvn_op = 1; }
        if (op[0] == 'U') { rvn_op = 3; }   /* v0.7.5: sweep only, no RCLAIM (follow-up / same-day retry) */
        else if (op[0] == 'W') {
            uint8_t ob[8], to[20];
            if (state(SBUF(ob), SBUF2(key_owed(from))) != 8) rollback(SBUF("SHEVR: nothing owed"), __LINE__);
            uint64_t amt = be64(ob);
            if (otxn_param(SBUF(to), "TO", 2) != 20) cp20(to, from);
            if (!can_receive(to)) rollback(SBUF("SHEVR: claim destination cannot receive"), __LINE__);
            etxn_reserve(1);
            state_set(0, 0, SBUF2(key_owed(from)));   /* v0.5: amt stays in locked until the payout's cbak releases it */
            emit_pay(to, amt, ((uint32_t)TAG_PAYOUT << 29));
            accept(SBUF("SHEVR: owed amount claimed"), 0);
        }
        if (!rvn_op) {
        if (otxn_param(SBUF(sidb), "SID", 3) != 4) rollback(SBUF("SHEVR: SID"), __LINE__);
        uint32_t sid = be32(sidb) & 0x1FFFFFFFU;
        if (sid == 0) rollback(SBUF("SHEVR: SID 0"), __LINE__);
        int64_t now = ledger_seq();
        uint32_t n = build_msg(op[0], sid);
        uint8_t o = op[0];
        /* v0.4: validate + build the signed message per op, then ONE require_sigs call site and ONE refund_all call site
         * (inlined helpers multiply the GuardCheck worst case; v0.3.2 was at 63 788 of 65 535). Same rules as v0.3.2. */
        uint8_t cap[1], dln[4], last[4] = { 0, 0, 0, 0 };
        uint8_t pay[MAX_SEATS * 9];
        uint64_t amt = 0, bonus = 0, bank = 0, sum = 0;
        uint32_t dl = 0;
        uint8_t rel = 0;
        int np = 0;
        uint8_t seats = 0;
        if (o == 'O') {
            uint8_t mxd[4] = { 0, 0, 0x4EU, 0x20U };
            if (otxn_param(SBUF(cap), "CAP", 3) != 1 || cap[0] == 0 || cap[0] > MAX_SEATS) rollback(SBUF("SHEVR: CAP"), __LINE__);
            /* t2538: WIN(4) = window W in ledgers, anchored at the first ticket (no deadline before it); else legacy DLN(4) absolute */
            rel = otxn_param(SBUF(dln), "WIN", 3) == 4;
            if (!rel && otxn_param(SBUF(dln), "DLN", 3) != 4) rollback(SBUF("SHEVR: DLN"), __LINE__);
            hook_param(SBUF(mxd), "MXD", 3);
            dl = be32(dln);
            if (rel ? (dl == 0 || dl > be32(mxd)) : ((int64_t)dl <= now || (int64_t)dl - now > (int64_t)be32(mxd))) rollback(SBUF("SHEVR: bad deadline"), __LINE__);
            state(SBUF(last), SBUF2(key_glob('L')));
            if (sid <= be32(last)) rollback(SBUF("SHEVR: SID must increase"), __LINE__);
            MSG[n++] = cap[0]; wbe32(MSG + n, dl); n += 4;
            if (rel) MSG[n++] = 'W';   /* t2538: domain separation, a WIN signature can never be read as a DLN one */
        } else {
            load_session(sid);
            if (o == 'F') {
                if (now <= (int64_t)dl_eff()) rollback(SBUF("SHEVR: deadline not reached"), __LINE__);
            } else if (o == 'B') {   /* treasure: move free game pool G into this session's bank. v0.5: no cap, only free G */
                if (SV[3] == 1) rollback(SBUF("SHEVR: no seats yet, no bonus"), __LINE__);   /* t2538: treasure only after the deadline exists */
                if (now > (int64_t)be32(SV + 4)) rollback(SBUF("SHEVR: session expired"), __LINE__);
                uint8_t ab[8];
                if (otxn_param(SBUF(ab), "AMT", 3) != 8) rollback(SBUF("SHEVR: AMT"), __LINE__);
                amt = be64(ab); bonus = be64(SV + 20);
                /* audit M5: every value bounded first (< 2^56 > total XAH supply), so nothing below can wrap */
                if (amt == 0 || amt > MAX_DROPS || bonus > MAX_DROPS)
                    rollback(SBUF("SHEVR: bad bonus amount"), __LINE__);
                int64_t lk = locked();
                if (amt > G0 || (int64_t)amt > BAL - (lk > 0 ? lk : 0)) rollback(SBUF("SHEVR: not enough free game pool G"), __LINE__);
                wbe64(MSG + n, amt); n += 8;
                wbe64(MSG + n, bonus); n += 8;   /* replay guard: the signature covers the bonus-so-far */
            } else if (o == 'R') {
                if (now > (int64_t)dl_eff()) rollback(SBUF("SHEVR: too late, use refund"), __LINE__);
                int64_t pl = otxn_param(SBUF(pay), "PAY", 3);
                if (pl == DOESNT_EXIST) pl = 0;
                if (pl < 0 || pl % 9) rollback(SBUF("SHEVR: PAY"), __LINE__);
                np = (int)(pl / 9);
                seats = SV[2];
                if (np > seats) rollback(SBUF("SHEVR: more payees than seats"), __LINE__);
                bank = be64(SV + 8);
                uint8_t tkn[1] = { 0 };   /* v0.6 default 0: tickets are this hunt's treasure */
                hook_param(SBUF(tkn), "TKN", 3);
                uint64_t lim = tkn[0] == 1 ? be64(SV + 20) : bank;   /* v0.5: tickets fund the NEXT session */
                uint32_t seen = 0;
                for (int i = 0; GUARD(MAX_SEATS), i < MAX_SEATS; ++i) {
                    if (i >= np) continue;
                    uint8_t ix = pay[i * 9];
                    uint64_t a = be64(pay + i * 9 + 1);
                    if (ix >= seats || (seen & (1U << ix)) || a == 0 || a > lim) rollback(SBUF("SHEVR: bad payee row"), __LINE__);
                    seen |= 1U << ix; sum += a;
                    MSG[n++] = ix; wbe64(MSG + n, a); n += 8;
                }
                if (sum > lim) rollback(SBUF("SHEVR: payouts exceed session treasure"), __LINE__);
            } else if (o != 'K' && o != 'C') rollback(SBUF("SHEVR: unknown OP"), __LINE__);
        }
        if (o != 'F') require_sigs(n);   /* F (timeout refund) is the only unsigned session op */
        /* v0.5: the ONE G update for session ops: B moves treasure G -> session; C/F return the treasure to G (tickets are refunded);
         * R returns tickets + uncollected treasure (bank - payouts) to G for the next session */
        if (o == 'B' || o == 'C' || o == 'F' || o == 'R')
            g_put(o == 'B' ? G0 - amt : G0 + (o == 'R' ? bank - sum : be64(SV + 20)));

        if (o == 'O') {
            wbe32(last, sid);
            if (state_set(SBUF(last), SBUF2(key_glob('L'))) != 4) rollback(SBUF("SHEVR: last sid"), __LINE__);
            *(uint64_t*)SV = 0; *(uint64_t*)(SV + 8) = 0; *(uint32_t*)(SV + 16) = 0; *(uint64_t*)(SV + 20) = 0;
            SV[0] = ST_OPEN; SV[1] = cap[0]; SV[3] = rel; wbe32(SV + 4, dl); wbe32(SV + 16, (uint32_t)now);
            save_session(sid);
            accept(SBUF("SHEVR: session opened"), sid);
        }
        if (o == 'F' || o == 'C') {
            refund_all(sid);   /* tickets refunded in full; the treasure went back to G above */
            if (o == 'F') accept(SBUF("SHEVR: session expired, seats refunded"), sid);
            accept(SBUF("SHEVR: session cancelled, seats refunded"), sid);
        }
        if (o == 'B') {
            wbe64(SV + 20, bonus + amt);
            wbe64(SV + 8, be64(SV + 8) + amt);
            save_session(sid);
            set_locked(locked() + (int64_t)amt);
            accept(SBUF("SHEVR: house bonus added to session bank"), 0);
        }
        if (o == 'K') {
            SV[0] = ST_CLOSED; save_session(sid);
            accept(SBUF("SHEVR: sales closed"), sid);
        }
        /* o == 'R' */
        if (np) etxn_reserve(np);
        uint8_t sv[28];
        uint64_t owed = 0;
        for (int i = 0; GUARD(MAX_SEATS), i < MAX_SEATS; ++i) {
            if (i >= np) continue;
            uint8_t ix = pay[i * 9];
            if (state(SBUF(sv), SBUF2(key_seat(sid, ix))) != 28) rollback(SBUF("SHEVR: seat missing"), __LINE__);
            if (!pay_or_owe(sv, be64(pay + i * 9 + 1), ((uint32_t)TAG_PAYOUT << 29) | sid)) owed += be64(pay + i * 9 + 1);
        }
        for (int i = 0; GUARD(MAX_SEATS), i < MAX_SEATS; ++i) {
            if (i >= seats) continue;
            if (state(SBUF(sv), SBUF2(key_seat(sid, (uint8_t)i))) == 28) state_set(0, 0, SBUF2(key_acc(sv, sid)));
            state_set(0, 0, SBUF2(key_seat(sid, (uint8_t)i)));
        }
        set_locked(locked() - (int64_t)bank + (int64_t)owed + (int64_t)EMITTED);   /* v0.5: emitted payouts stay locked until cbak */
        state_set(0, 0, SBUF2(key_session(sid)));
        accept(SBUF("SHEVR: result settled, payouts emitted"), np);
        }
    }

    if (tt == ttREMIT && !outgoing) rvn_op = 2;
    if (tt == ttPAYMENT && !outgoing && !rvn_op) {
        uint8_t a48[48];
        if (otxn_field(SBUF(a48), sfAmount) == 48 && eq20(a48 + 8, CURRVN) && eq20(a48 + 28, EYE)) rvn_op = 2;
    }
    if (rvn_op) {
        int64_t ls = ledger_seq();
        uint32_t fls = ls < 0 ? 0 : (uint32_t)ls + 1;
        if (rvn_op == 1) { etxn_reserve(3); if (!emit_rclaim(fls)) rollback(SBUF("SHEVR: RCLAIM emit failed"), __LINE__); }
        else etxn_reserve(2);
        do_sweep(ls, fls);
        return 0;
    }
    if (tt != ttPAYMENT) accept(SBUF("SHEVR: not a payment"), 0);

    /* ===== incoming Payment: ticket or login (v0.4)? ===== */
    uint8_t tagb[4];
    uint32_t tag = otxn_field(SBUF(tagb), sfDestinationTag) == 4 ? be32(tagb) : 0, kind = tag >> 29, sid = tag & 0x1FFFFFFFU;
    int login = (kind == TAG_LOGIN);
    if (kind != TAG_TICKET && kind != TAG_NEXT && !login) {   /* house top-up (no tag / other kinds) */
        uint8_t mb[200], ta[20], tn[3] = { 'T', 'A', '0' };
        int tech = 0, who = 0;
        /* first Memo: EA {7C MemoType | 7D MemoData | 7E MemoFormat, each VL<=192} E1 — 'tech' in MemoType or MemoData */
        int64_t ml = otxn_field(SBUF(mb), sfMemos);
        if (ml > 2 && mb[0] == 0xEAU) {
            int64_t q = 1;
            for (int i = 0; GUARD(3), i < 3; ++i) {
                if (q + 2 > ml || mb[q] == 0xE1U) break;
                uint8_t h = mb[q], l = mb[q + 1];
                if ((h != 0x7CU && h != 0x7DU && h != 0x7EU) || l > 192 || q + 2 + l > ml) break;
                if (h != 0x7EU && l == 4 && mb[q + 2] == 't' && mb[q + 3] == 'e' && mb[q + 4] == 'c' && mb[q + 5] == 'h') tech = 1;
                q += 2 + l;
            }
        }
        for (int i = 0; GUARD(3), i < 3; ++i) {
            tn[2] = '0' + i;
            if (hook_param(SBUF(ta), SBUF(tn)) == 20 && BUFFER_EQUAL_20(ta, from)) who = 1;
        }
        uint8_t a8[8];
        uint64_t v = otxn_field(SBUF(a8), sfAmount) == 8 ? native_drops(a8) : 0;   /* EVR / IOU: not in any bucket */
        if (v > MAX_DROPS) rollback(SBUF("SHEVR: bad amount"), __LINE__);
        int from_amm = v && eq20(from, AMM);
        int tt2 = (tech && who) || from_amm;   /* v0.7: AMM XAH return credits T, not G */
        uint64_t g = G0 + (tt2 ? 0 : v);   /* memo tech from a captain wallet -> T (= stays outside G), else -> G */
        if (v) g_put(g);
        int64_t lk = locked();
        t_flag(BAL + (int64_t)v - (lk > 0 ? lk : 0) - (int64_t)g);   /* hooks run before the payment applies */
        if (tt2 && v) accept(SBUF("SHEVR: tech top-up credited to T"), 0);
        accept(SBUF("SHEVR: top-up to game pool G"), tag ? 2 : 1);
    }

    uint8_t amt[8], tkt[8], pt[4];
    if (otxn_field(SBUF(amt), sfAmount) != 8) rollback(SBUF("SHEVR: tickets and logins are native XAH only"), __LINE__);
    int64_t paid = AMOUNT_TO_DROPS(amt);
    int registered = state(SBUF(pt), SBUF2(key_player(from))) == 4;
    if (login) {
        uint8_t lgd[8] = { 0, 0, 0, 0, 0, 0, 0, 1 };
        hook_param(SBUF(lgd), "LGD", 3);
        if (paid != (int64_t)be64(lgd)) rollback(SBUF("SHEVR: wrong login amount"), __LINE__);
    } else {
        if (hook_param(SBUF(tkt), "TKT", 3) != 8) rollback(SBUF("SHEVR: TKT param missing"), __LINE__);
        if (paid != (int64_t)be64(tkt)) rollback(SBUF("SHEVR: wrong ticket amount"), __LINE__);
        load_session(sid);
        if (SV[0] != ST_OPEN) rollback(SBUF("SHEVR: ticket sales closed"), __LINE__);
        if (ledger_seq() > (int64_t)dl_eff()) rollback(SBUF("SHEVR: session expired"), __LINE__);
        if (SV[2] >= SV[1]) rollback(SBUF("SHEVR: session full"), __LINE__);
        uint8_t x[1];
        if (state(SBUF(x), SBUF2(key_acc(from, sid))) == 1) rollback(SBUF("SHEVR: already seated"), __LINE__);
        uint8_t reg[1] = { 0 };
        hook_param(SBUF(reg), "REG", 3);
        if (reg[0] == 1 && !registered) rollback(SBUF("SHEVR: not registered, log in first"), __LINE__);
    }

    uint8_t rvg[1] = { 0 };
    hook_param(SBUF(rvg), "RVG", 3);
    if (rvg[0] == 1) require_licence(from);

    if (login) {
        uint32_t ptag = be32(pt);
        if (!registered) {
            uint8_t nb[4] = { 0, 0, 0, 0 };
            state(SBUF(nb), SBUF2(key_glob('N')));
            ptag = be32(nb) + 1;
            if (ptag > 0x1FFFFFFFU) rollback(SBUF("SHEVR: player tags exhausted"), __LINE__);
            wbe32(nb, ptag);
            if (state_set(SBUF(nb), SBUF2(key_glob('N'))) != 4) rollback(SBUF("SHEVR: tag counter state"), __LINE__);
            if (state_set(SBUF(nb), SBUF2(key_player(from))) != 4) rollback(SBUF("SHEVR: player state (pool reserve?)"), __LINE__);
        }
        /* t1739: return the login drop(s) to the sender (same login tag). The pool pays the emit fee. A sender that cannot
         * receive (missing / DepositAuth) is not paid back and nothing is recorded as owed (cbak ignores login-kind returns). */
        if (paid > 0 && can_receive(from)) { etxn_reserve(1); EMITTED = 0; emit_pay(from, (uint64_t)paid, tag); }
        if (registered) accept(SBUF("SHEVR: login ok, player tag kept, drop returned"), (int64_t)ptag);
        accept(SBUF("SHEVR: login ok, new player tag, drop returned"), (int64_t)ptag);
    }

    uint8_t idx = SV[2];
    uint8_t sv[28];
    cp20(sv, from); wbe64(sv + 20, (uint64_t)paid);
    if (state_set(SBUF(sv), SBUF2(key_seat(sid, idx))) != 28) rollback(SBUF("SHEVR: seat state"), __LINE__);
    if (state_set(&idx, 1, SBUF2(key_acc(from, sid))) != 1) rollback(SBUF("SHEVR: seat index state"), __LINE__);
    SV[2] = idx + 1;
    if (SV[3] == 1) { wbe32(SV + 4, (uint32_t)ledger_seq() + be32(SV + 4)); SV[3] = 2; }   /* t2538: first ticket anchors DLN = now + W */
    wbe64(SV + 8, be64(SV + 8) + (uint64_t)paid);
    save_session(sid);
    set_locked(locked() + paid);
    accept(SBUF("SHEVR: ticket accepted, seat recorded"), idx);
    return 0;
}

/* callback for our emitted Payments: what=0 applied (maybe tec), what=1 emit failure (expired/not applied) */
int64_t cbak(uint32_t what) {
    _g(1, 1);
    if (hook_account(SBUF(POOL)) != 20) accept(SBUF("SHEVR cbak"), 0);
    uint8_t dest[20], a[8], fb[8], tb[4];
    if (otxn_field(SBUF(dest), sfDestination) != 20 || otxn_field(SBUF(a), sfAmount) != 8) accept(SBUF("SHEVR cbak: not a payment"), 0);
    /* v0.5: the emitted tx's fee was charged to the pool when it applied (also with a tec result); G is unchanged, so it came out
     * of T = balance - locked - G by construction. A payout is never blocked by T. Here we only refresh the T-low flag. */
    (void)fb;
    int64_t bal = pool_balance();
    uint64_t g0 = g_init(bal);
    /* t1739: a failed login-drop return is not owed (the drop simply stays in the pool); login returns were never locked */
    if (otxn_field(SBUF(tb), sfDestinationTag) == 4 && ((be32(tb) >> 29) == TAG_LOGIN || (be32(tb) >> 29) == TAG_SIGNAL)) accept(SBUF("SHEVR cbak: login drop return / signal"), 0);
    int failed = (what == 1);
    if (!failed) {
        uint8_t r[1] = { 0 };
        if (meta_slot(20) == 20 && slot_subfield(20, sfTransactionResult, 21) == 21 && slot(SBUF(r), 21) == 1 && r[0] != 0) failed = 1;
    }
    uint64_t drops = (uint64_t)AMOUNT_TO_DROPS(a);
    if (failed) {   /* stays locked, now as owed to the destination (claim with OP W) */
        add_owed(dest, drops);
        accept(SBUF("SHEVR cbak: payment failed, recorded as owed"), 1);
    }
    int64_t lk = locked();   /* v0.5: delivered -> release it from locked; refresh the T-low flag (the fee already hit T) */
    lk = lk > (int64_t)drops ? lk - (int64_t)drops : 0;
    set_locked(lk);
    t_flag(bal - lk - (int64_t)g0);
    accept(SBUF("SHEVR cbak: delivered, released from locked"), 0);
    return 0;
}
