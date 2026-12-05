# Space Hunt

Space Hunt is a real-time multiplayer space game with real money on the line. Players buy a ticket in XAH, fly into a shared sector, collect loot, and the bank pays out what they bring back to the dock. The rules for money are enforced on-chain, not by a game server anyone has to trust.

It was designed and built together with [Grok Bot](https://grok.com): the game, the cluster, the hooks, the tests and the operations tooling.

- Site: <https://spacehunt.space>
- Game account on Xahau mainnet: `rshuntDAo3451etRiKw18juAknirjTtsnL`

## Architecture

```
 browser client ──► SH+Evr cluster (HotPocket on Evernode, 9 nodes) ──► Xahau hooks on rshunt
 (client/)          (node/)                                            (hooks/)
```

1. **Browser client** (`client/`). Plain JS and Three.js, served as a Cloudflare Pages site. It discovers cluster nodes from the on-chain roster, signs in with Xaman, buys a ticket, and plays over a WebSocket to the cluster.
2. **SH+Evr cluster** (`node/`). A deterministic game engine running as a HotPocket contract on Evernode hosts. Every node replays the same hunt and agrees on the result. Cluster members co-sign session results, manage their own Evernode leases, replace dead nodes and keep an encrypted off-chain backup.
3. **Xahau hooks on `rshunt`** (`hooks/`). Four hooks hold and move the money:
   - slot 0: the Raven hook (`41BDD78F…`, binary only, source not part of this repository)
   - slot 1: `lease-hook-v5q`, pays node leases in EVR
   - slot 2: `bank-hook-v076`, tickets, session bank, payouts, refunds; accepts only results signed by a majority of the node roster
   - slot 3: `roster-hook-v7`, the node roster and backup pointer

   Reproducible hook hashes: bank v0.7.6 `3E95B719B641F131FD7744821676A11C2D1651B03321FB30179EC2FE16DF8850`, lease v5q `2324706029C739A2572DC51D4FA278E8FA01EB928A2A819B46E41A6A5987FEEC`, roster v7 `49F5A418B84062562C4C7B7B7E72A60A3F1B5F29B4000F78BACE59495FCFE84A`.
4. **Hub server** (`server/`). The original single-host game server (`serve.mjs`, `hunt-room.mjs`). It still serves the hub, chat (`comms-server.mjs`), the Xaman ticket desk and Fair Play data (`xahau/`), and the Evergram bot (`evergram-bot/`). `server/3d/` is the legacy client it serves.

## Build and run

Requirements: Node.js 20+, and wasi-sdk 25 for the hooks.

```bash
# hooks: build and print the HookHash (compare with the hashes above)
cd hooks && npm install
export WASI_SDK=/path/to/wasi-sdk-25.0
./build.sh live/bank-hook-v076
OPT=-O2 ./build.sh live/lease-hook-v5q && OPT=-O2 ./build.sh live/roster-hook-v7
npm test                         # roster hook emulator test

# cluster node code and tests
cd ../node && npm install
npm run test:quick

# hub server (needs a .env, see .env.example)
cd ../server && npm install
cp .env.example .env             # fill in your own Xaman keys and addresses
node serve.mjs

# client: static files, serve client/ with any web server
```

## What is not in this repository

Secrets and keys, `.env` files, wallet files, player and bank state, logs, signed update metadata, private cluster settings, lease records. Seed files in `node/src/` are empty stubs (see `node/src/SEEDS.md`). The starmap and licence fixtures under `client/fixtures/` and `server/3d/fixtures/` (and the starmap copy in `node/game/live/3d/fixtures/`) are empty stubs of the same shape: the live files contain player addresses, so they are not in this repository. Large binary assets (3D models, music, sound effects, NFT ship art, icons, fonts) and third-party vendored libraries (three.js, the Evergram SDK, the jSquash codecs, the Synapse bundle) are not included; install them from their upstreams.

## Status

Live on Xahau mainnet. Internal comments are partly in Russian. Task ids like `t2400` refer to the internal work log.

## License

MIT, © 2026 MAG. See [LICENSE](LICENSE). `hooks/hookapi/` is the Xahau hook API header set, taken from the [Xahau / XRPL Hooks](https://github.com/Xahau/xahaud) upstream (see also the Hook API reference at https://xrpl-hooks.readme.io/reference/). It keeps its upstream license.
