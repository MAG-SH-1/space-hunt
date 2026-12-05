/**
 * v5q (t2390, captain decisions 03.12 09:44 + 09:54 Kyiv): RESTORER op Q folded into lease v5 (NL 9). All v5 behaviour unchanged.
 *   Q config = optional tail of install param DGP (Xahau max 16 params, lease already uses 16):
 *     DGP = LIV(4) DDC(8) DAQ(1)  [ | QAC(20) QTD(4) QBK(4) QWT(4) QXP(4) QCD(4) QCS(4) QRC(8) QMC(8) QRN(1) | host whitelist n*20 (n 0..9) ]
 *     QAC captain account (only sender of Q1/Q2)   QTD T_dead s   QBK BK-fresh s   QWT Q1->Q2 wait s   QXP Q1 lifetime s
 *     QCD cooldown s   QCS cooldown after a successful run s   QRC micro-EVR per run   QMC micro-EVR per 30-day bucket   QRN acquires per run
 *     No Q block = op Q disabled (rollback). Empty whitelist = the registry rules of A are the whitelist (registry, heartbeat, version, MRP, PPC, CPC).
 *   Invoke LOP 'Q', QOP:
 *     '1' (captain) request: refused if a roster signer / pending key is alive ('L''V' newer than QTD), a node-quorum lease op ('L''Q') or a
 *         roster change ('K''T','K''U','K''r'..i in BNS) is newer than QTD, BK ('B''K' in BNS) younger than QBK, a request is pending,
 *         or cooldown (QCD, QCS after success) from the last Q1 has not passed. Writes 'Q''P' = t1|epoch, 'Q''L' = t1|0.
 *     '2' (captain) execute: same liveness refusals + Q1 pending, QWT <= now-t1 <= QXP; then exactly the v5 'A' acquire path WITHOUT node
 *         signatures (memo, HST, LTK, LXP as A), host in whitelist if set, QRN/QRC per run, QMC per 30 days, DCP, MXN, CPC, XMN all apply.
 *         First Q2 of a run bumps the epoch 'Q''E' (split-brain fence for nodes). Q never emits anything but the acquire URITokenBuy.
 *     'C' (any sender) cancel a pending Q1: >= M roster signatures over sha512h("SHEVR-LEASEQC" | pool | t1).
 *   v5q also writes 'L''Q' = ledger time after every node-signed A/E (normal or degraded).
 */
/**
 * v4 (t2147, prep): DEGRADED MODE (autonomy option 2). Normal authority unchanged (>= M signatures of roster keys 'K''k'..i).
 *   LIVENESS: every valid signer of an A/E command gets 'L''V'..ki = ledger time (ki 0..4 roster key, 0x10..0x14 pending key 'K''q'..j
 *   written by roster v6). A roster key is LIVE when its 'L''V' is not older than LIV seconds.
 *   DEGRADED = fewer than M roster keys are live (counted BEFORE this tx) AND v4 has seen signed ops for >= LIV ('L''G' first-seen).
 *   Then ONE valid signature (roster key or pending key) is enough for A/E, under extra caps from install param DGP
 *   (13 bytes: LIV 4B BE seconds | DDC 8B BE micro-EVR per UTC day for degraded A+E | DAQ 1B degraded acquires per UTC day).
 *   All v3 checks stay (registry, PPC, DCP, MXN, CPC, AHD, MXM, XMN, CXP, host-per-row). DGP absent = degraded mode OFF (= v3).
 *   State: 'L''V'..ki 4B time   'L''G' 4B first signed op   'L''d' day(4) sum(8) acq(1).  Lease hook never touches bank money keys.
 *   Signature index: S0..S4 = keyIndex(1) + sig(64); keyIndex 0..4 roster, 0x10+j pending (only counts in degraded mode).
 * v3 (t2067u, prep): HOT STANDBY. Lease table grows 5 -> 7 rows (NL), MXN default 5, max 7 (the extra 2 = pre-leased standby nodes).
 *   Nothing else changed: same namespace, same state keys ('L''S'..5/6 are new rows), same signatures (roster S0..S4), same caps.
 * SH+Evr lease hook (Xahau) — v2 (t1943, 2026-11-21). Upgrade of lease v0.2 (E58B2125…) in rshunt slot 1, same namespace sha256("sh-evr-lease").
 * Buys (acquires) and extends Evernode leases from the bank account in EVR, ONLY on a command signed by a MAJORITY of the cluster node
 * roster (read from the bank namespace BNS with state_foreign: 'K''k'..i keys, 'K''M' threshold — written by roster-hook-v1).
 * There is no fixed host whitelist any more: a host must pass on-chain checks against the Evernode registry state.
 *
 * Install params (HookParameters; change only by a 2-of-3 multisigned SetHook):
 *   EVI 20B EVR issuer (required)   CUR 20B currency (default "EVR")   BNS 32B bank namespace (roster + locked; required for A/E)
 *   GOV 20B Evernode governor account (registry state owner)  GNS 32B its hook namespace (required for A/E)
 *   PPC 8B BE hard cap per moment, micro-EVR (offer price and registry lease amount must be <= PPC)
 *   DCP 8B BE daily cap (UTC day of ledger time), micro-EVR         MXN 1B max simultaneous leases (default 5, max 9 = NL)
 *   HBW 4B BE max heartbeat age, seconds (default 7200)             MVR 3B min host version (default 1.0.0)
 *   MRP 1B min host reputation (default 200)                        CPC 1B max active leases per country (0/absent = off)
 *   CXP 4B BE max command lifetime, seconds (default 900): the signed LXP must be in (now, now + CXP]
 *   MXM 1B max moments per extend (default 1)  MSZ 4B BE moment seconds (default 3600)  AHD 4B BE max prepaid-ahead seconds (default 7200)
 *   Balance watch, unchanged from v0.2: LOW TOP ALR ALI XLW XTP XMN HRT (see v0.2 README).
 *
 * Invoke (Destination = this account, any sender; authority = node signatures S0..S4 = keyIndex(1) + sig(64)):
 *   LOP 'A' acquire: HST 20B host, LTK 32B lease offer URIToken ID, LXP 4B BE expiry (ledger time).
 *           The Invoke's own Memos must be exactly the Evernode acquire memo (MemoType "evnAcquireLease", data = requirement,
 *           encrypted to the host's MessageKey). The memo is copied verbatim into the emitted URITokenBuy, so the signature covers it:
 *           D = sha512h("SHEVR-LEASE1" | pool(20) | 'A' | HST(20) | LTK(32) | LXP(4) | sha512h(Memos)(32))
 *   LOP 'E' extend:  LID 32B (a lease in our lease table), MOM 1B, LXP 4B BE.
 *           D = sha512h("SHEVR-LEASE1" | pool(20) | 'E' | LID(32) | MOM(1) | LXP(4) | prepaid-until(4))   (prepaid-until = replay guard)
 *   LOP 'W' watch only.  No LOP: watch + pass (bank ops use "OP").  Any other LOP: rollback.
 * Checks for A and E (rollback with a clear reason, the helper reads it from the ledger):
 *   >= M distinct valid roster signatures, LXP fresh; host registered in the Evernode registry (state_foreign on GOV/GNS) with
 *   heartbeat age <= HBW, version >= MVR, reputation >= MRP; A also: a free instance slot (active < max), offer URIToken issued AND owned
 *   by HST with an EVR Amount <= PPC, registry lease amount <= PPC, host not already in our table, < MXN active leases, country cap;
 *   E also: LID owned by us and in our table, AHD bound, MOM <= MXM. Both: daily cap DCP, XAH floor XMN, EVR balance.
 * Lease table (state): 'L''S'..i (i < NL = 7) -> LID(32) host(20) country(2). A slot is free when empty or its URIToken is gone / not ours
 *   (the host burns an expired lease), so expiries free slots without any tx.
 * State kept from v0.2: 'L''D' day cap | 'L''H'+LID prepaid-until | 'L''A' 'L''X' alert timers | 'L''R' last per-moment | 'L''T' total | 'L''N' count.
 */
#include <stdint.h>
#include "hookapi.h"
#define NL 9   /* v5 (t2250 prep): lease table rows 7 -> 9 (7 live + 2 swap seats); rows 7, 8 are new state keys, nothing else changes */

#define AI inline __attribute__((always_inline))
#define PASS(msg) accept(SBUF("LEASE: " msg), __LINE__)
#define REJ(msg) rollback(SBUF("LEASE: " msg), __LINE__)

static AI uint32_t be32(const uint8_t* b) { return ((uint32_t)b[0] << 24) | ((uint32_t)b[1] << 16) | ((uint32_t)b[2] << 8) | (uint32_t)b[3]; }
static AI void wbe32(uint8_t* b, uint32_t v) { b[0] = v >> 24; b[1] = v >> 16; b[2] = v >> 8; b[3] = v; }
static AI uint64_t be64(const uint8_t* b) { return ((uint64_t)be32(b) << 32) | (uint64_t)be32(b + 4); }
static AI void wbe64(uint8_t* b, uint64_t v) { wbe32(b, (uint32_t)(v >> 32)); wbe32(b + 4, (uint32_t)v); }
static AI void cp20(uint8_t* d, const uint8_t* s) { *(uint64_t*)(d) = *(uint64_t*)(s); *(uint64_t*)(d + 8) = *(uint64_t*)(s + 8); *(uint32_t*)(d + 16) = *(uint32_t*)(s + 16); }
static AI void cp32(uint8_t* d, const uint8_t* s) { *(uint64_t*)(d) = *(uint64_t*)(s); *(uint64_t*)(d + 8) = *(uint64_t*)(s + 8); *(uint64_t*)(d + 16) = *(uint64_t*)(s + 16); *(uint64_t*)(d + 24) = *(uint64_t*)(s + 24); }
static AI void z32(uint8_t* k) { *(uint64_t*)(k) = 0; *(uint64_t*)(k + 8) = 0; *(uint64_t*)(k + 16) = 0; *(uint64_t*)(k + 24) = 0; }

static uint8_t ACC[20], EVI[20], CUR[20], ALR[20];
static uint8_t K[32];
static AI uint8_t* key2(uint8_t c) { z32(K); K[0] = 'L'; K[1] = c; return K; }
#define KEY2(c) (uint32_t)key2(c), 32   /* full 32-byte key 'L' c 0…0 */

static AI uint64_t p64(const char* n, uint32_t nl, uint64_t def) { uint8_t b[8]; return hook_param(SBUF(b), (uint32_t)n, nl) == 8 ? be64(b) : def; }
static AI uint32_t p32(const char* n, uint32_t nl, uint32_t def) { uint8_t b[4]; return hook_param(SBUF(b), (uint32_t)n, nl) == 4 ? be32(b) : def; }
static AI int64_t micro(uint64_t v) { return v == 0 ? 0 : float_set(-6, (int64_t)v); }   /* micro-EVR -> XFL (0 -> 0) */
static AI int fgt(int64_t a, int64_t b) { return float_compare(a, b, COMPARE_GREATER) == 1; }

/* ---------- emitted EVR extend Payment (canonical field order) ---------- */
#define EP_AMT 25
#define EP_FEE 74
#define EP_ACC 118
#define EP_DST 140
#define EP_ED  162
#define EP_PAR 300
#define EP_LID (EP_PAR + 2 + 55 + 2 + 3 + 32 + 3)
#define EP_LEN (EP_PAR + 131)
static uint8_t EP[EP_LEN] = {
/*   0 */ 0x12U, 0x00U, 0x00U,                        /* TransactionType = Payment */
/*   3 */ 0x22U, 0x80U, 0x00U, 0x00U, 0x00U,          /* Flags = tfCanonical */
/*   8 */ 0x24U, 0x00U, 0x00U, 0x00U, 0x00U,          /* Sequence = 0 */
/*  13 */ 0x20U, 0x1AU, 0x00U, 0x00U, 0x00U, 0x00U,   /* FirstLedgerSequence */
/*  19 */ 0x20U, 0x1BU, 0x00U, 0x00U, 0x00U, 0x00U,   /* LastLedgerSequence */
/*  25 */ 0x61U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   /* Amount IOU (49) written by float_sto */
/*  74 */ 0x68U, 0x40U, 0,0,0,0,0,0,0,               /* Fee */
/*  83 */ 0x73U, 0x21U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,  /* SigningPubKey = 0 */
/* 118 */ 0x81U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   /* Account */
/* 140 */ 0x83U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   /* Destination = host */
/* 162 */ 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
          0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0, /* EmitDetails 138 */
/* 300 */ 0xF0U, 0x13U,                               /* HookParameters */
          0xE0U, 0x17U, 0x70U, 0x18U, 0x20U,
          0x45U,0x56U,0x52U,0x01U,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0x02U,   /* PARAM_EVENT_TYPE_KEY */
          0x70U, 0x19U, 0x0EU, 'e','v','n','E','x','t','e','n','d','L','e','a','s','e', 0xE1U,
          0xE0U, 0x17U, 0x70U, 0x18U, 0x20U,
          0x45U,0x56U,0x52U,0x01U,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0x03U,   /* PARAM_EVENT_DATA_KEY */
          0x70U, 0x19U, 0x20U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0, 0xE1U,   /* = lease URIToken ID */
          0xF1U
};

/* ---------- emitted 1-drop XAH alert Payment with one memo ----------
 * 0 TT | 3 Flags | 8 Seq | 13 FLS | 19 LLS | 25 Amount(1 drop) | 34 Fee | 43 SPK | 78 Account | 100 Destination
 * 122 EmitDetails(138) | 260 Memos: F9 EA 7C <18> "sh-evr/lease-topup" 7D <n> text 7E 0A "text/plain" E1 F1 */
#define AP_ED   122
#define AP_MEMO 260
#define MT_LEN  18
#define AP_MT   (AP_MEMO + 4)
#define AP_MD   (AP_MT + MT_LEN + 1)                  /* MemoData VL byte */
#define MD_MAX  160
static uint8_t AP[AP_MD + 1 + MD_MAX + 14] = {
/*   0 */ 0x12U, 0x00U, 0x00U, 0x22U, 0x80U, 0x00U, 0x00U, 0x00U, 0x24U, 0x00U, 0x00U, 0x00U, 0x00U,
/*  13 */ 0x20U, 0x1AU, 0x00U, 0x00U, 0x00U, 0x00U, 0x20U, 0x1BU, 0x00U, 0x00U, 0x00U, 0x00U,
/*  25 */ 0x61U, 0x40U, 0x00U, 0x00U, 0x00U, 0x00U, 0x00U, 0x00U, 0x01U,
/*  34 */ 0x68U, 0x40U, 0,0,0,0,0,0,0,
/*  43 */ 0x73U, 0x21U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
/*  78 */ 0x81U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
/* 100 */ 0x83U, 0x14U
};
_Static_assert(sizeof(EP) == 431, "EP size");

static AI void put_hdr(uint8_t* t, uint32_t fls) { wbe32(t + 15, fls); wbe32(t + 21, fls + 4); }

/* writes decimal of v (micro units) as "int.dd" ; macro so each call site has its own guard */
#define PUTDEC(buf, pos, v) { \
    uint64_t _ip = (v) / 1000000ULL, _cs = ((v) % 1000000ULL) / 10000ULL; uint8_t _t[20]; int _n = 0; \
    do { GUARD(20); _t[_n++] = '0' + (_ip % 10); _ip /= 10; } while (_ip && _n < 20); \
    while (_n > 0) { GUARD(20); buf[pos++] = _t[--_n]; } \
    buf[pos++] = '.'; buf[pos++] = '0' + (_cs / 10); buf[pos++] = '0' + (_cs % 10); }
#define PUTINT(buf, pos, v) { \
    uint64_t _ip = (v); uint8_t _t[20]; int _n = 0; \
    do { GUARD(20); _t[_n++] = '0' + (_ip % 10); _ip /= 10; } while (_ip && _n < 20); \
    while (_n > 0) { GUARD(20); buf[pos++] = _t[--_n]; } }
#define PUTS(buf, pos, s) { const char* _s = s; for (int _i = 0; _s[_i]; ++_i) { GUARD(40); buf[pos++] = _s[_i]; } }

/* EVR balance of this account as XFL (0 if no line). */
static AI int64_t evr_balance(void) {
    uint8_t kl[34];
    if (util_keylet(SBUF(kl), KEYLET_LINE, SBUF(ACC), SBUF(EVI), SBUF(CUR)) != 34) return 0;
    if (slot_set(SBUF(kl), 1) != 1) return 0;
    if (slot_subfield(1, sfBalance, 2) != 2) return 0;
    int64_t b = slot_float(2);
    if (b < 0) return 0;
    int low = 0;   /* RippleState Balance is from the LOW account's side */
    for (int i = 0; i < 20; ++i) { GUARD(20); if (ACC[i] != EVI[i]) { low = ACC[i] < EVI[i]; break; } }
    if (!low) b = float_negate(b);
    return float_sign(b) ? 0 : b;   /* negative => owes the issuer (should never happen) -> treat as 0 */
}


/* XAH floor (t1752, bank-hook compat): the bank hook accepts every emitted tx, so this hook itself keeps
 * XAH balance - locked ticket money (bank state 'G'..'B' in namespace BNS) >= XMN before it emits anything. */
static AI int64_t xah_free(void) {   /* XAH balance - bank locked ticket money, drops (-1 on read error) */
    uint8_t kl[34], b[8];
    if (util_keylet(SBUF(kl), KEYLET_ACCOUNT, SBUF(ACC), 0, 0, 0, 0) != 34) return -1;
    if (slot_set(SBUF(kl), 7) != 7 || slot_subfield(7, sfBalance, 8) != 8 || slot(SBUF(b), 8) != 8) return -1;
    int64_t xah = AMOUNT_TO_DROPS(b);
    int64_t lk = 0;
    uint8_t bns[32];
    if (hook_param(SBUF(bns), "BNS", 3) == 32) {
        uint8_t gk[32], lv[8]; z32(gk); gk[0] = 'G'; gk[31] = 'B';
        if (state_foreign(SBUF(lv), SBUF(gk), SBUF(bns), SBUF(ACC)) == 8) lk = (int64_t)be64(lv);
    }
    return xah - lk;
}

/* low-balance watch. bal = EVR balance (XFL) after any pending payment. Returns 1 if an alert was emitted. Never rolls back. */
/* GuardCheck forbids internal calls, so watch() is inlined; it has exactly ONE call site (end of hook()). */
static AI int watch(int64_t bal, uint32_t now) {
    if (hook_param(SBUF(ALR), "ALR", 3) != 20) return 0;
    uint64_t low = p64("LOW", 3, 0), xlw = p64("XLW", 3, 0);
    int64_t xf = xah_free();
    if (xf < 1000000) return 0;   /* < 1 XAH free: cannot afford even the alert fee safely */
    uint32_t ali = p32("ALI", 3, 86400);
    uint8_t la[4], lx[4];
    uint32_t last = state(SBUF(la), KEY2('A')) == 4 ? be32(la) : 0;
    uint32_t lastx = state(SBUF(lx), KEY2('X')) == 4 ? be32(lx) : 0;
    int evr_low = low && fgt(micro(low), bal);
    int xah_low = xlw && (uint64_t)xf < xlw;
    int evr_due = evr_low && (!last || now - last >= ali);
    int xah_due = xah_low && (!lastx || now - lastx >= ali);
    if (!evr_due && !xah_due) return 0;
    uint64_t balm = bal == 0 ? 0 : (uint64_t)float_int(float_sum(bal, float_set(-7, 5)), 6, 1);   /* round half-up to micro */
    uint64_t top = p64("TOP", 3, low * 2);
    uint64_t need = top > balm ? top - balm : 0;
    uint64_t xtp = p64("XTP", 3, xlw * 2);
    uint64_t xneed = xtp > (uint64_t)xf ? xtp - (uint64_t)xf : 0;
    uint64_t hrt = p64("HRT", 3, 0);
    if (hrt == 0) {
        uint8_t rb[8];
        if (state(SBUF(rb), KEY2('R')) == 8) {
            int64_t r = (int64_t)be64(rb);
            uint32_t msz = p32("MSZ", 3, 3600);
            if (r > 0 && msz) { int64_t ph = float_mulratio(r, 0, 3600, msz); if (ph > 0) hrt = (uint64_t)float_int(ph, 6, 1); }
        }
    }
    /* one combined memo: both statuses, so neither alert is lost */
    uint8_t* md = AP + AP_MD + 1;
    int pos = 0;
    PUTS(md, pos, "SH+Evr bank top-up. EVR ");
    PUTDEC(md, pos, balm);
    PUTS(md, pos, evr_low ? " LOW, send " : " ok, send ");
    PUTDEC(md, pos, need);
    PUTS(md, pos, ", ~");
    if (hrt) { PUTINT(md, pos, balm / hrt); } else { PUTS(md, pos, "?"); }
    PUTS(md, pos, " h left. XAH free ");
    PUTDEC(md, pos, (uint64_t)xf);
    PUTS(md, pos, xah_low ? " LOW, send " : " ok, send ");
    PUTDEC(md, pos, xneed);
    AP[AP_MD] = (uint8_t)pos;
    uint8_t* tail = md + pos;
    tail[0] = 0x7EU; tail[1] = 10; tail[2] = 't'; tail[3] = 'e'; tail[4] = 'x'; tail[5] = 't'; tail[6] = '/';
    tail[7] = 'p'; tail[8] = 'l'; tail[9] = 'a'; tail[10] = 'i'; tail[11] = 'n';   /* MemoFormat */
    tail[12] = 0xE1U; tail[13] = 0xF1U;
    uint32_t len = (uint32_t)(AP_MD + 1 + pos + 14);
    AP[AP_MEMO] = 0xF9U; AP[AP_MEMO + 1] = 0xEAU; AP[AP_MEMO + 2] = 0x7CU; AP[AP_MEMO + 3] = MT_LEN;
    { const char* mt = "sh-evr/lease-topup"; for (int i = 0; i < MT_LEN; ++i) { GUARD(MT_LEN); AP[AP_MT + i] = mt[i]; } }
    AP[AP_MD - 1] = 0x7DU;
    AP[100] = 0x83U; AP[101] = 0x14U;
    put_hdr(AP, (uint32_t)ledger_seq() + 1);
    cp20(AP + 80, ACC); cp20(AP + 102, ALR);
    if (etxn_details((uint32_t)(AP + AP_ED), 138U) != 138) return 0;
    int64_t fee = etxn_fee_base((uint32_t)AP, len);
    if (fee <= 0) return 0;
    wbe64(AP + 35, (uint64_t)fee); AP[35] = 0x40U | (AP[35] & 0x3FU);
    uint8_t h[32];
    if (emit(SBUF(h), (uint32_t)AP, len) != 32) return 0;
    if (evr_low) { wbe32(la, now); state_set(SBUF(la), KEY2('A')); }
    if (xah_low) { wbe32(lx, now); state_set(SBUF(lx), KEY2('X')); }
    return 1;
}

static AI int b64v(uint8_t c) {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '+') return 62;
    if (c == '/') return 63;
    return -1;
}

/* ===================== v2 additions ===================== */
static AI uint32_t le32(const uint8_t* b) { return (uint32_t)b[0] | ((uint32_t)b[1] << 8) | ((uint32_t)b[2] << 16) | ((uint32_t)b[3] << 24); }
static AI uint64_t le64(const uint8_t* b) { return (uint64_t)le32(b) | ((uint64_t)le32(b + 4) << 32); }

/* emitted URITokenBuy (Evernode acquire), canonical field order:
 * 0 TT | 3 Flags | 8 Seq | 13 FLS | 19 LLS | 25 URITokenID (50 24 +32) | 59 Amount IOU (61 +48) | 108 Fee | 117 SPK | 152 Account
 * 174 EmitDetails(138) | 312 Memos (F9 + copied memo object + F1) | HookParameters (F0 13 … F1) */
#define UB_TID 27
#define UB_AMT 59
#define UB_FEE 108
#define UB_ACC 152
#define UB_ED  174
#define UB_MEM 312
#define MEMO_MAX 1200
static uint8_t UB[UB_MEM + 1 + MEMO_MAX + 2 + 64] = {
/*   0 */ 0x12U, 0x00U, 0x2FU,                        /* TransactionType = URITokenBuy (47) */
/*   3 */ 0x22U, 0x80U, 0x00U, 0x00U, 0x00U,          /* Flags = tfCanonical */
/*   8 */ 0x24U, 0x00U, 0x00U, 0x00U, 0x00U,          /* Sequence = 0 */
/*  13 */ 0x20U, 0x1AU, 0x00U, 0x00U, 0x00U, 0x00U,   /* FirstLedgerSequence */
/*  19 */ 0x20U, 0x1BU, 0x00U, 0x00U, 0x00U, 0x00U,   /* LastLedgerSequence */
/*  25 */ 0x50U, 0x24U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   /* URITokenID */
/*  59 */ 0x61U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   /* Amount IOU */
/* 108 */ 0x68U, 0x40U, 0,0,0,0,0,0,0,               /* Fee */
/* 117 */ 0x73U, 0x21U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,  /* SigningPubKey = 0 */
/* 152 */ 0x81U, 0x14U                                /* Account */
};
/* HookParameters tail: [ EVR01..02 = "evnAcquireLease" ] */
static const uint8_t UB_PAR[2 + 5 + 32 + 3 + 15 + 1 + 1] = {
    0xF0U, 0x13U, 0xE0U, 0x17U, 0x70U, 0x18U, 0x20U,
    0x45U, 0x56U, 0x52U, 0x01U, 0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0, 0x02U,   /* 4 + 27 + 1 = 32 */
    0x70U, 0x19U, 0x0FU, 'e','v','n','A','c','q','u','i','r','e','L','e','a','s','e', 0xE1U, 0xF1U };

_Static_assert(sizeof(UB_PAR) == 59, "UB_PAR size");
static uint8_t BNS[32], GOV[20], GNS[32];
static uint8_t MSG[12 + 20 + 1 + 20 + 32 + 4 + 32];
static uint8_t TBL[NL * 54];          /* lease table rows: LID(32) host(20) country(2) */
static uint8_t TACT[NL];
static uint32_t GOODQ, LIVEK, DEG, VT;
static uint8_t DG[256];
static int64_t DGL;
static uint32_t QM, QT1, QEP;
#define QCF_LEN 61
static uint32_t GOOD, USED, ACTN, CCN, HDUP, FREE, MINE, WOFF;   /* loop accumulators in memory (GuardCheck) */

int64_t hook(uint32_t reserved) {
    (void)reserved;
    _g(1, 1);
    if (hook_account(SBUF(ACC)) != 20) REJ("hook_account");
    if (hook_param(SBUF(EVI), "EVI", 3) != 20) PASS("not configured (no EVI), pass");
    if (hook_param(SBUF(CUR), "CUR", 3) != 20) { z32(K); cp20(CUR, K); CUR[12] = 'E'; CUR[13] = 'V'; CUR[14] = 'R'; }
    uint8_t from[20];
    if (otxn_field(SBUF(from), sfAccount) != 20) PASS("no sender, pass");
    int64_t tt = otxn_type();
    uint32_t now = (uint32_t)ledger_last_time();
    int outgoing = BUFFER_EQUAL_20(ACC, from);
    int64_t bal = 0; const char* msg = ""; int mlen = 0;
#define M(t) { msg = "LEASE: " t; mlen = sizeof("LEASE: " t) - 1; }

    if (tt != ttINVOKE) {
        if (outgoing) PASS("own tx, pass");
        etxn_reserve(1); bal = evr_balance(); M("incoming, pass"); goto tail;
    }
    {
        uint8_t dst[20];
        int64_t dl = otxn_field(SBUF(dst), sfDestination);
        if (dl == 20 && !BUFFER_EQUAL_20(dst, ACC)) PASS("invoke for another account, pass");
        if (dl != 20 && !outgoing) PASS("invoke without destination, pass");
    }
    uint8_t op[1];
    if (otxn_param(SBUF(op), "LOP", 3) != 1) {
        if (outgoing) PASS("own invoke without LOP, pass");
        etxn_reserve(1); bal = evr_balance(); M("poke, pass"); goto tail;
    }
    if (op[0] == 'W') { etxn_reserve(1); bal = evr_balance(); M("watch"); goto tail; }
    /* ===== v5q: restorer op Q ===== */
    QM = 0; DEG = 0;
    DGL = hook_param(SBUF(DG), "DGP", 3);
    if (op[0] == 'Q') {
        if (DGL < 13 + QCF_LEN) REJ("Q: restorer not configured (no Q block in DGP)");
        if (hook_param(SBUF(BNS), "BNS", 3) != 32) REJ("Q: BNS not configured");
        uint8_t* q = DG + 13;
        uint8_t qop[1];
        if (otxn_param(SBUF(qop), "QOP", 3) != 1) REJ("Q: QOP required (1 request, 2 execute, C cancel)");
        uint32_t qtd = be32(q + 20), qbk = be32(q + 24), qwt = be32(q + 28), qxp = be32(q + 32), qcd = be32(q + 36), qcs = be32(q + 40);
        uint8_t qk[32], pv[8];
        z32(qk); qk[0] = 'Q'; qk[1] = 'P';
        int haveP = state(SBUF(pv), SBUF(qk)) == 8;
        QT1 = haveP ? be32(pv) : 0;
        if (qop[0] == 'C') {
            if (!haveP) REJ("Q: cancel: no pending request");
            uint8_t cm[37], d[32], rkey[32], mb1[1], sig[65], pk[33], sn[2] = { 'S', '0' };
            { const char* pre = "SHEVR-LEASEQC"; for (int i = 0; GUARD(13), i < 13; ++i) cm[i] = (uint8_t)pre[i]; }
            cp20(cm + 13, ACC); wbe32(cm + 33, QT1);
            if (util_sha512h(SBUF(d), SBUF(cm)) != 32) REJ("hash");
            z32(rkey); rkey[0] = 'K'; rkey[1] = 'M';
            if (state_foreign(SBUF(mb1), SBUF(rkey), SBUF(BNS), SBUF(ACC)) != 1 || mb1[0] == 0) REJ("Q: cancel: no node roster");
            GOOD = 0; USED = 0; rkey[1] = 'k';
            for (int i = 0; GUARD(5), i < 5; ++i) {
                sn[1] = '0' + i;
                if (otxn_param(SBUF(sig), SBUF(sn)) != 65) continue;
                uint8_t ki = sig[0];
                if (ki >= 5 || (USED & (1U << ki))) REJ("Q: cancel: duplicate/bad key index");
                USED |= 1U << ki; rkey[31] = ki;
                if (state_foreign(SBUF(pk), SBUF(rkey), SBUF(BNS), SBUF(ACC)) != 33) REJ("Q: cancel: signer is not in the node roster");
                if (util_verify(SBUF(d), (uint32_t)(sig + 1), 64, SBUF(pk)) != 1) REJ("Q: cancel: bad node signature");
                GOOD++;
            }
            if (GOOD < mb1[0]) REJ("Q: cancel: not enough node signatures (majority)");
            if (state_set(0, 0, SBUF(qk)) < 0) REJ("Q: cancel: state");
            PASS("Q: pending restore request cancelled by the live cluster");
        }
        if (qop[0] != '1' && qop[0] != '2') REJ("Q: QOP must be 1, 2 or C");
        if (!BUFFER_EQUAL_20(from, q)) REJ("Q: only the captain wallet (QAC) may request or execute a restore");
        /* ----- liveness refusals: any sign of a living cluster -> no restore ----- */
        {
            uint8_t rkey[32], vk[32], vv[4], pk[33], bk[76];
            z32(rkey); rkey[0] = 'K'; z32(vk); vk[0] = 'L'; vk[1] = 'V';
            for (int i = 0; GUARD(5), i < 5; ++i) {
                rkey[31] = (uint8_t)i;
                rkey[1] = 'k'; vk[31] = (uint8_t)i;
                if (state_foreign(SBUF(pk), SBUF(rkey), SBUF(BNS), SBUF(ACC)) == 33 && state(SBUF(vv), SBUF(vk)) == 4 && be32(vv) + qtd >= now) REJ("Q: refused, a roster signer is alive (L'V newer than T_dead)");
                rkey[1] = 'q'; vk[31] = (uint8_t)(0x10 + i);
                if (state_foreign(SBUF(pk), SBUF(rkey), SBUF(BNS), SBUF(ACC)) == 33 && state(SBUF(vv), SBUF(vk)) == 4 && be32(vv) + qtd >= now) REJ("Q: refused, a pending roster key is alive (L'V newer than T_dead)");
                rkey[1] = 'r';
                if (state_foreign(SBUF(vv), SBUF(rkey), SBUF(BNS), SBUF(ACC)) == 4 && be32(vv) + qtd >= now) REJ("Q: refused, roster pending-key op within T_dead");
            }
            if (state(SBUF(vv), KEY2('Q')) == 4 && be32(vv) + qtd >= now) REJ("Q: refused, a node-quorum lease op within T_dead");
            rkey[31] = 0; rkey[1] = 'T';
            if (state_foreign(SBUF(vv), SBUF(rkey), SBUF(BNS), SBUF(ACC)) == 4 && be32(vv) + qtd >= now) REJ("Q: refused, roster node change (N) within T_dead");
            rkey[1] = 'U';
            if (state_foreign(SBUF(vv), SBUF(rkey), SBUF(BNS), SBUF(ACC)) == 4 && be32(vv) + qtd >= now) REJ("Q: refused, roster standby change (B) within T_dead");
            z32(rkey); rkey[0] = 'B'; rkey[1] = 'K';
            if (state_foreign(SBUF(bk), SBUF(rkey), SBUF(BNS), SBUF(ACC)) == 76 && be32(bk + 4) + qbk >= now) REJ("Q: refused, backup BK younger than QBK (cluster alive)");
        }
        uint8_t ek[32], eb[4];
        z32(ek); ek[0] = 'Q'; ek[1] = 'E';
        QEP = state(SBUF(eb), SBUF(ek)) == 4 ? be32(eb) : 0;
        if (qop[0] == '1') {
            if (haveP && now - QT1 <= qxp) REJ("Q1: a restore request is already pending");
            uint8_t lk[32], lv[5];
            z32(lk); lk[0] = 'Q'; lk[1] = 'L';
            if (state(SBUF(lv), SBUF(lk)) == 5) { uint32_t cd = lv[4] ? qcs : qcd; if (now - be32(lv) < cd) REJ("Q1: cooldown since the last restore request not over"); }
            wbe32(pv, now); wbe32(pv + 4, QEP);
            if (state_set(SBUF(pv), SBUF(qk)) != 8) REJ("Q1: state P (reserve?)");
            wbe32(lv, now); lv[4] = 0;
            if (state_set(SBUF(lv), SBUF(lk)) != 5) REJ("Q1: state L");
            PASS("Q1: restore request recorded, Q2 allowed after QWT unless the cluster cancels");
        }
        if (!haveP) REJ("Q2: no pending Q1");
        if (now - QT1 < qwt) REJ("Q2: too early (wait QWT after Q1)");
        if (now - QT1 > qxp) REJ("Q2: Q1 expired (QXP)");
        QM = 1; op[0] = 'A';
    }
    if (op[0] != 'E' && op[0] != 'A') REJ("unknown LOP (A acquire, E extend, W watch, Q restore)");
    int acq = op[0] == 'A';

    /* ===== common: config, freshness, message ===== */
    if (hook_param(SBUF(BNS), "BNS", 3) != 32 || hook_param(SBUF(GOV), "GOV", 3) != 20 || hook_param(SBUF(GNS), "GNS", 3) != 32)
        REJ("BNS/GOV/GNS not configured");
    uint8_t lxp[4];
    if (otxn_param(SBUF(lxp), "LXP", 3) != 4) REJ("LXP (command expiry) required");
    uint32_t lx = be32(lxp), cxp = p32("CXP", 3, 900);
    if (lx <= now || lx - now > cxp) REJ("command expired or LXP too far ahead");
    { const char* pre = "SHEVR-LEASE1"; for (int i = 0; GUARD(12), i < 12; ++i) MSG[i] = (uint8_t)pre[i]; }
    cp20(MSG + 12, ACC); MSG[32] = op[0];
    uint32_t mn = 33;
    uint8_t host[20], lid[32], kl[34], hk[32], hv[4];
    uint32_t mom = 1, hz = 0, objlen = 0;
    z32(hk); hk[0] = 'L'; hk[1] = 'H';
    if (acq) {
        if (otxn_param(SBUF(host), "HST", 3) != 20) REJ("A: HST host account required");
        if (otxn_param(SBUF(lid), "LTK", 3) != 32) REJ("A: LTK lease offer URIToken ID required");
        int64_t ml = otxn_field((uint32_t)(UB + UB_MEM + 1), MEMO_MAX, sfMemos);
        if (ml < 20) REJ("A: acquire memo (evnAcquireLease) missing or too big");
        uint8_t* mb = UB + UB_MEM + 1;
        if (mb[0] != 0xEAU || mb[1] != 0x7CU || mb[2] != 15) REJ("A: first memo must be MemoType evnAcquireLease");
        { const char* t = "evnAcquireLease"; for (int i = 0; GUARD(15), i < 15; ++i) if (mb[3 + i] != (uint8_t)t[i]) REJ("A: MemoType must be evnAcquireLease"); }
        /* walk the memo object's fields (7C type / 7D data / 7E format, VL 1 or 2 bytes) to its E1 end */
        WOFF = 1;
        for (int i = 0; GUARD(3), i < 3; ++i) {
            uint32_t q = WOFF;
            if (q + 2 > (uint32_t)ml || mb[q] == 0xE1U) break;
            uint8_t h = mb[q];
            if (h != 0x7CU && h != 0x7DU && h != 0x7EU) REJ("A: bad memo field");
            uint32_t b0 = mb[q + 1], len = b0, vl = 1;
            if (b0 > 192) { if (b0 > 240) REJ("A: memo too long"); len = 193 + (b0 - 193) * 256 + mb[q + 2]; vl = 2; }
            WOFF = q + 1 + vl + len;
            if (WOFF >= (uint32_t)ml) REJ("A: memo truncated");
        }
        if (mb[WOFF] != 0xE1U) REJ("A: memo object end");
        objlen = WOFF + 1;
        if (!((uint32_t)ml == objlen || ((uint32_t)ml == objlen + 1 && mb[objlen] == 0xF1U))) REJ("A: exactly one memo allowed");
        mb[objlen] = 0xF1U;
        cp20(MSG + mn, host); mn += 20;
        cp32(MSG + mn, lid); mn += 32;
        MSG[mn] = lxp[0]; MSG[mn + 1] = lxp[1]; MSG[mn + 2] = lxp[2]; MSG[mn + 3] = lxp[3]; mn += 4;
        if (util_sha512h((uint32_t)(MSG + mn), 32, (uint32_t)mb, objlen) != 32) REJ("hash");
        mn += 32;
    } else {
        if (otxn_param(SBUF(lid), "LID", 3) != 32) REJ("E: LID (32-byte lease URIToken ID) required");
        uint8_t momb[1] = { 1 };
        otxn_param(SBUF(momb), "MOM", 3);
        mom = momb[0];
        uint8_t mxm[1] = { 1 };
        hook_param(SBUF(mxm), "MXM", 3);
        if (mom == 0 || mom > mxm[0]) REJ("E: MOM out of range (1..MXM)");
        for (int i = 0; GUARD(30), i < 30; ++i) hk[2 + i] = lid[i];
        hz = state(SBUF(hv), SBUF(hk)) == 4 ? be32(hv) : 0;
        cp32(MSG + mn, lid); mn += 32;
        MSG[mn++] = (uint8_t)mom;
        MSG[mn] = lxp[0]; MSG[mn + 1] = lxp[1]; MSG[mn + 2] = lxp[2]; MSG[mn + 3] = lxp[3]; mn += 4;
        wbe32(MSG + mn, hz); mn += 4;
    }

    /* ===== majority of the node roster (bank namespace) ===== (skipped for a captain Q2: authority = QAC + Q1 + liveness refusals) */
    if (!QM) {
        uint8_t d[32], rkey[32], mb1[1], sig[65], pk[33], sn[2] = { 'S', '0' };
        if (util_sha512h(SBUF(d), (uint32_t)MSG, mn) != 32) REJ("hash");
        z32(rkey); rkey[0] = 'K'; rkey[1] = 'M';
        if (state_foreign(SBUF(mb1), SBUF(rkey), SBUF(BNS), SBUF(ACC)) != 1 || mb1[0] == 0) REJ("no node roster in bank state");
        GOOD = 0; GOODQ = 0; USED = 0;
        for (int i = 0; GUARD(5), i < 5; ++i) {
            sn[1] = '0' + i;
            if (otxn_param(SBUF(sig), SBUF(sn)) != 65) continue;
            uint8_t ki = sig[0];
            uint32_t bit = 0;
            if (ki < 5) { rkey[1] = 'k'; rkey[31] = ki; bit = 1U << ki; }
            else if (ki >= 0x10U && ki < 0x15U) { rkey[1] = 'q'; rkey[31] = ki - 0x10U; bit = 1U << (ki - 0x10U + 8); }
            else REJ("duplicate/bad key index");
            if (USED & bit) REJ("duplicate/bad key index");
            USED |= bit;
            if (state_foreign(SBUF(pk), SBUF(rkey), SBUF(BNS), SBUF(ACC)) != 33) REJ("signer is not in the node roster");
            if (util_verify(SBUF(d), (uint32_t)(sig + 1), 64, SBUF(pk)) != 1) REJ("bad node signature");
            if (ki < 5) GOOD++; else GOODQ++;
        }
        /* v4 liveness: roster keys whose last valid signature is fresh (state before this tx) */
        uint8_t vk[32], vv[4];
        int dgon = DGL >= 13;
        uint32_t liv = dgon ? be32(DG) : 0;
        LIVEK = 0; DEG = 0;
        z32(vk); vk[0] = 'L'; vk[1] = 'V';
        rkey[1] = 'k';
        for (int i = 0; GUARD(5), i < 5; ++i) {
            rkey[31] = (uint8_t)i; vk[31] = (uint8_t)i;
            if (state_foreign(SBUF(pk), SBUF(rkey), SBUF(BNS), SBUF(ACC)) == 33 && state(SBUF(vv), SBUF(vk)) == 4 && be32(vv) + liv >= now) LIVEK++;
        }
        uint8_t gv[4];
        VT = state(SBUF(gv), KEY2('G')) == 4 ? be32(gv) : 0;
        if (VT == 0) { wbe32(gv, now); state_set(SBUF(gv), KEY2('G')); VT = now; }
        if (GOOD < mb1[0]) {
            if (!dgon) REJ("not enough node signatures (majority of the roster)");
            if (LIVEK >= mb1[0]) REJ("not enough node signatures (majority of the roster; quorum is live, no degraded mode)");
            if (now - VT < liv) REJ("degraded mode not armed yet (v4 seen for < LIV)");
            if (GOOD + GOODQ == 0) REJ("degraded: no valid node signature");
            DEG = 1;
        }
        /* record last-seen for every valid signer (rolled back with the tx if a later check fails) */
        wbe32(vv, now);
        for (int i = 0; GUARD(5), i < 5; ++i) {
            if (USED & (1U << i)) { vk[31] = (uint8_t)i; state_set(SBUF(vv), SBUF(vk)); }
            if (USED & (1U << (i + 8))) { vk[31] = (uint8_t)(0x10 + i); state_set(SBUF(vv), SBUF(vk)); }
        }
    }

    if (QM && DGL > 13 + QCF_LEN) {   /* v5q: restorer host whitelist (if set) */
        int64_t nh = (DGL - 13 - QCF_LEN) / 20;
        uint32_t okh = 0;
        for (int i = 0; GUARD(9), i < 9; ++i) if (i < nh && BUFFER_EQUAL_20((DG + 13 + QCF_LEN + i * 20), host)) okh = 1;
        if (!okh) REJ("Q2: host is not in the restorer whitelist");
    }
    /* ===== E: the lease token decides the host ===== */
    if (!acq) {
        if (util_keylet(SBUF(kl), KEYLET_UNCHECKED, SBUF(lid), 0, 0, 0, 0) != 34) REJ("keylet");
        if (slot_set(SBUF(kl), 3) != 3) REJ("E: lease URIToken not found (expired?)");
        uint8_t ow[21];
        if (slot_subfield(3, sfOwner, 4) != 4 || slot(SBUF(ow), 4) != 20 || !BUFFER_EQUAL_20(ow, ACC)) REJ("E: lease token is not owned by this account");
        if (slot_subfield(3, sfIssuer, 5) != 5 || slot(SBUF(host), 5) != 20) REJ("E: token issuer");
    }

    /* ===== Evernode registry: host registered + active (foreign state of the governor) ===== */
    uint8_t reg[160], cc[2];
    {
        uint8_t rk2[32];
        rk2[0] = 'E'; rk2[1] = 'V'; rk2[2] = 'R'; rk2[3] = 0x03U;
        *(uint64_t*)(rk2 + 4) = 0; cp20(rk2 + 12, host);
        int64_t rl = state_foreign(SBUF(reg), SBUF(rk2), SBUF(GNS), SBUF(GOV));
        if (rl < 126) REJ("host is not registered in the Evernode registry");
        uint64_t hb = le64(reg + 92);
        uint64_t nowu = (uint64_t)now + 946684800ULL;
        if (hb + p32("HBW", 3, 7200) < nowu) REJ("host heartbeat too old (inactive)");
        uint8_t mv[3] = { 1, 0, 0 };
        hook_param(SBUF(mv), "MVR", 3);
        if (((uint32_t)reg[100] << 16 | (uint32_t)reg[101] << 8 | reg[102]) < ((uint32_t)mv[0] << 16 | (uint32_t)mv[1] << 8 | mv[2])) REJ("host version too old");
        uint8_t mrp[1] = { 200 };
        hook_param(SBUF(mrp), "MRP", 3);
        if (reg[125] < mrp[0]) REJ("host reputation too low");
        cc[0] = reg[32]; cc[1] = reg[33];
        if (acq) {
            if (le32(reg + 84) <= le32(reg + 88)) REJ("host has no free instance slot");
            if (rl >= 143) { int64_t ra = (int64_t)le64(reg + 135); if (ra > 0 && fgt(ra, micro(p64("PPC", 3, 0)))) REJ("host registry lease price above cap PPC"); }
        }
    }

    /* ===== lease table scan: active rows, same host, same country, free row, our row ===== */
    {
        uint8_t tk[32], ow[21];
        z32(tk); tk[0] = 'L'; tk[1] = 'S';
        ACTN = 0; CCN = 0; HDUP = 0; FREE = 0xFF; MINE = 0xFF;
        for (int i = 0; GUARD(NL), i < NL; ++i) {
            tk[31] = (uint8_t)i;
            uint8_t* row = TBL + i * 54;
            TACT[i] = 0;
            if (state(row, 54, SBUF(tk)) == 54 &&
                util_keylet(SBUF(kl), KEYLET_UNCHECKED, (uint32_t)row, 32, 0, 0, 0, 0) == 34 && slot_set(SBUF(kl), 10) == 10 &&
                slot_subfield(10, sfOwner, 11) == 11 && slot(SBUF(ow), 11) == 20 && BUFFER_EQUAL_20(ow, ACC)) TACT[i] = 1;
            if (!TACT[i]) { if (FREE == 0xFF) FREE = i; continue; }
            ACTN++;
            if (BUFFER_EQUAL_20((row + 32), host)) HDUP = 1;
            if (row[52] == cc[0] && row[53] == cc[1]) CCN++;
            if (*(uint64_t*)row == *(uint64_t*)lid && *(uint64_t*)(row + 8) == *(uint64_t*)(lid + 8) &&
                *(uint64_t*)(row + 16) == *(uint64_t*)(lid + 16) && *(uint64_t*)(row + 24) == *(uint64_t*)(lid + 24)) MINE = i;
        }
    }

    int64_t amt = 0, per = 0;
    uint64_t ppc = p64("PPC", 3, 0), dcp = p64("DCP", 3, 0);
    if (ppc == 0 || dcp == 0) REJ("PPC/DCP not configured");
    uint8_t uri[260];
    if (acq) {
        uint8_t mxn[1] = { 5 }, cpc[1] = { 0 };
        hook_param(SBUF(mxn), "MXN", 3); hook_param(SBUF(cpc), "CPC", 3);
        if (mxn[0] > NL) mxn[0] = NL;
        if (HDUP) REJ("A: host already leased (one node per host)");
        if (ACTN >= mxn[0] || FREE == 0xFF) REJ("A: max node count MXN reached");
        if (cpc[0] && CCN >= cpc[0]) REJ("A: country cap CPC reached");
        /* the offer: URIToken issued AND owned by the host, EVR Amount <= PPC, Evernode lease URI */
        if (util_keylet(SBUF(kl), KEYLET_UNCHECKED, SBUF(lid), 0, 0, 0, 0) != 34) REJ("keylet");
        if (slot_set(SBUF(kl), 3) != 3) REJ("A: lease offer URIToken not found");
        uint8_t ow[21], is[21], a48[48];
        if (slot_subfield(3, sfOwner, 4) != 4 || slot(SBUF(ow), 4) != 20 || !BUFFER_EQUAL_20(ow, host)) REJ("A: offer not owned by the host");
        if (slot_subfield(3, sfIssuer, 5) != 5 || slot(SBUF(is), 5) != 20 || !BUFFER_EQUAL_20(is, host)) REJ("A: offer not issued by the host");
        if (slot_subfield(3, sfAmount, 6) != 6 || slot(SBUF(a48), 6) != 48) REJ("A: offer has no EVR sell amount");
        if (!BUFFER_EQUAL_20((a48 + 8), CUR) || !BUFFER_EQUAL_20((a48 + 28), EVI)) REJ("A: offer amount is not EVR");
        amt = slot_float(6);
        if (amt <= 0) REJ("A: offer amount");
        per = amt;
        if (slot_subfield(3, sfURI, 7) != 7) REJ("A: token URI");
    } else {
        if (MINE == 0xFF) REJ("E: lease is not in our lease table");
        if (slot_subfield(3, sfURI, 7) != 7) REJ("E: token URI");
    }
    {
        int64_t ul = slot(SBUF(uri), 7);
        uint8_t* u = uri;
        if (ul == 81 && uri[0] == 80) { u = uri + 1; ul = 80; }
        if (ul != 80) REJ("not an Evernode lease URI (length)");
        const char* pre = "ZXZybGVhc2VM";   /* base64("evrleaseL") */
        for (int i = 0; GUARD(12), i < 12; ++i) if (u[i] != (uint8_t)pre[i]) REJ("not an Evernode lease URI (prefix)");
        if (!acq) {
            uint8_t dec[9];
            for (int g = 0; GUARD(3), g < 3; ++g) {
                int a = b64v(u[40 + g * 4]), b = b64v(u[41 + g * 4]), c = b64v(u[42 + g * 4]), d = b64v(u[43 + g * 4]);
                if (a < 0 || b < 0 || c < 0 || d < 0) REJ("lease URI base64");
                uint32_t w = ((uint32_t)a << 18) | ((uint32_t)b << 12) | ((uint32_t)c << 6) | (uint32_t)d;
                dec[g * 3] = w >> 16; dec[g * 3 + 1] = w >> 8; dec[g * 3 + 2] = w;
            }
            per = (int64_t)be64(dec + 1);
            if (per <= 0 || float_sign(per) != 0) REJ("lease amount");
            amt = float_mulratio(per, 0, mom, 1);
            if (amt <= 0) REJ("amount");
        }
    }
    if (fgt(per, micro(ppc))) REJ("price per moment above cap PPC");
    uint32_t msz = p32("MSZ", 3, 3600);
    if (!acq) {
        uint32_t ahd = p32("AHD", 3, 7200);
        uint32_t base = hz > now ? hz : now;
        if ((uint64_t)(base - now) + (uint64_t)mom * msz > ahd) REJ("E: lease already prepaid ahead (AHD)");
        hz = base + mom * msz;
    } else {
        for (int i = 0; GUARD(30), i < 30; ++i) hk[2 + i] = lid[i];
        hz = now + msz;
    }
    uint8_t dv[12];
    uint32_t day = now / 86400U;
    int64_t spent = 0;
    if (state(SBUF(dv), KEY2('D')) == 12 && be32(dv) == day) spent = (int64_t)be64(dv + 4);
    int64_t nspent = spent ? float_sum(spent, amt) : amt;
    if (fgt(nspent, micro(dcp))) REJ("daily cap DCP exceeded");
    uint8_t dd[13];
    if (DEG) {   /* v4 degraded caps: DDC EVR per UTC day, DAQ acquires per UTC day */
        uint8_t* dgp = DG;
        int64_t ds = 0; uint32_t da = 0;
        if (state(SBUF(dd), KEY2('d')) == 13 && be32(dd) == day) { ds = (int64_t)be64(dd + 4); da = dd[12]; }
        if (acq && da >= dgp[12]) REJ("degraded: acquire cap DAQ per day reached");
        int64_t nds = ds ? float_sum(ds, amt) : amt;
        if (fgt(nds, micro(be64(dgp + 4)))) REJ("degraded: daily cap DDC exceeded");
        wbe32(dd, day); wbe64(dd + 4, (uint64_t)nds); dd[12] = (uint8_t)(da + (acq ? 1 : 0));
    }
    uint8_t qr[17], qmv[12], qrk[32], qmk[32];
    if (QM) {   /* v5q: restorer caps per run and per 30-day bucket (hook params, captain-changeable) */
        uint8_t* q = DG + 13;
        uint64_t qrc = be64(q + 44), qmc = be64(q + 52);
        z32(qrk); qrk[0] = 'Q'; qrk[1] = 'R';
        z32(qmk); qmk[0] = 'Q'; qmk[1] = 'M';
        int64_t rs = 0; uint32_t rn = 0, ep = QEP + 1;
        if (state(SBUF(qr), SBUF(qrk)) == 17 && be32(qr) == QT1) { rs = (int64_t)be64(qr + 4); rn = qr[12]; ep = be32(qr + 13); }
        if (rn >= q[60]) REJ("Q2: acquires per run QRN reached");
        int64_t nrs = rs ? float_sum(rs, amt) : amt;
        if (fgt(nrs, micro(qrc))) REJ("Q2: per-run EVR cap QRC exceeded");
        uint32_t mi = now / 2592000U;
        int64_t ms = 0;
        if (state(SBUF(qmv), SBUF(qmk)) == 12 && be32(qmv) == mi) ms = (int64_t)be64(qmv + 4);
        int64_t nms = ms ? float_sum(ms, amt) : amt;
        if (fgt(nms, micro(qmc))) REJ("Q2: monthly EVR cap QMC exceeded");
        wbe32(qr, QT1); wbe64(qr + 4, (uint64_t)nrs); qr[12] = (uint8_t)(rn + 1); wbe32(qr + 13, ep);
        wbe32(qmv, mi); wbe64(qmv + 4, (uint64_t)nms);
        QEP = ep;
    }
    if (xah_free() < (int64_t)p64("XMN", 3, 10000000ULL)) REJ("XAH floor: balance - locked < XMN, nothing emitted");
    bal = evr_balance();
    etxn_reserve(2);
    if (fgt(amt, bal)) { M("EVR balance too low, nothing paid"); goto tail; }

    uint8_t eh[32];
    if (acq) {
        if (float_sto((uint32_t)(UB + UB_AMT), 49, SBUF(CUR), SBUF(EVI), amt, sfAmount) != 49) REJ("float_sto");
        put_hdr(UB, (uint32_t)ledger_seq() + 1);
        cp32(UB + UB_TID, lid);
        cp20(UB + UB_ACC + 2, ACC);
        UB[UB_MEM] = 0xF9U;
        uint32_t len = UB_MEM + 1 + objlen + 1;
        { uint8_t* dp = UB + len; const uint8_t* sp = UB_PAR;   /* 59 bytes, no loop */
          *(uint64_t*)(dp) = *(const uint64_t*)(sp); *(uint64_t*)(dp + 8) = *(const uint64_t*)(sp + 8); *(uint64_t*)(dp + 16) = *(const uint64_t*)(sp + 16);
          *(uint64_t*)(dp + 24) = *(const uint64_t*)(sp + 24); *(uint64_t*)(dp + 32) = *(const uint64_t*)(sp + 32); *(uint64_t*)(dp + 40) = *(const uint64_t*)(sp + 40);
          *(uint64_t*)(dp + 48) = *(const uint64_t*)(sp + 48); *(uint16_t*)(dp + 56) = *(const uint16_t*)(sp + 56); dp[58] = sp[58]; }
        len += sizeof(UB_PAR);
        if (etxn_details((uint32_t)(UB + UB_ED), 138U) != 138) REJ("etxn_details");
        int64_t fee = etxn_fee_base((uint32_t)UB, len);
        if (fee <= 0) REJ("fee");
        wbe64(UB + UB_FEE + 1, (uint64_t)fee); UB[UB_FEE + 1] = 0x40U | (UB[UB_FEE + 1] & 0x3FU);
        if (emit(SBUF(eh), (uint32_t)UB, len) != 32) REJ("emit failed");
        /* lease table row */
        uint8_t tk[32], row[54];
        z32(tk); tk[0] = 'L'; tk[1] = 'S'; tk[31] = (uint8_t)FREE;
        cp32(row, lid); cp20(row + 32, host); row[52] = cc[0]; row[53] = cc[1];
        if (state_set(SBUF(row), SBUF(tk)) != 54) REJ("state S (reserve?)");
    } else {
        if (float_sto((uint32_t)(EP + EP_AMT), 49, SBUF(CUR), SBUF(EVI), amt, sfAmount) != 49) REJ("float_sto");
        put_hdr(EP, (uint32_t)ledger_seq() + 1);
        cp20(EP + EP_ACC + 2, ACC); cp20(EP + EP_DST + 2, host);
        cp32(EP + EP_LID, lid);
        if (etxn_details((uint32_t)(EP + EP_ED), 138U) != 138) REJ("etxn_details");
        int64_t fee = etxn_fee_base(SBUF(EP));
        if (fee <= 0) REJ("fee");
        wbe64(EP + EP_FEE + 1, (uint64_t)fee); EP[EP_FEE + 1] = 0x40U | (EP[EP_FEE + 1] & 0x3FU);
        if (emit(SBUF(eh), SBUF(EP)) != 32) REJ("emit failed");
    }

    wbe32(dv, day); wbe64(dv + 4, (uint64_t)nspent);
    if (state_set(SBUF(dv), KEY2('D')) != 12) REJ("state D");
    if (DEG && state_set(SBUF(dd), KEY2('d')) != 13) REJ("state d");
    wbe32(hv, hz);
    if (state_set(SBUF(hv), SBUF(hk)) != 4) REJ("state H");
    { uint8_t rb[8]; wbe64(rb, (uint64_t)per); state_set(SBUF(rb), KEY2('R')); }
    {
        uint8_t tb[8]; int64_t tot = state(SBUF(tb), KEY2('T')) == 8 ? (int64_t)be64(tb) : 0;
        tot = tot ? float_sum(tot, amt) : amt; wbe64(tb, (uint64_t)tot); state_set(SBUF(tb), KEY2('T'));
        uint8_t nb[4]; uint32_t n = state(SBUF(nb), KEY2('N')) == 4 ? be32(nb) : 0; wbe32(nb, n + 1); state_set(SBUF(nb), KEY2('N'));
    }
    bal = float_sum(bal, float_negate(amt));
    if (QM) {
        if (state_set(SBUF(qr), SBUF(qrk)) != 17) REJ("Q2: state R");
        if (state_set(SBUF(qmv), SBUF(qmk)) != 12) REJ("Q2: state M");
        uint8_t ek[32], eb[4], lk[32], lv[5];
        z32(ek); ek[0] = 'Q'; ek[1] = 'E'; wbe32(eb, QEP);
        if (state_set(SBUF(eb), SBUF(ek)) != 4) REJ("Q2: state E");
        z32(lk); lk[0] = 'Q'; lk[1] = 'L'; wbe32(lv, QT1); lv[4] = 1;
        if (state_set(SBUF(lv), SBUF(lk)) != 5) REJ("Q2: state L");
    } else { uint8_t lq[4]; wbe32(lq, now); if (state_set(SBUF(lq), KEY2('Q')) != 4) REJ("state Q"); }
    if (QM) M("RESTORE Q2 acquire emitted (captain, cluster dead)")
    else if (DEG) { if (acq) M("DEGRADED acquire emitted (URITokenBuy, 1-signer mode)") else M("DEGRADED extend emitted (EVR to host, 1-signer mode)"); }
    else if (acq) M("acquire emitted (URITokenBuy, node majority)") else M("extend emitted (EVR to host, node majority)");
tail:
    {
        uint8_t out[96]; int n = 0;
        for (int i = 0; i < mlen && n < 60; ++i) { GUARD(60); out[n++] = msg[i]; }
        if (watch(bal, now)) { const char* x = " + top-up alert sent"; for (int i = 0; x[i]; ++i) { GUARD(20); out[n++] = x[i]; } }
        accept((uint32_t)out, n, 0);
    }
    return 0;
}

/* cbak: a failed extend or acquire gives back its daily-cap share and clears that lease's prepaid horizon
 * (a failed acquire leaves the token with the host, so its table row is free again by itself). */
int64_t cbak(uint32_t what) {
    _g(1, 1);
    uint8_t a[48];
    if (otxn_field(SBUF(a), sfAmount) != 48) accept(SBUF("LEASE cbak: alert"), 0);
    int failed = (what == 1);
    if (!failed) {
        uint8_t r[1] = { 0 };
        if (meta_slot(20) == 20 && slot_subfield(20, sfTransactionResult, 21) == 21 && slot(SBUF(r), 21) == 1 && r[0] != 0) failed = 1;
    }
    if (!failed) accept(SBUF("LEASE cbak: delivered"), 0);
    if (otxn_slot(30) == 30 && slot_subfield(30, sfAmount, 31) == 31) {
        int64_t amt = slot_float(31);
        uint8_t dv[12];
        z32(K); K[0] = 'L'; K[1] = 'D';
        if (amt > 0 && state(SBUF(dv), SBUF(K)) == 12) {
            int64_t s = (int64_t)be64(dv + 4);
            int64_t ns = float_sum(s, float_negate(amt));
            if (float_sign(ns)) ns = 0;
            wbe64(dv + 4, (uint64_t)ns);
            state_set(SBUF(dv), SBUF(K));
        }
        uint8_t dd[13];
        z32(K); K[0] = 'L'; K[1] = 'd';
        if (amt > 0 && state(SBUF(dd), SBUF(K)) == 13 && be32(dd) == (uint32_t)ledger_last_time() / 86400U) {
            int64_t s = (int64_t)be64(dd + 4);
            int64_t ns = float_sum(s, float_negate(amt));
            if (float_sign(ns)) ns = 0;
            wbe64(dd + 4, (uint64_t)ns);
            state_set(SBUF(dd), SBUF(K));
        }
    }
    {
        uint8_t lid[32], pn[32];
        z32(pn); pn[0] = 0x45; pn[1] = 0x56; pn[2] = 0x52; pn[3] = 0x01; pn[31] = 0x03;
        if (otxn_param(SBUF(lid), SBUF(pn)) == 32 || otxn_field(SBUF(lid), sfURITokenID) == 32) {
            uint8_t hk[32]; z32(hk); hk[0] = 'L'; hk[1] = 'H';
            for (int i = 0; GUARD(30), i < 30; ++i) hk[2 + i] = lid[i];
            state_set(0, 0, SBUF(hk));
        }
    }
    accept(SBUF("LEASE cbak: failed, cap share returned, horizon cleared"), 1);
    return 0;
}
