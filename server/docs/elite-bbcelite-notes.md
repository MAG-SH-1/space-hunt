# Elite generation notes (from elite.bbcelite.com)

Source: https://elite.bbcelite.com/ — Mark Moxon commentary on original 6502 Elite.
Useful deep dives:
- https://elite.bbcelite.com/deep_dives/twisting_the_system_seeds.html
- https://elite.bbcelite.com/deep_dives/generating_system_data.html
- https://elite.bbcelite.com/deep_dives/galaxy_and_system_seeds.html
- https://elite.bbcelite.com/deep_dives/generating_system_names.html

## Core
- 3×16-bit seeds (s0, s1, s2). Galaxy 1 start: 0x5A4A, 0x0248, 0xB753 (Tibedied).
- Twist (tribonacci mod 65536): s0'=s1; s1'=s2; s2'=s0+s1+s2.
- Next system = 4 twists. 256 systems × 8 galaxies.
- Next galaxy = rotate-left each of the 6 seed bytes.

## Data from seeds (for our hunt)
| Field | From |
| Economy 0–7 | bits 0–2 of s0_hi (rich/avg/poor/mainly × industrial/agri) |
| Government 0–7 | bits 3–5 of s1_lo |
| Tech 0–14 | flipped_economy + (s1_hi & 3) + floor(gov/2) |
| Population×10 | tech*4 + economy + gov + 1 |
| Productivity | (flipped_economy+3)*(gov+4)*pop*8 → use as **wealth weight W** for live coin share |
| Chart X | s1_hi |
| Chart Y | s0_hi >> 1 |
| Name | digrams from further twists (cpl) |

## Our adaptation
- Static card: name, coords, economy, gov, tech, W from productivity (or economy-derived).
- Live coins: separate server state; W only sets share of pool P.
- Do not copy Elite trademarks/assets; algorithms are the useful part.
- Optional: own base seeds (not Lave galaxy) so names differ from classic Elite.

## Implemented in gen.js v2 (2026-10-26)
- twist, 4 twists per system, 64 systems per day-galaxy.
- systemData = TT24 (eco with anarchy/feudal fix, gov, tech with rounded-up gov/2, pop, productivity, radius), chart x/y.
- systemName = cpl: QQ16 token table `ALLEXEGEZACEBISOUSESARMAINDIREA?ERATENBERALAVETIEDORQUANTEISRION`, 3 or 4 pairs by s0_lo bit 6.
- species = TT25 (translated to Russian).
- Self-test on Elite galaxy-1 seeds reproduces Tibedied…Lave and Lave's data (test-determinism.js). Game uses own seeds:
  `h1=FNV1a("XAH-HUNT-v2|<date>|s01"), h2=FNV1a("XAH-HUNT-v2|<date>|s2")`, `s0=h1&FFFF, s1=h1>>>16, s2=h2&FFFF`.
  2026-10-26 → C260 14F9 2CEB.
- weight W = normalised productivity; baseTreasure is an MVP placeholder, live pool overlays later.
- Run: `node serve.mjs` → http://localhost:8080/ (2D) and /3d/ (3D).
