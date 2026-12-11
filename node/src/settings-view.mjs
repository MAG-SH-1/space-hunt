// t2758 (Lexx 14:58): read-only view of the settings this node RUNS (signed envelope or owner cluster.json), so the box can see v76+ without
// the envelope file. No secrets: keys that look secret are dropped, and string values that look like a seed / 32-byte private hex are masked.
// /health gets the short brief (settingsInfo); GET /api/settings returns the brief + the redacted settings (ops, session, timing, game, lead, peers...).
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { settingsDigest } from './cluster-settings.mjs';
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
export const SECRET_KEY = /secret|seed|priv|password|passphrase|mnemonic|token|apikey|api_key|xumm|cloudflare|\benv\b|credential|auth_?key/i;
const SEEDLIKE = /^s[1-9A-HJ-NP-Za-km-z]{24,34}$/, HEX64 = /^(0x)?[0-9a-fA-F]{64}$/;   // 66-hex ED/02/03-prefixed public keys stay visible
export function redact(v, path = '') {
  if (Array.isArray(v)) return v.map((x, i) => redact(x, path + '[' + i + ']'));
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) { if (SECRET_KEY.test(k)) { o[k] = '[redacted]'; continue; } o[k] = redact(v[k], path + '.' + k); } return o; }
  if (typeof v === 'string' && (SEEDLIKE.test(v) || HEX64.test(v))) return '[redacted]';
  return v;
}
export function settingsBrief(settings, { from = null, envelope = null } = {}) {
  if (!settings) return { v: null, from };
  const c = canon(settings);
  return { v: settings.v || 0, rev: settings.rev ?? null, from, digest: Buffer.from(settingsDigest(settings)).toString('hex'), sha256: createHash('sha256').update(c).digest('hex'),
    bytes: Buffer.byteLength(c), sigSlots: envelope && Array.isArray(envelope.sigs) ? [...new Set(envelope.sigs.map(s => s.slot))].sort((a, b) => a - b) : null,
    peers: Array.isArray(settings.peers) ? settings.peers.length : null, opsSha256: settings.ops ? createHash('sha256').update(canon(settings.ops)).digest('hex') : null,
    autonomousSince: settings.autonomousSince || null };
}
export function settingsView(settings, opts = {}) { return { ...settingsBrief(settings, opts), settings: settings ? redact(settings) : null }; }
export function readEnvelope(file) { try { return file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch { return null; } }
