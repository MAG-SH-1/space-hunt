# 3D client patch (STAGED, not applied to the live client)

Live 3D `main.js` (read-only copy checked: /tmp/live3d/main.js, 636 KB, line 5738; exact live path + sha to be pinned by the install package). One line plus a loader:

```diff
-  let ws; try { ws = new WebSocket(url); } catch (_) { noSectorFallback(globalThis.SpaceHuntI18n.t("m0335")); return; }
+  let ws; try { ws = window.SH_CLUSTER ? window.SH_CLUSTER.socket(url) : new WebSocket(url); } catch (_) { noSectorFallback(globalThis.SpaceHuntI18n.t("m0335")); return; }
```

Loader (new file `cluster/boot.js` next to main.js, loaded before main.js only when `/cluster/nodes.json` has `"enabled": true`):

```js
import { makeShCluster } from './cluster-socket.js';
const cfg = await (await fetch('/cluster/nodes.json', { cache: 'no-store' })).json();
if (cfg.enabled) window.SH_CLUSTER = await makeShCluster({ address: HOME_ADDRESS, onControl: m => m.t === 'ticket-request' && openClusterTicket(m), onStatus: showClusterStatus });
```

- `nodes.json`: `{ "enabled": false, "nodes": ["wss://n1.example:36525/play", ...] }` — `enabled:false` = live server as today (rollback = flip the flag).
- `openClusterTicket` POSTs `{sid, pubHex}` to `/api/cluster-ticket` (xaman-ticket-endpoint.mjs) and opens the Xaman link/QR.
- Status texts: `i18n-cluster.json` (EN + RU), keys mapped from ClusterSocket statuses.
- CSP: `connect-src` must list the node hosts (option A) or keep `'self'` only (option B, Caddy relay). Today: `'self' wss://spacehunt.space wss://www.spacehunt.space https:` — node wss would be BLOCKED.
