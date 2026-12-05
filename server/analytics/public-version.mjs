// t1282u: public game version + player changelog. No auth, no private metadata.
import { readReleaseHistory } from './release-history.mjs';

export function publicVersionPayload(releases, network) {
  if (!Array.isArray(releases) || !releases.length) throw Error('no releases');
  const latest = releases[0];
  if (!latest || typeof latest.version !== 'string' || !latest.version) throw Error('no version');
  return {
    version: latest.version,
    date: latest.date || null,
    network: network || null,
    releases,
  };
}

export async function readPublicVersion(network) {
  return publicVersionPayload(await readReleaseHistory(), network);
}
