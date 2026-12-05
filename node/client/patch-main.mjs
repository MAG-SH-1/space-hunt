// node client/patch-main.mjs <live main.js copy> <out>  — writes a patched COPY (never edits in place); refuses if the anchor line
// is missing or not unique (live file changed -> re-check by hand).
import { readFileSync, writeFileSync } from 'node:fs';
export const ANCHOR = 'let ws; try { ws = new WebSocket(url); } catch (_) {';
export const REPLACED = 'let ws; try { ws = window.SH_CLUSTER ? window.SH_CLUSTER.socket(url) : new WebSocket(url); } catch (_) {';
export function patchMain(src) {
  const n = src.split(ANCHOR).length - 1;
  if (n !== 1) throw new Error('anchor found ' + n + ' times (expected 1)');
  return src.replace(ANCHOR, REPLACED);
}
if (import.meta.url === 'file://' + process.argv[1]) { const [, , inp, out] = process.argv; if (!inp || !out || inp === out) { console.error('usage: patch-main.mjs <in> <out> (out != in)'); process.exit(2); } writeFileSync(out, patchMain(readFileSync(inp, 'utf8'))); console.log('patched copy ->', out); }
