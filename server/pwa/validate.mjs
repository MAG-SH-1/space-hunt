// Lexx: our own re-implementation of the AppLoader consensus format rules
// (xahaud appLoader::validate, as documented on xahau.network and in §P1 of our notes):
// non-empty, <=4096 bytes, strict UTF-8, no C0 controls except TAB/LF/FF/CR (and no DEL),
// optional BOM + whitespace, then "<!doctype<ws>" or "<html" + (ws|>|/),
// a real <html element, and the LAST "</html ... >" followed only by whitespace.
export const LIMIT = 4096;
const WS = new Set([9, 10, 12, 13, 32]);
export function checkAppLoader(bytes) {
  const b = Buffer.from(bytes);
  if (!b.length) return 'empty';
  if (b.length > LIMIT) return `tooLarge (${b.length} > ${LIMIT})`;
  try { new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return 'badUTF8'; }
  if (b.some(c => (c < 32 && !WS.has(c)) || c === 127)) return 'badControlChar';
  const s = b.toString('latin1').toLowerCase(); // byte-wise, ASCII-lowercased
  let i = s.startsWith('\xef\xbb\xbf') ? 3 : 0;
  while (i < s.length && WS.has(s.charCodeAt(i))) i++;
  const endTag = c => WS.has(c) || c === 62 || c === 47;
  const dt = s.startsWith('<!doctype', i) && WS.has(s.charCodeAt(i + 9));
  const ht = s.startsWith('<html', i) && endTag(s.charCodeAt(i + 5));
  if (!dt && !ht) return 'noDoctype';
  let o = i;
  for (;;) { o = s.indexOf('<html', o); if (o < 0) return 'noHtmlElement'; if (endTag(s.charCodeAt(o + 5))) break; o++; }
  let closeEnd = -1;
  for (let p = s.indexOf('</html', o); p >= 0; p = s.indexOf('</html', p + 1)) {
    let j = p + 6; while (j < s.length && WS.has(s.charCodeAt(j))) j++;
    if (s[j] === '>') closeEnd = j + 1;
  }
  if (closeEnd < 0) return 'unclosed';
  for (let k = closeEnd; k < s.length; k++) if (!WS.has(s.charCodeAt(k))) return 'trailingGarbage';
  return 'ok';
}
