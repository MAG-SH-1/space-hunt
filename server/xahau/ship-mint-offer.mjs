// Минт NFT корабля через Xaman SignRequest (капитан t673u): QR = готовый Payment, игрок только подтверждает.
// t1887: Payment.Account is locked to the signed-in session wallet; Amount in drops; NetworkID from the mint profile.
// The mint hook needs only the exact AMOUNT drops of XAH on the issuer — it reads neither a memo nor a DestinationTag.
// A new request cancels the previous Xaman payload (deletePayload) so two 1000 XAH requests are not left payable.
// Ключи Xumm у вызывающего. Staged until space-hunt restarts.
import { TESTNET_SHIP_ISSUER } from './ship-nfts.mjs';
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
import {SHIP_MINT_DROPS,SHIP_MINT_NETWORK_ID,SHIP_MINT_ISSUER_EXPECTED} from './ship-mint-price.mjs';   // t1762: profile (testnet | mainnet rMint)
import {localeMessage} from '../locales/server.mjs';
export {SHIP_MINT_DROPS,SHIP_MINT_NETWORK_ID};

export function buildShipMintPayload({ issuer = SHIP_MINT_ISSUER_EXPECTED, drops = SHIP_MINT_DROPS, networkId = SHIP_MINT_NETWORK_ID, account = '' } = {}) {
  if (!R_ADDR.test(issuer)) throw new Error('issuer address');
  if(String(drops)!==SHIP_MINT_DROPS)throw Error('mint-wrong-amount');
  if(networkId!==SHIP_MINT_NETWORK_ID)throw Error('mint-wrong-network');
  if(!R_ADDR.test(account))throw Error('mint-session-required');
  return { TransactionType: 'Payment', Account: account, Destination: issuer, Amount: String(drops), NetworkID: networkId };
}

// xumm: { createPayload, getPayload } | null; tokenOf(address) → user_token после SignIn (пуш в Xaman) | null
export function createShipMint({ xumm, tokenOf = () => null, issuer = process.env.SHIP_MINT_ISSUER || SHIP_MINT_ISSUER_EXPECTED,
  drops = SHIP_MINT_DROPS, networkId = SHIP_MINT_NETWORK_ID, priceCheck = async()=>({ready:false,error:'mint-price-not-ready'}), log = () => {}, ttlMs = 15 * 60 * 1000, minGapMs = 2000 } = {}) {
  const live = !!(xumm && xumm.createPayload && xumm.getPayload);
  const byUuid = new Map(), lastStart = new Map();
  const xah = Number(drops) / 1e6;
  const gc = () => { const now = Date.now(); for (const [k, v] of byUuid) if (now - v.at > ttlMs) byUuid.delete(k); for (const [k, t] of lastStart) if (now - t > 60000) lastStart.delete(k); };
  let price={ready:false,error:'mint-price-not-ready'};
  const info = () => ({ live, issuer, drops: String(drops), xah, networkId,priceReady:price.ready,priceError:price.error||null,authoritativeDrops:price.authoritativeDrops??null });
  async function readiness(){price=await priceCheck();return info();}
  async function start({ ip = '', address = '', language='en', prevUuid = '' } = {}) {
    if (!live) return { ...info(), error: 'not-live' };
    price=await priceCheck({fresh:true});if(!price.ready)return{...info(),error:'mint-price-not-ready'};
    if(!R_ADDR.test(address))return{...info(),error:'mint-session-required'};
    gc();
    const now = Date.now();
    if (ip && now - (lastStart.get(ip) || 0) < minGapMs) return { ...info(), error: 'slow-down' };
    lastStart.set(ip, now);
    const old = String(prevUuid || '');
    if (old) {
      const rec = byUuid.get(old);
      if (rec && !rec.done) rec.done = { live, uuid: old, status: 'rejected' };
      try { if (xumm.deletePayload) await xumm.deletePayload(old); } catch (_) {}
    }
    const userToken = tokenOf(address);
    const p = await xumm.createPayload(buildShipMintPayload({ issuer, drops, networkId, account: address }), {
      instruction: localeMessage('xaman.mint',{p0:xah},language),
      expire: 10, userToken,
    });
    byUuid.set(p.uuid, { at: now, done: null });
    log(`[ship-mint] SignRequest ${p.uuid}${p.pushed ? ' · push' : ''}`);
    return { ...info(), uuid: p.uuid, web: p.web, qr: p.qr, deeplink: p.deeplink, pushed: !!p.pushed, ws: p.ws || `wss://xumm.app/sign/${p.uuid}` };   // t745u: payload websocket — живой opened/signed в браузере
  }
  async function poll(uuid) {
    if (!live) return { ...info(), error: 'not-live' };
    uuid = String(uuid || '');
    const rec = byUuid.get(uuid);
    if (!rec) return { live, uuid, status: 'unknown' };
    if (rec.done) return rec.done;
    const j = await xumm.getPayload(uuid);
    const meta = (j && j.meta) || {}, resp = (j && j.response) || {};
    let out = null;
    if (meta.signed) out = { live, uuid, status: 'signed', account: resp.account || null, txid: resp.txid || null, dispatched: resp.dispatched_result || null };
    else if (meta.cancelled || (meta.signed === false && meta.resolved)) out = { live, uuid, status: 'rejected' };
    else if (meta.expired) out = { live, uuid, status: 'expired' };
    if (out) { rec.done = out; return out; }
    return { live, uuid, status: meta.opened ? 'opened' : 'pending' };
  }
  return { live, info, readiness, start, poll };
}
