/**
 * v6 (t2147, prep): DEGRADED RECOVERY (autonomy option 2). Everything of v5 unchanged. New install param DGR (48 bytes):
 *   LNS 32B lease hook namespace (sha256("sh-evr-lease"), liveness 'L''V'..ki written by lease v4) | LIV 4B live window s |
 *   DST 4B a roster key is DEAD after DST s without a valid lease signature | PRB 4B probation of a pending key s | RLD 4B min s between
 *   pending installs.  DGR absent = v5 behaviour.
 *   LIVE roster keys = 'K''k'..i with lease 'L''V'..i >= now - LIV. DEGRADED = LIVE < M.
 *   v7 (t2185, 2026-11-28): OP 'P' writes the latest backup CID into hook state key 'B''K'
 *     (ts 8 | sha256 32 | cid_len 1 | cid 36..64). Replay counter 'B''C'. Quorum = majority of current roster
 *     (same M as N). Bank v0.7.4 must pass OP 'P' (like N/X). Does not change roster keys, top-up, or degraded recovery.
 *   PENDING INSTALL (OP 'N' + NPD 1B = 1, NSL slot s 0..4, NKY 33B, NEP 4B = pending counter 'K''P'): only when DEGRADED, the slot key
 *     is DEAD (or empty), the slot has no live pending key (and an old one is >= LIV old), rate limit RLD ('K''u'); >= 1 valid signature
 *     over D = sha512h("SHEVR-PEND1" | pool | s | NKY | NEP) by a roster key (ki 0..4) or a pending key (ki 0x10+j).
 *     Writes 'K''q'..s key, 'K''r'..s time, P+1, u = now; epoch/M/N/'K''k' untouched (bank v0.6 does not see pending keys);
 *     1-drop signal to ALR "DEGRADED pending slot s" (captain sees it in Xaman and can cancel with X within PRB).
 *     Pending keys may sign lease v4 commands in degraded mode only.
 *   SELF-PROMOTION: OP 'N' slot s with NKY == pending key s, pending for >= PRB, pending key live, still DEGRADED, slot key dead:
 *     1 valid signature (the pending key itself, ki 0x10+s, or any roster key) is enough, RLT skipped; pending slot cleared.
 *   OP 'X' (captain multisig) also clears all pending keys.
 * v5 (t2067u/t2068u, prep): HOT STANDBY KEYS. Up to NS=2 standby node keys next to the 5 roster keys. Standby keys do NOT sign and do
 *   NOT change n/M (bank v0.6 and lease v2/v3 read only 'K''k'..i, unchanged). They are fully autonomous like roster nodes:
 *   STANDBY SET ("B" in messages) = OP 'N' with NSL 0x10+j (bank v0.6 passes only OP N/X untouched, so no new OP letter): NKY 33B key
 *          (absent = clear the slot), NEP 4B = standby counter 'K''C' (replay guard), S0..S4 >= M signatures of CURRENT roster keys over
 *          D = sha512h("SHEVR-STBY1" | pool(20) | NSL(1) = 0x10+j | NKY(33, zeros if clear) | NEP(4)).
 *          Rate limit: now - 'K''U' >= RLB (default 3600). Key must be well-formed, not a roster key, not the other standby key.
 *          State: 'K''s'..j -> 33B key, 'K''t'..j -> 4B ledger time of registration, 'K''C' counter+1, 'K''U' = now. Epoch/T/M/N untouched.
 *   OP 'N' PROMOTION: if NKY equals standby key j registered >= SBA seconds ago (default 3600), the RLT rate limit is skipped (instant
 *          replacement of a dead node); standby slot j is cleared. Any N/X that puts a standby key into the roster clears that standby slot.
 *   F top-up for standby: FSL = 0x10 + j (sender = the standby node wallet signed with standby key j); same FLO/FTG/FND/FGD/TLO caps,
 *          per-slot cap key 'K''F'..(0x10+j). DestinationTag slot bits = FSL (9 bits).
 *   Params added: RLB 4B, SBA 4B.  Everything else = v4.
 * SH+Evr roster hook (Xahau) — v4 (t2061: F SigningPubKey read with its VL prefix). v3 (t2014u, 2026-11-22: top-up sender = node wallet signed by its roster key; see fund()). v2 (t1967u, 2026-11-22) = v1 + AUTOMATIC NODE TOP-UP. v1 (t1943, 2026-11-21): Part of bank v0.6: keeps the cluster NODE ROSTER in hook state.
 * Installed on rshunt in slot 3 with HookNamespace = sha256("sh-evr-bank") (the bank hook's namespace), so bank v0.6 reads the
 * roster with plain state() and the lease hook v2 reads it with state_foreign(). It never touches the bank's own keys
 * (S/E/A/O/P/G); all roster keys start with 'K'. It holds no money logic and never rolls back a tx that is not a roster op.
 * (Kept out of the bank hook because bank v0.6 is at 63 785 of 65 535 GuardCheck instructions.)
 *
 * State (namespace sh-evr-bank):   'K''k'..i (i=0..4, K[31]=i) -> 33B node pubkey (ED.. ed25519 or 02/03 secp256k1)
 *   'K''M' -> threshold M (1B) = max(floor(n/2)+1, MNM), n = keys present   'K''N' -> n (1B)
 *   'K''E' -> roster epoch (4B BE, +1 per change)                          'K''T' -> ledger time of the last change (4B BE)
 *
 * Install params:  RLT 4B BE min seconds between two node rotations (default 86400 = 1 per 24 h)
 *   MNM 1B  minimum threshold (default 1)        ALR 20B signal destination (1-drop XAH payment with memo; absent = no signal)
 *   RSE 4B BE + RK0..RK4 33B: COLD SEED via SetHook params (2-of-3 multisigned SetHook). On the first run where RSE > stored epoch the
 *            roster is replaced by RK0..RK4 and epoch = RSE (no rate limit). Malformed seed = ignored (never blocks other txs).
 *
 * Invoke (Destination = pool):
 *   OP 'N' rotation, ANY sender: NSL 1B slot 0..4, NKY 33B new key (absent = remove the slot), NEP 4B = current epoch (replay guard),
 *          S0..S4 = keyIndex(1) + sig(64) over D = sha512h("SHEVR-ROSTER1" | pool(20) | NSL(1) | NKY(33, zeros if remove) | NEP(4)).
 *          Needs >= M distinct valid signatures of CURRENT roster keys, and now - last change >= RLT. One slot per op.
 *   OP 'X' cold overwrite: only a pool-originated MULTISIGNED Invoke (empty SigningPubKey => the account SignerList 2-of-3 signed).
 *          NK0..NK4 33B (absent = empty). No rate limit. A master-key or regular-key signed X is rejected.
 *   Both: no duplicate keys, n >= 1, M <= n; epoch + 1, last change = now, then a 1-drop signal to ALR:
 *          DestinationTag = (6<<29)|(op X ? 1<<28 : 0)|(n<<24)|(slot<<20)|(epoch & 0xFFFFF), memo "sh-evr/roster" text.
 *
 * v2 (t1967u) AUTOMATIC NODE TOP-UP: Invoke to the pool WITHOUT "OP" (bank v0.6 accepts "invoke without OP" untouched, lease v2 passes
 * without LOP) carrying FSL 1B = roster slot 0..4. v3: SENDER = the node wallet, SigningPubKey = the roster key of that slot; destination = sender,
 * so the money can only go to a CURRENT node. A key removed from the roster gets nothing; a new
 * key after rotation/X is funded on its first F (v3: its wallet must already exist and send the F itself; activate a new node wallet by a plain Payment). Amount = FTG - balance, only when balance < FLO
 * (missing account = 0 -> activation; must be >= FRS). Caps: per slot and UTC day FND (reset when the slot's key changes),
 * global per day FGD, and tech budget T = balance - locked - G must stay >= TLO after amount + fee. Never touches G or sessions.
 *   Params: FLO 8B low mark (default 3 XAH)  FTG 8B target (default 10 XAH)  FND 8B per node per day (default 35 XAH)
 *           FGD 8B all nodes per day (default 50 XAH)  TLO 8B T floor (default 300 XAH, = bank TLO)  FRS 8B min activation (default 1 XAH)
 *           FOF 1B = 1 disables top-ups.   State: 'K''F'..slot -> accid(20) day(4) sum(8)   'K''G' -> day(4) sum(8)
 * Emitted: Payment pool -> node, DestinationTag = (7<<29)|(slot<<20)|(epoch & 0xFFFFF), no memo.
 */
#include <stdint.h>
#include "hookapi.h"

#define AI inline __attribute__((always_inline))
#define SBUF2(p) (uint32_t)(p), 32
#define NK 5
#define NS 2   /* v5 standby slots */
#define PASS(m) accept(SBUF("ROSTER: " m), __LINE__)
#define REJ(m) rollback(SBUF("ROSTER: " m), __LINE__)

static AI uint32_t be32(const uint8_t* b) { return ((uint32_t)b[0] << 24) | ((uint32_t)b[1] << 16) | ((uint32_t)b[2] << 8) | (uint32_t)b[3]; }
static AI void wbe32(uint8_t* b, uint32_t v) { b[0] = v >> 24; b[1] = v >> 16; b[2] = v >> 8; b[3] = v; }
static AI void z32(uint8_t* k) { *(uint64_t*)(k) = 0; *(uint64_t*)(k + 8) = 0; *(uint64_t*)(k + 16) = 0; *(uint64_t*)(k + 24) = 0; }
static AI void cp20(uint8_t* d, const uint8_t* s) { *(uint64_t*)(d) = *(uint64_t*)(s); *(uint64_t*)(d + 8) = *(uint64_t*)(s + 8); *(uint32_t*)(d + 16) = *(uint32_t*)(s + 16); }
static AI void cp33(uint8_t* d, const uint8_t* s) { *(uint64_t*)(d) = *(uint64_t*)(s); *(uint64_t*)(d + 8) = *(uint64_t*)(s + 8); *(uint64_t*)(d + 16) = *(uint64_t*)(s + 16); *(uint64_t*)(d + 24) = *(uint64_t*)(s + 24); d[32] = s[32]; }
static AI void cp32(uint8_t* d, const uint8_t* s) { *(uint64_t*)(d) = *(uint64_t*)(s); *(uint64_t*)(d + 8) = *(uint64_t*)(s + 8); *(uint64_t*)(d + 16) = *(uint64_t*)(s + 16); *(uint64_t*)(d + 24) = *(uint64_t*)(s + 24); }
static AI void cp36(uint8_t* d, const uint8_t* s) { cp32(d, s); *(uint32_t*)(d + 32) = *(uint32_t*)(s + 32); }
static AI int eq33(const uint8_t* a, const uint8_t* b) {
    return *(uint64_t*)(a) == *(uint64_t*)(b) && *(uint64_t*)(a + 8) == *(uint64_t*)(b + 8) && *(uint64_t*)(a + 16) == *(uint64_t*)(b + 16) &&
           *(uint64_t*)(a + 24) == *(uint64_t*)(b + 24) && a[32] == b[32];
}
static AI uint64_t be64(const uint8_t* b) { return ((uint64_t)be32(b) << 32) | be32(b + 4); }
static AI void wbe64(uint8_t* b, uint64_t v) { wbe32(b, (uint32_t)(v >> 32)); wbe32(b + 4, (uint32_t)v); }
static AI int keyok(const uint8_t* k) { return k[0] == 0xEDU || k[0] == 0x02U || k[0] == 0x03U; }

static uint8_t POOL[20], K[32];
static AI uint8_t* rk(uint8_t sub, uint8_t i) { z32(K); K[0] = 'K'; K[1] = sub; K[31] = i; return K; }
static AI uint8_t* key_bk(void) { z32(K); K[0] = 'B'; K[1] = 'K'; return K; }
static AI uint8_t* key_bc(void) { z32(K); K[0] = 'B'; K[1] = 'C'; return K; }

static uint8_t CUR[NK * 33], NEW[NK * 33];
static uint8_t HAS[NK], NHAS[NK];
static uint8_t SB[NS * 33], SHAS[NS];
static uint32_t BAD, NN, DUP;
static uint8_t QK[NK * 33], QHAS[NK], LNS[32];
static uint32_t LIVK, QGOOD, QUSED;
/* v6: last valid lease-signature time of key index ki (lease v4 state 'L''V'..ki in namespace LNS) */
static AI uint32_t vtime(uint8_t ki) { uint8_t k[32], v[4]; z32(k); k[0] = 'L'; k[1] = 'V'; k[31] = ki;
    return state_foreign(SBUF(v), SBUF(k), SBUF(LNS), SBUF(POOL)) == 4 ? be32(v) : 0; }   /* loop accumulators kept in memory (GuardCheck wants the guard call first in every loop) */

/* emitted 1-drop Payment with DestinationTag + one memo (canonical field order) */
#define SP_ED   127
#define SP_MEMO (SP_ED + 138)
static uint8_t SP[SP_MEMO + 4 + 13 + 2 + 64 + 2 + 2] = {
/*   0 */ 0x12U, 0x00U, 0x00U,                        /* TransactionType = Payment */
/*   3 */ 0x22U, 0x80U, 0x00U, 0x00U, 0x00U,          /* Flags = tfCanonical */
/*   8 */ 0x24U, 0x00U, 0x00U, 0x00U, 0x00U,          /* Sequence = 0 */
/*  13 */ 0x2EU, 0x00U, 0x00U, 0x00U, 0x00U,          /* DestinationTag */
/*  18 */ 0x20U, 0x1AU, 0x00U, 0x00U, 0x00U, 0x00U,   /* FirstLedgerSequence */
/*  24 */ 0x20U, 0x1BU, 0x00U, 0x00U, 0x00U, 0x00U,   /* LastLedgerSequence */
/*  30 */ 0x61U, 0x40U, 0, 0, 0, 0, 0, 0, 0x01U,      /* Amount = 1 drop */
/*  39 */ 0x68U, 0x40U, 0,0,0,0,0,0,0,               /* Fee */
/*  48 */ 0x73U, 0x21U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
/*  83 */ 0x81U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   /* Account = pool */
/* 105 */ 0x83U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0    /* Destination = ALR */
};

#define PUTINT(buf, pos, v) { uint32_t _v = (v); uint8_t _t[10]; int _n = 0; \
    do { GUARD(10); _t[_n++] = '0' + (_v % 10); _v /= 10; } while (_v && _n < 10); \
    while (_n > 0) { GUARD(10); buf[pos++] = _t[--_n]; } }


/* ---------- v2: automatic node top-up ---------- */
#define XAHD 1000000ULL
static AI uint64_t pd(const char* nm, uint64_t def) { uint8_t b[8]; return hook_param(SBUF(b), (uint32_t)nm, 3) == 8 ? be64(b) : def; }
static AI uint64_t drops8(const uint8_t* a) { return ((uint64_t)(a[0] & 0x3FU) << 56) | ((uint64_t)a[1] << 48) | ((uint64_t)a[2] << 40) | ((uint64_t)a[3] << 32) |
    ((uint64_t)a[4] << 24) | ((uint64_t)a[5] << 16) | ((uint64_t)a[6] << 8) | (uint64_t)a[7]; }
/* native XAH balance of acc; returns 0 and *ex = 0 if the account does not exist */
static AI uint64_t xah_of(const uint8_t* acc, int* ex) {
    uint8_t kl[34], a[8];
    *ex = 0;
    if (util_keylet(SBUF(kl), KEYLET_ACCOUNT, (uint32_t)acc, 20, 0, 0, 0, 0) != 34) return 0;
    if (slot_set(SBUF(kl), 1) != 1) return 0;
    if (slot_subfield(1, sfBalance, 2) != 2 || slot(SBUF(a), 2) != 8 || (a[0] & 0x80U)) return 0;
    *ex = 1;
    return drops8(a);
}
static AI uint64_t gstate(uint8_t letter) { uint8_t k[32], v[8]; z32(k); k[0] = 'G'; k[31] = letter; return state(SBUF(v), SBUF(k)) == 8 ? be64(v) : 0; }

static AI void fund(uint8_t s, uint32_t now, uint32_t epoch) {
    uint8_t off[1] = { 0 };
    if (hook_param(SBUF(off), "FOF", 3) == 1 && off[0] == 1) REJ("F: node top-ups disabled (FOF)");
    const uint8_t* kp = 0;
    if (s < NK) { if (!HAS[s]) REJ("F: FSL is not a roster slot with a key"); kp = CUR + s * 33; }
    else if (s >= 0x10U && s < 0x10U + NS) { if (!SHAS[s - 0x10U]) REJ("F: FSL is not a standby slot with a key"); kp = SB + (s - 0x10U) * 33; }
    else REJ("F: FSL must be a roster slot 0..4 or a standby slot 0x10..0x11");
    /* v3 (t2014u): v2 called util_accid on the 33B pubkey, but util_accid parses an r-ADDRESS string -> always "F: util_accid".
     * Hooks have no sha256/ripemd160, so the account cannot be derived from the key. Instead the top-up Invoke must be SENT BY the
     * node wallet itself and signed with the roster key of slot s (SigningPubKey == key). Destination = that sender: the money can
     * still only go to an account controlled by a CURRENT roster key. Multisigned / other-key / foreign-sender Invokes get nothing. */
    /* v4 (t2061): xahaud otxn_field returns a Blob field WITH its 1-byte VL length prefix (only AccountID is stripped), so a 33-byte
     * SigningPubKey comes back as 34 bytes 0x21|key and v3's "== 33" check rejected every top-up. Accept the real 34-byte form
     * (and the bare 33-byte form some emulators return). */
    uint8_t to[20], spk[40];
    int64_t spl = otxn_field(SBUF(spk), sfSigningPubKey);
    int keymatch = (spl == 34 && spk[0] == 0x21U && eq33(spk + 1, kp)) || (spl == 33 && eq33(spk, kp));
    if (!keymatch) REJ("F: must be signed by the roster key of FSL (node's own wallet)");
    if (otxn_field(SBUF(to), sfAccount) != 20) REJ("F: sfAccount");
    if (BUFFER_EQUAL_20(to, POOL)) REJ("F: destination is the pool");
    uint64_t flo = pd("FLO", 3 * XAHD), ftg = pd("FTG", 10 * XAHD), fnd = pd("FND", 35 * XAHD), fgd = pd("FGD", 50 * XAHD);
    uint64_t tlo = pd("TLO", 300 * XAHD), frs = pd("FRS", 1 * XAHD);
    if (ftg <= flo || ftg > 1000 * XAHD) REJ("F: bad FLO/FTG params");
    int ex = 0;
    uint64_t bal = xah_of(to, &ex);
    if (ex && bal >= flo) REJ("F: node balance is not below FLO");
    uint64_t amt = ftg - bal;
    uint32_t day = now / 86400U;
    /* per slot / day, reset when the slot's key (account) changed */
    uint8_t pv[32], gv[12];
    uint64_t used = 0, gused = 0;
    if (state(SBUF(pv), SBUF2(rk('F', s))) == 32 && BUFFER_EQUAL_20(pv, to) && be32(pv + 20) == day) used = be64(pv + 24);
    if (state(SBUF(gv), SBUF2(rk('G', 0))) == 12 && be32(gv) == day) gused = be64(gv + 4);
    uint64_t left = fnd > used ? fnd - used : 0, gleft = fgd > gused ? fgd - gused : 0;
    if (left > gleft) left = gleft;
    if (amt > left) amt = left;
    if (amt == 0) REJ("F: daily top-up cap reached (FND per node / FGD all nodes)");
    if (!ex && amt < frs) REJ("F: new node account needs at least FRS to be created");
    /* build the payment */
    wbe32(SP + 14, (7U << 29) | ((uint32_t)(s & 0x1FFU) << 20) | (epoch & 0xFFFFFU));
    SP[31] = 0x40U | ((amt >> 56) & 0x3FU); SP[32] = amt >> 48; SP[33] = amt >> 40; SP[34] = amt >> 32; SP[35] = amt >> 24; SP[36] = amt >> 16; SP[37] = amt >> 8; SP[38] = amt;
    uint32_t fls = (uint32_t)ledger_seq() + 1;
    wbe32(SP + 20, fls); wbe32(SP + 26, fls + 4);
    cp20(SP + 85, POOL); cp20(SP + 107, to);
    etxn_reserve(1);
    if (etxn_details((uint32_t)(SP + SP_ED), 138U) != 138) REJ("etxn_details");
    int64_t fee = etxn_fee_base((uint32_t)SP, (uint32_t)SP_MEMO);
    if (fee <= 0) REJ("fee");
    uint64_t f = (uint64_t)fee;
    SP[40] = 0x40U | ((f >> 56) & 0x3FU); SP[41] = f >> 48; SP[42] = f >> 40; SP[43] = f >> 32; SP[44] = f >> 24; SP[45] = f >> 16; SP[46] = f >> 8; SP[47] = f;
    /* tech budget T = pool balance - locked - G must stay >= TLO */
    int pex = 0;
    uint64_t pbal = xah_of(POOL, &pex);
    uint64_t lockd = gstate('B'), g = gstate('G');
    if (!pex || pbal < lockd + g + tlo + amt + f) REJ("F: tech budget T would fall below TLO");
    /* state first (a failed write rolls back everything) */
    cp20(pv, to); wbe32(pv + 20, day); wbe64(pv + 24, used + amt);
    if (state_set(SBUF(pv), SBUF2(rk('F', s))) != 32) REJ("F: state (reserve?)");
    wbe32(gv, day); wbe64(gv + 4, gused + amt);
    if (state_set(SBUF(gv), SBUF2(rk('G', 0))) != 12) REJ("F: state");
    uint8_t h[32];
    if (emit(SBUF(h), (uint32_t)SP, (uint32_t)SP_MEMO) != 32) REJ("F: emit failed");
    PASS("F: node account topped up from T");
}

int64_t hook(uint32_t reserved) {
    (void)reserved;
    _g(1, 1);
    if (hook_account(SBUF(POOL)) != 20) REJ("hook_account");
    uint32_t now = (uint32_t)ledger_last_time();
    uint8_t eb[4];
    uint32_t epoch = state(SBUF(eb), SBUF2(rk('E', 0))) == 4 ? be32(eb) : 0;

    /* current roster */
    uint32_t n = 0;
    for (int i = 0; GUARD(NK), i < NK; ++i) {
        HAS[i] = state(CUR + i * 33, 33, SBUF2(rk('k', (uint8_t)i))) == 33;
        n += HAS[i];
    }
    for (int j = 0; GUARD(NS), j < NS; ++j) SHAS[j] = state(SB + j * 33, 33, SBUF2(rk('s', (uint8_t)j))) == 33;

    int64_t tt = otxn_type();
    uint8_t from[20], dst[20], op[1] = { 0 };
    int mine = 0;
    if (tt == ttINVOKE && otxn_field(SBUF(from), sfAccount) == 20 && otxn_field(SBUF(dst), sfDestination) == 20 &&
        BUFFER_EQUAL_20(dst, POOL) && otxn_param(SBUF(op), "OP", 2) == 1 && (op[0] == 'N' || op[0] == 'X' || op[0] == 'P')) mine = 1;

    /* ---- build the NEW roster (cold seed from params, cold X, or rotation N) ---- */
    uint8_t rse[4];
    uint32_t seed = (!mine && hook_param(SBUF(rse), "RSE", 3) == 4 && be32(rse) > epoch) ? be32(rse) : 0;
    if (!mine && !seed) {
        uint8_t fsl[1], o2[1];
        if (tt == ttINVOKE && otxn_field(SBUF(dst), sfDestination) == 20 && BUFFER_EQUAL_20(dst, POOL) &&
            otxn_param(SBUF(o2), "OP", 2) == DOESNT_EXIST && otxn_param(SBUF(fsl), "FSL", 3) == 1) fund(fsl[0], now, epoch);
        PASS("not a roster op, pass");
    }

    /* ---- v7 (t2185): OP 'P' backup CID. State 'B''K' = ts(8)|sha256(32)|cid(36). Counter 'B''C'. CID is raw CIDv1 sha256 (36 B). ---- */
    if (mine && op[0] == 'P') {
        if (n == 0) REJ("BK: no roster yet");
        uint8_t sh[32], cid[36], ep[4], cb[4], cur[80];
        if (otxn_param(SBUF(sh), "SHA", 3) != 32) REJ("BK: SHA must be 32 bytes");
        if (otxn_param(SBUF(cid), "CID", 3) != 36) REJ("BK: CID must be 36 bytes (CIDv1 sha256)");
        uint32_t cnt = state(SBUF(cb), SBUF2(key_bc())) == 4 ? be32(cb) : 0;
        if (otxn_param(SBUF(ep), "NEP", 3) != 4 || be32(ep) != cnt) REJ("BK: NEP must equal the backup counter");
        uint8_t msg[10 + 20 + 32 + 36 + 4], d[32];
        { const char* pre = "SHEVR-BKP1"; for (int i = 0; GUARD(10), i < 10; ++i) msg[i] = pre[i]; }
        cp20(msg + 10, POOL); cp32(msg + 30, sh); cp36(msg + 62, cid); wbe32(msg + 98, cnt);
        if (util_sha512h(SBUF(d), SBUF(msg)) != 32) REJ("hash");
        uint8_t mb[1] = { 0 };
        state(SBUF(mb), SBUF2(rk('M', 0)));
        uint32_t m = n / 2 + 1;
        if (mb[0] > m) m = mb[0];
        uint32_t used = 0, good = 0;
        uint8_t sn[2] = { 'S', '0' }, sig[65];
        for (int i = 0; GUARD(NK), i < NK; ++i) {
            sn[1] = '0' + i;
            if (otxn_param(SBUF(sig), SBUF(sn)) != 65) continue;
            uint8_t ki = sig[0];
            if (ki >= NK || (used & (1U << ki)) || !HAS[ki]) REJ("BK: duplicate/unknown key index");
            used |= 1U << ki;
            if (util_verify(SBUF(d), (uint32_t)(sig + 1), 64, CUR + ki * 33, 33) != 1) REJ("BK: bad signature");
            good++;
        }
        if (good < m) REJ("BK: not enough signatures of current nodes (majority)");
        int64_t hl = state(SBUF(cur), SBUF2(key_bk()));
        if (hl == 76) {
            int same = 1;
            for (int i = 0; GUARD(32), i < 32; ++i) if (cur[8 + i] != sh[i]) same = 0;
            for (int i = 0; GUARD(36), i < 36; ++i) if (cur[40 + i] != cid[i]) same = 0;
            if (same) PASS("BK: unchanged");
        }
        uint8_t rec[76];
        wbe32(rec, 0); wbe32(rec + 4, now);
        cp32(rec + 8, sh); cp36(rec + 40, cid);
        if (state_set(SBUF(rec), SBUF2(key_bk())) != 76) REJ("BK: state (reserve?)");
        wbe32(cb, cnt + 1);
        if (state_set(SBUF(cb), SBUF2(key_bc())) != 4) REJ("BK: state C");
        PASS("BK: CID recorded");
    }

    /* ---- v5: OP 'B' standby key set/clear (majority of the current roster) ---- */
    uint8_t bs[1];
    if (mine && op[0] == 'N' && otxn_param(SBUF(bs), "NSL", 3) == 1 && bs[0] >= 0x10U) {
        if (n == 0) REJ("B: no roster yet");
        if (bs[0] >= 0x10U + NS) REJ("B: NSL standby slot 0x10..0x11");
        bs[0] -= 0x10U;
        uint8_t bep[4], bk[33], cb[4], ub[4];
        uint32_t cnt = state(SBUF(cb), SBUF2(rk('C', 0))) == 4 ? be32(cb) : 0;
        if (otxn_param(SBUF(bep), "NEP", 3) != 4 || be32(bep) != cnt) REJ("B: NEP must equal the standby counter");
        uint32_t rlb = 3600;
        { uint8_t r[4]; if (hook_param(SBUF(r), "RLB", 3) == 4) rlb = be32(r); }
        if (state(SBUF(ub), SBUF2(rk('U', 0))) == 4 && now - be32(ub) < rlb) REJ("B: rate limit, one standby change per RLB");
        z32(bk); bk[32] = 0;
        int64_t bl = otxn_param(SBUF(bk), "NKY", 3);
        if (bl != 33 && bl != DOESNT_EXIST) REJ("B: NKY must be 33 bytes");
        if (bl == 33) {
            if (!keyok(bk)) REJ("B: NKY key type");
            for (int i = 0; GUARD(NK), i < NK; ++i) if (HAS[i] && eq33(bk, CUR + i * 33)) REJ("B: key is already a roster key");
            for (int j = 0; GUARD(NS), j < NS; ++j) if (SHAS[j] && eq33(bk, SB + j * 33)) REJ("B: key is already a standby key");
        } else if (!SHAS[bs[0]]) REJ("B: clearing an empty standby slot");
        uint8_t msg[11 + 20 + 1 + 33 + 4], d[32];
        const char* pre = "SHEVR-STBY1";
        for (int i = 0; GUARD(11), i < 11; ++i) msg[i] = pre[i];
        cp20(msg + 11, POOL); msg[31] = 0x10U + bs[0]; cp33(msg + 32, bk); wbe32(msg + 65, cnt);
        if (util_sha512h(SBUF(d), SBUF(msg)) != 32) REJ("hash");
        uint8_t mb[1] = { 0 };
        state(SBUF(mb), SBUF2(rk('M', 0)));
        uint32_t m = n / 2 + 1;
        if (mb[0] > m) m = mb[0];
        uint32_t used = 0, good = 0;
        uint8_t sn[2] = { 'S', '0' }, sig[65];
        for (int i = 0; GUARD(NK), i < NK; ++i) {
            sn[1] = '0' + i;
            if (otxn_param(SBUF(sig), SBUF(sn)) != 65) continue;
            uint8_t ki = sig[0];
            if (ki >= NK || (used & (1U << ki)) || !HAS[ki]) REJ("B: duplicate/unknown key index");
            used |= 1U << ki;
            if (util_verify(SBUF(d), (uint32_t)(sig + 1), 64, CUR + ki * 33, 33) != 1) REJ("B: bad signature");
            good++;
        }
        if (good < m) REJ("B: not enough signatures of current nodes (majority)");
        if (bl == 33) {
            if (state_set(bk, 33, SBUF2(rk('s', bs[0]))) != 33) REJ("B: state (reserve?)");
            wbe32(ub, now); if (state_set(SBUF(ub), SBUF2(rk('t', bs[0]))) != 4) REJ("B: state t");
        } else { state_set(0, 0, SBUF2(rk('s', bs[0]))); state_set(0, 0, SBUF2(rk('t', bs[0]))); }
        wbe32(cb, cnt + 1); if (state_set(SBUF(cb), SBUF2(rk('C', 0))) != 4) REJ("B: state C");
        wbe32(ub, now); if (state_set(SBUF(ub), SBUF2(rk('U', 0))) != 4) REJ("B: state U");
        if (bl == 33) PASS("B: standby key set (majority of current nodes)");
        PASS("B: standby key cleared (majority of current nodes)");
    }

    /* ---- v6 (t2147): degraded pending keys ---- */
    uint8_t dgr[48], npd[1] = { 0 };
    int dgon = hook_param(SBUF(dgr), "DGR", 3) == 48;
    uint32_t liv = 0, dsec = 0, prb = 0, rld = 0, mcur = n / 2 + 1;
    { uint8_t mb[1] = { 0 }; state(SBUF(mb), SBUF2(rk('M', 0))); if (mb[0] > mcur) mcur = mb[0]; }
    for (int j = 0; GUARD(NK), j < NK; ++j) QHAS[j] = state(QK + j * 33, 33, SBUF2(rk('q', (uint8_t)j))) == 33;
    LIVK = 0;
    if (dgon) {
        for (int i = 0; GUARD(32), i < 32; ++i) LNS[i] = dgr[i];
        liv = be32(dgr + 32); dsec = be32(dgr + 36); prb = be32(dgr + 40); rld = be32(dgr + 44);
        for (int i = 0; GUARD(NK), i < NK; ++i) if (HAS[i] && vtime((uint8_t)i) + liv >= now) LIVK++;
    }
    if (mine && op[0] == 'X') for (int j = 0; GUARD(NK), j < NK; ++j) { state_set(0, 0, SBUF2(rk('q', (uint8_t)j))); state_set(0, 0, SBUF2(rk('r', (uint8_t)j))); }
    otxn_param(SBUF(npd), "NPD", 3);
    if (mine && op[0] == 'N' && npd[0] == 1) {
        if (!dgon) REJ("P: degraded recovery off (no DGR param)");
        if (n == 0) REJ("P: no roster yet");
        if (LIVK >= mcur) REJ("P: quorum is live (use normal N)");
        uint8_t ps[1], pep[4], pk[33], cb[4], ub[4];
        if (otxn_param(SBUF(ps), "NSL", 3) != 1 || ps[0] >= NK) REJ("P: NSL slot 0..4");
        uint8_t s = ps[0];
        if (HAS[s] && vtime(s) + dsec >= now) REJ("P: slot key is not dead long enough (DST)");
        if (QHAS[s]) {
            uint8_t rb[4];
            if (vtime(0x10U + s) + liv >= now) REJ("P: the pending key of this slot is alive");
            if (state(SBUF(rb), SBUF2(rk('r', s))) == 4 && be32(rb) + liv >= now) REJ("P: the pending key of this slot is too young to replace");
        }
        uint32_t cnt = state(SBUF(cb), SBUF2(rk('P', 0))) == 4 ? be32(cb) : 0;
        if (otxn_param(SBUF(pep), "NEP", 3) != 4 || be32(pep) != cnt) REJ("P: NEP must equal the pending counter");
        if (state(SBUF(ub), SBUF2(rk('u', 0))) == 4 && be32(ub) + rld > now) REJ("P: rate limit, one pending key per RLD");
        if (otxn_param(SBUF(pk), "NKY", 3) != 33 || !keyok(pk)) REJ("P: NKY 33-byte key required");
        for (int i = 0; GUARD(NK), i < NK; ++i) if ((HAS[i] && eq33(pk, CUR + i * 33)) || (QHAS[i] && eq33(pk, QK + i * 33))) REJ("P: key already roster/pending");
        for (int j = 0; GUARD(NS), j < NS; ++j) if (SHAS[j] && eq33(pk, SB + j * 33)) REJ("P: key is a standby key");
        uint8_t msg[11 + 20 + 1 + 33 + 4], d[32];
        { const char* pre = "SHEVR-PEND1"; for (int i = 0; GUARD(11), i < 11; ++i) msg[i] = pre[i]; }
        cp20(msg + 11, POOL); msg[31] = s; cp33(msg + 32, pk); wbe32(msg + 65, cnt);
        if (util_sha512h(SBUF(d), SBUF(msg)) != 32) REJ("hash");
        QGOOD = 0; QUSED = 0;
        uint8_t sn[2] = { 'S', '0' }, sig[65];
        for (int i = 0; GUARD(NK), i < NK; ++i) {
            sn[1] = '0' + i;
            if (otxn_param(SBUF(sig), SBUF(sn)) != 65) continue;
            uint8_t ki = sig[0]; const uint8_t* kp = 0; uint32_t bit = 0;
            if (ki < NK && HAS[ki]) { kp = CUR + ki * 33; bit = 1U << ki; }
            else if (ki >= 0x10U && ki < 0x10U + NK && QHAS[ki - 0x10U]) { kp = QK + (ki - 0x10U) * 33; bit = 1U << (ki - 0x10U + 8); }
            else REJ("P: unknown key index");
            if (QUSED & bit) REJ("P: duplicate key index");
            QUSED |= bit;
            if (util_verify(SBUF(d), (uint32_t)(sig + 1), 64, (uint32_t)kp, 33) != 1) REJ("P: bad signature");
            QGOOD++;
        }
        if (QGOOD < 1) REJ("P: one valid node signature required");
        if (state_set(SBUF(pk), SBUF2(rk('q', s))) != 33) REJ("P: state (reserve?)");
        wbe32(ub, now); if (state_set(SBUF(ub), SBUF2(rk('r', s))) != 4) REJ("P: state r");
        if (state_set(SBUF(ub), SBUF2(rk('u', 0))) != 4) REJ("P: state u");
        wbe32(cb, cnt + 1); if (state_set(SBUF(cb), SBUF2(rk('P', 0))) != 4) REJ("P: state P");
        uint8_t alr[20];
        if (hook_param(SBUF(alr), "ALR", 3) == 20) {
            wbe32(SP + 14, (6U << 29) | (1U << 27) | ((uint32_t)s << 20) | ((cnt + 1) & 0xFFFFFU));
            uint32_t fls = (uint32_t)ledger_seq() + 1;
            wbe32(SP + 20, fls); wbe32(SP + 26, fls + 4);
            cp20(SP + 85, POOL); cp20(SP + 107, alr);
            uint8_t* p = SP + SP_MEMO;
            p[0] = 0xF9U; p[1] = 0xEAU; p[2] = 0x7CU; p[3] = 13;
            { const char* mt = "sh-evr/roster"; for (int i = 0; GUARD(13), i < 13; ++i) p[4 + i] = mt[i]; }
            uint8_t* md = p + 4 + 13 + 2;
            int pos = 0;
            { const char* t1 = "DEGRADED pending slot "; for (int i = 0; GUARD(22), i < 22; ++i) md[pos++] = t1[i]; }
            md[pos++] = '0' + s;
            p[17] = 0x7DU; p[18] = (uint8_t)pos;
            md[pos] = 0xE1U; md[pos + 1] = 0xF1U;
            uint32_t len = (uint32_t)(SP_MEMO + 4 + 13 + 2 + pos + 2);
            etxn_reserve(1);
            if (etxn_details((uint32_t)(SP + SP_ED), 138U) != 138) REJ("etxn_details");
            int64_t fee = etxn_fee_base((uint32_t)SP, len);
            if (fee <= 0) REJ("fee");
            uint64_t f = (uint64_t)fee;
            SP[40] = 0x40U | ((f >> 56) & 0x3FU); SP[41] = f >> 48; SP[42] = f >> 40; SP[43] = f >> 32; SP[44] = f >> 24; SP[45] = f >> 16; SP[46] = f >> 8; SP[47] = f;
            uint8_t h[32];
            if (emit(SBUF(h), (uint32_t)SP, len) != 32) REJ("emit signal failed");
        }
        PASS("P: DEGRADED pending key installed (probation PRB, captain can cancel with X)");
    }

    uint8_t slot = 0xFF;
    uint8_t nk[33], pn[3] = { 'N', 'K', '0' };
    BAD = 0;
    if (seed || op[0] == 'X') {
        if (op[0] == 'X') {
            uint8_t spk[40];
            int64_t spl = otxn_field(SBUF(spk), sfSigningPubKey);
            if (!BUFFER_EQUAL_20(from, POOL)) REJ("X: only the pool account itself (multisigned)");
            if (!(spl == 0 || (spl == 1 && spk[0] == 0))) REJ("X: must be multisigned (account SignerList), master/regular key refused");
        }
        if (seed) pn[0] = 'R';
        for (int i = 0; GUARD(NK), i < NK; ++i) {
            pn[2] = '0' + i;
            int64_t l = seed ? hook_param(NEW + i * 33, 33, SBUF(pn)) : otxn_param(NEW + i * 33, 33, SBUF(pn));
            NHAS[i] = l == 33;
            if (l != 33 && l != DOESNT_EXIST) BAD = 1;
            if (NHAS[i] && !keyok(NEW + i * 33)) BAD = 1;
        }
        if (seed && BAD) PASS("seed params malformed, ignored");
        if (BAD) REJ("X: bad NKx key");
    } else {
        /* rotation N */
        if (n == 0) REJ("N: no roster yet (cold seed or X first)");
        uint8_t sb[1], ep[4];
        if (otxn_param(SBUF(sb), "NSL", 3) != 1 || sb[0] >= NK) REJ("N: NSL slot 0..4");
        slot = sb[0];
        if (otxn_param(SBUF(ep), "NEP", 3) != 4 || be32(ep) != epoch) REJ("N: NEP must equal the current epoch");
        uint8_t lt[4];
        uint32_t rlt = 86400;
        { uint8_t r[4]; if (hook_param(SBUF(r), "RLT", 3) == 4) rlt = be32(r); }
        z32(nk); nk[32] = 0;
        int64_t kl = otxn_param(SBUF(nk), "NKY", 3);
        /* v5: promotion of a standby key registered >= SBA ago skips RLT */
        uint32_t sba = 3600;
        { uint8_t r[4]; if (hook_param(SBUF(r), "SBA", 3) == 4) sba = be32(r); }
        uint32_t promo = 0;
        if (kl == 33) for (int j = 0; GUARD(NS), j < NS; ++j) {
            uint8_t tb[4];
            if (SHAS[j] && eq33(nk, SB + j * 33) && state(SBUF(tb), SBUF2(rk('t', (uint8_t)j))) == 4 && now - be32(tb) >= sba) promo = 1;
        }
        /* v6: self-promotion of a pending key after probation while still degraded */
        uint32_t qpro = 0;
        if (dgon && kl == 33 && QHAS[slot] && eq33(nk, QK + slot * 33) && LIVK < mcur && (!HAS[slot] || vtime(slot) + dsec < now) &&
            vtime(0x10U + slot) + liv >= now) { uint8_t rb[4]; if (state(SBUF(rb), SBUF2(rk('r', slot))) == 4 && be32(rb) + prb <= now) qpro = 1; }
        if (qpro) promo = 1;
        if (!promo && state(SBUF(lt), SBUF2(rk('T', 0))) == 4 && now - be32(lt) < rlt) REJ("N: rate limit, one node change per RLT (24 h)");
        if (kl != 33 && kl != DOESNT_EXIST) REJ("N: NKY must be 33 bytes");
        if (kl == 33 && !keyok(nk)) REJ("N: NKY key type");
        if (kl != 33 && !HAS[slot]) REJ("N: removing an empty slot");
        if (kl == 33 && HAS[slot] && eq33(nk, CUR + slot * 33)) REJ("N: same key");
        /* message + current-roster majority */
        uint8_t msg[13 + 20 + 1 + 33 + 4], d[32];
        const char* pre = "SHEVR-ROSTER1";
        for (int i = 0; GUARD(13), i < 13; ++i) msg[i] = pre[i];
        cp20(msg + 13, POOL); msg[33] = slot; cp33(msg + 34, nk); wbe32(msg + 67, epoch);
        if (util_sha512h(SBUF(d), SBUF(msg)) != 32) REJ("hash");
        uint8_t mb[1] = { 0 };
        state(SBUF(mb), SBUF2(rk('M', 0)));
        uint32_t m = n / 2 + 1;
        if (mb[0] > m) m = mb[0];
        uint32_t used = 0, good = 0;
        uint8_t sn[2] = { 'S', '0' }, sig[65];
        for (int i = 0; GUARD(NK), i < NK; ++i) {
            sn[1] = '0' + i;
            if (otxn_param(SBUF(sig), SBUF(sn)) != 65) continue;
            uint8_t ki = sig[0];
            const uint8_t* kp = 0; uint32_t bit = 0;
            if (ki < NK && HAS[ki]) { kp = CUR + ki * 33; bit = 1U << ki; }
            else if (qpro && ki == 0x10U + slot) { kp = QK + slot * 33; bit = 1U << 8; }
            else REJ("N: duplicate/unknown key index");
            if (used & bit) REJ("N: duplicate/unknown key index");
            used |= bit;
            if (util_verify(SBUF(d), (uint32_t)(sig + 1), 64, (uint32_t)kp, 33) != 1) REJ("N: bad signature");
            good++;
        }
        if (qpro) m = 1;
        if (good < m) REJ("N: not enough signatures of current nodes (majority)");
        if (qpro) { state_set(0, 0, SBUF2(rk('q', slot))); state_set(0, 0, SBUF2(rk('r', slot))); }
        for (int i = 0; GUARD(NK), i < NK; ++i) { NHAS[i] = HAS[i]; cp33(NEW + i * 33, CUR + i * 33); }
        NHAS[slot] = kl == 33;
        if (kl == 33) cp33(NEW + slot * 33, nk);
    }

    /* ---- validate the new roster: n >= 1, no duplicates, M <= n ---- */
    NN = 0; DUP = 0;
    for (int k = 0; GUARD(NK * NK), k < NK * NK; ++k) {
        int i = k / NK, j = k % NK;
        if (j == 0) NN += NHAS[i];
        if (j > i && NHAS[i] && NHAS[j] && eq33(NEW + i * 33, NEW + j * 33)) DUP = 1;
    }
    uint32_t nn = NN, dup = DUP;
    uint8_t mnm[1] = { 1 };
    hook_param(SBUF(mnm), "MNM", 3);
    uint32_t nm = nn / 2 + 1;
    if (mnm[0] > nm) nm = mnm[0];
    if (nn == 0 || dup || nm > nn) { if (seed) PASS("seed roster invalid, ignored"); REJ("new roster invalid (empty, duplicate key, or M > n)"); }

    /* ---- write ---- */
    for (int i = 0; GUARD(NK), i < NK; ++i) {
        if (NHAS[i]) { if (state_set(NEW + i * 33, 33, SBUF2(rk('k', (uint8_t)i))) != 33) REJ("state key (reserve?)"); }
        else state_set(0, 0, SBUF2(rk('k', (uint8_t)i)));
    }
    /* v5: a standby key that became a roster key leaves the standby list */
    for (int k = 0; GUARD(NK * NS), k < NK * NS; ++k) {
        int i = k / NS, j = k % NS;
        if (NHAS[i] && SHAS[j] && eq33(NEW + i * 33, SB + j * 33)) { state_set(0, 0, SBUF2(rk('s', (uint8_t)j))); state_set(0, 0, SBUF2(rk('t', (uint8_t)j))); SHAS[j] = 0; }
    }
    uint32_t ne = seed ? seed : epoch + 1;
    uint8_t b1[1], b4[4];
    b1[0] = (uint8_t)nm; if (state_set(SBUF(b1), SBUF2(rk('M', 0))) != 1) REJ("state M");
    b1[0] = (uint8_t)nn; if (state_set(SBUF(b1), SBUF2(rk('N', 0))) != 1) REJ("state N");
    wbe32(b4, ne); if (state_set(SBUF(b4), SBUF2(rk('E', 0))) != 4) REJ("state E");
    wbe32(b4, now); if (state_set(SBUF(b4), SBUF2(rk('T', 0))) != 4) REJ("state T");
    if (seed) PASS("cold seed from SetHook params applied");

    /* ---- signal: 1-drop payment to ALR with tag + memo ---- */
    uint8_t alr[20];
    if (hook_param(SBUF(alr), "ALR", 3) == 20) {
        uint32_t tg = (6U << 29) | (op[0] == 'X' ? (1U << 28) : 0) | ((nn & 7U) << 24) | ((uint32_t)(slot & 0xFU) << 20) | (ne & 0xFFFFFU);
        wbe32(SP + 14, tg);
        uint32_t fls = (uint32_t)ledger_seq() + 1;
        wbe32(SP + 20, fls); wbe32(SP + 26, fls + 4);
        cp20(SP + 85, POOL); cp20(SP + 107, alr);
        uint8_t* p = SP + SP_MEMO;
        p[0] = 0xF9U; p[1] = 0xEAU; p[2] = 0x7CU; p[3] = 13;
        const char* mt = "sh-evr/roster";
        for (int i = 0; GUARD(13), i < 13; ++i) p[4 + i] = mt[i];
        uint8_t* md = p + 4 + 13 + 2;
        int pos = 0;
        const char* t1 = op[0] == 'X' ? "cold overwrite" : (NHAS[slot] ? (HAS[slot] ? "swap slot " : "add slot ") : "remove slot ");
        for (int i = 0; GUARD(16), i < 16 && t1[i]; ++i) md[pos++] = t1[i];
        if (op[0] != 'X') md[pos++] = '0' + slot;
        const char* t2 = " epoch ";
        for (int i = 0; GUARD(7), i < 7; ++i) md[pos++] = t2[i];
        PUTINT(md, pos, ne);
        md[pos++] = ' '; md[pos++] = 'n'; md[pos++] = '='; md[pos++] = '0' + nn;
        md[pos++] = ' '; md[pos++] = 'M'; md[pos++] = '='; md[pos++] = '0' + nm;
        p[17] = 0x7DU; p[18] = (uint8_t)pos;
        md[pos] = 0xE1U; md[pos + 1] = 0xF1U;
        uint32_t len = (uint32_t)(SP_MEMO + 4 + 13 + 2 + pos + 2);
        etxn_reserve(1);
        if (etxn_details((uint32_t)(SP + SP_ED), 138U) != 138) REJ("etxn_details");
        int64_t fee = etxn_fee_base((uint32_t)SP, len);
        if (fee <= 0) REJ("fee");
        uint64_t f = (uint64_t)fee;
        SP[40] = 0x40U | ((f >> 56) & 0x3FU); SP[41] = f >> 48; SP[42] = f >> 40; SP[43] = f >> 32; SP[44] = f >> 24; SP[45] = f >> 16; SP[46] = f >> 8; SP[47] = f;
        uint8_t h[32];
        if (emit(SBUF(h), (uint32_t)SP, len) != 32) REJ("emit signal failed");
    }
    if (op[0] == 'X') PASS("cold overwrite applied (multisig)");
    PASS("node rotation applied (majority of current nodes)");
    return 0;
}

int64_t cbak(uint32_t what) { _g(1, 1); (void)what; accept(SBUF("ROSTER v2 cbak"), 0); return 0; }
