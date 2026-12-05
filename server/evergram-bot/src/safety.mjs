import { LOCAL_DEV_GATEWAY } from './constants.mjs';

const LIVE_HINTS = [
  /^wss:/i,
  /evergram\.app/i,
  /localhost:9000/i,
];

export function looksLikeLiveGateway(url) {
  if (!url || typeof url !== 'string') return false;
  if (url.startsWith('mock:')) return false;
  return LIVE_HINTS.some((re) => re.test(url));
}

/**
 * Live connections (including the official local-dev URL and any wss host)
 * are refused unless the captain later grants an explicit run.
 * Relayer key files are never read by this module.
 */
export function assertLiveAllowed({ url, allowLive, relayerFile } = {}) {
  if (relayerFile) {
    const err = new Error('refusing to read a relayer key file in this build');
    err.code = 'RELAYER_FILE_FORBIDDEN';
    throw err;
  }
  if (!looksLikeLiveGateway(url)) return;
  if (allowLive === true) return;
  const err = new Error('refusing live Evergram connect without the captain\'s «да»');
  err.code = 'LIVE_REFUSED';
  throw err;
}

export function defaultGatewayUrl() {
  return LOCAL_DEV_GATEWAY;
}
