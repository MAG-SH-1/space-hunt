/**
 * Live Evergram gateway adapter. Loads the encrypted bundle (wrap key
 * derived from a one-time in-memory unwrap helper), never logs secrets,
 * never reads SHEVR_RELAYER_FILE. No Xahau transactions.
 *
 * Bundle path: EVERGRAM_BUNDLE (default /var/lib/space-hunt/evergram/relayer-device.v1.bundle)
 * Wrap helper: EVERGRAM_WRAP_CMD or EVERGRAM_WRAP_FILE (a 64-hex wrap key file, mode 600).
 *
 * The wrap key is derived from the relayer seed; on install the operator
 * places a wrap-key file next to the bundle (not in PC backups).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PRODUCTION_GATEWAY, KNOWN_CHATS, CAPTAIN_ADDRESS } from './constants.mjs';
import { readBundleFile } from './keys.mjs';

const require = createRequire(import.meta.url);
const SDK = process.env.EVERGRAM_SDK || '/opt/space-hunt/evergram-bot/vendor/evergram-sdk';

export async function createLiveGateway({
  url = process.env.EVERGRAM_GATEWAY_URL || PRODUCTION_GATEWAY,
  bundlePath = process.env.EVERGRAM_BUNDLE || '/var/lib/space-hunt/evergram/relayer-device.v1.bundle',
  wrapPath = process.env.EVERGRAM_WRAP_FILE || '/var/lib/space-hunt/evergram/wrap.key',
  sdkPath = SDK,
} = {}) {
  const wrap = readFileSync(wrapPath, 'utf8').trim();
  if (wrap.length < 12) throw new Error('wrap key missing');
  const bundle = readBundleFile(bundlePath, wrap);
  const { EvergramCore } = require(sdkPath + '/dist/src/core.js');
  const { walletFromSeed } = require(sdkPath + '/dist/src/wallet.js');
  const { identityKey } = require(sdkPath + '/dist/src/identity.js');
  const { ChainFamily } = require(sdkPath + '/dist/src/proto/evergram.js');

  const wallet = walletFromSeed(bundle.walletSeed);
  if (wallet.address !== bundle.address) throw new Error('bundle address mismatch');
  const device = {
    deviceId: bundle.device.deviceId,
    devicePubHex: bundle.device.devicePubHex,
    devicePrivHex: bundle.device.devicePrivHex,
  };
  const selfKey = identityKey({ chainFamily: ChainFamily.XRPL, address: wallet.address });
  const core = new EvergramCore({
    url,
    wallet,
    device,
    platform: 'SpaceHunt-alerts',
    requestTimeoutMs: 45_000,
  });
  const chats = { ...KNOWN_CHATS };
  const registered = new Set([wallet.address, CAPTAIN_ADDRESS, bundle.address]);

  // t2243: keep an error listener for the life of the process. After
  // connect() settles the SDK removes its temporary no-op, and a later
  // emit("error") with zero listeners can throw in Node. Also log
  // disconnect/reconnect so a silent session drop is visible in the journal.
  const shortErr = (err) => {
    const code = err && err.code != null ? String(err.code).slice(0, 40) : "";
    const msg = err && err.message ? String(err.message).slice(0, 160) : "error";
    return (code ? code + " " : "") + msg;
  };
  core.on("error", (err) => console.warn("[evergram] gateway error", shortErr(err)));
  core.on("disconnected", () => console.warn("[evergram] gateway disconnected"));
  core.on("reconnecting", (attempt) => console.warn("[evergram] gateway reconnecting", attempt));
  core.on("authenticated", () => console.log("[evergram] gateway authenticated"));

  await core.connect();
  const waitKey = async (chatId, ms = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (core.getChat(chatId) && core.symKeys?.get?.(chatId)) return;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('chat key not ready');
  };

  let reconnecting = null;
  async function reconnect() {
    if (reconnecting) return reconnecting;
    reconnecting = (async () => {
      try { core.close(); } catch {}
      await core.connect();
    })();
    try {
      await reconnecting;
    } finally {
      reconnecting = null;
    }
  }

  return {
    url,
    isRegistered(addr) { return registered.has(addr); },
    async ensureChat(address) {
      if (chats[address]) return chats[address];
      const other = identityKey({ chainFamily: ChainFamily.XRPL, address });
      const created = await core.createChat('one-on-one', [selfKey, other]);
      const chatId = created.chat?.chatId;
      if (!chatId) {
        const err = new Error(created.status?.code || created.status?.message || 'no chat');
        err.code = created.status?.code || 'no chat';
        throw err;
      }
      chats[address] = chatId;
      registered.add(address);
      await waitKey(chatId);
      return chatId;
    },
    async sendMessage(chatId, text) {
      await waitKey(chatId);
      // t1899: SEND is not idempotent. A missing delivery ACK must not be
      // treated as failure (that caused ~60 "Space Hunt is online" copies
      // per hour). ACK is best-effort.
      // t2243: a delivery event with status.ok=false is a real NACK, not
      // an accept. The previous return always set accepted:true and folded
      // ok=false into acked:true, so NACKs were logged as sent with no
      // suffix and never retried. Listen before send so a fast ACK is not
      // missed; still wait for msgId before matching.
      let sent = null;
      const delivery = await new Promise((resolve, reject) => {
        let settled = false;
        let timer = null;
        const finish = (result) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          core.off("delivery", onD);
          resolve(result);
        };
        const onD = (ev) => {
          if (!sent || ev.msgId !== sent.msgId) return;
          if (ev.eventType && ev.eventType !== "SEND") return;
          const ok = ev.status?.ok === true;
          const raw = ev.status?.code != null ? String(ev.status.code) : (ok ? "OK" : "NACK");
          finish({ ok, code: raw.slice(0, 80) });
        };
        core.on("delivery", onD);
        timer = setTimeout(() => finish(null), 20000);
        core.sendMessage(chatId, text).then((r) => {
          sent = r;
        }).catch((err) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          core.off("delivery", onD);
          reject(err);
        });
      });
      // timeout: accepted true (t1899). NACK: accepted false. ok: accepted true.
      const acked = delivery !== null;
      const ok = delivery?.ok === true;
      const code = delivery && delivery.code ? delivery.code : null;
      return {
        accepted: delivery === null || ok,
        delivered: ok,
        acked,
        statusOk: delivery === null ? null : ok,
        statusCode: code,
        msgId: sent && sent.msgId,
        chatId,
      };
    },
    reconnect,
    close() { try { core.close(); } catch {} },
    markRegistered(addr) { registered.add(addr); },
  };
}
