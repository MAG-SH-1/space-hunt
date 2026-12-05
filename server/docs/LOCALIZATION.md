# Space Hunt display-language policy (t1126)

English is the public/default language, including first paint and unauthenticated sign-in. Never infer Russian from navigator language, a query, storage or a claimed address. Only live server-verified exact wallets rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN and rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto can choose EN/RU. This capability is separate from MAG-only hull privileges and Lexx's analytics-only gameplay restriction.

`GET/POST /api/player-language` verifies the existing native session using address+sid headers, rechecks after reading a POST, and persists only a language patch into the existing per-wallet profile. Ordinary players are forced EN, including direct API attempts. Unknown profile rows/settings are preserved; corrupt/unreadable stores reject writes rather than overwriting history. Logout/account changes reset to EN before async responses. Browser DOM/JavaScript is not a security boundary.

## Mandatory for every future user-facing addition/change

1. Add/update BOTH `locales/en.json` and `locales/ru.json`, with identical keys and `{pN}` placeholders. English must be natural, Russian must use consistent game terminology. Never translate protocol/status identifiers, addresses, brands, user-authored text or immutable NFT metadata.
2. Prefer `SpaceHuntI18n.t(key,args)` with textContent. `ht` escapes catalog text but preserves the already-escaped/intentional-HTML argument contract of legacy fragments: NEVER pass raw user input to an HTML sink. New user content must use textContent or explicit escaping and `data-user-content`.
3. Human descriptions arriving from the server must be localized at a display boundary, including composed channel/rank/evidence strings. Keep stored/wire codes and financial records unchanged. Raw technical operator log text may remain technical.
4. Run `node locales/build.mjs`; commit/deploy the JSON resources and generated catalog/runtime together. `runtime-core.js` is the runtime source. Do not hand-edit generated `catalog.mjs`/`runtime.js`.
5. Run the six `verification-localization/test-*.mjs` suites. The resource test checks both-language parity/interpolation, all current static key references and all-key rendering. Update the surface inventory/coverage classification; do not treat a zero-Cyrillic grep as semantic completeness.
6. Review EN and fixture-verified RU at desktop and narrow/touch sizes. Do not manufacture production sessions, sign in as an admin by reading session files, or trigger real payments. Existing game/payment state must survive a language-only refresh.

Existing Russian outside catalogs is deliberately classified: developer comments (including GLSL), shared simulation/type/error/hull display values translated at UI sinks, server human-message sources translated at UI sinks, tests/fixtures, proper names and immutable metadata. Third-party/external Xaman UI and player text are not ours to translate. Unknown technical errors and raw log details are not relabeled into financial facts.

The current source baseline has no service-worker registration or worker file in the inspected application source. JS/MJS/HTML are already no-store; the main, chat and locale entry assets are versioned. If a worker is introduced later, version its complete asset cache atomically and never cache authenticated language/profile/finance responses.
