// t1265u: nickname normalization for cross-store uniqueness (game profile + chat).
// NFKC → strip invisibles → collapse whitespace → confusable fold → strip separators → lower.

const ZW = /[\u200B-\u200D\uFEFF\u2060\u180E\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u3164\uFFA0\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

// Cyrillic / look-alikes → Latin (and digit/letter confusables)
const FOLD = new Map(Object.entries({
  'А':'A','а':'a','В':'B','Е':'E','е':'e','К':'K','к':'k','М':'M','Н':'H','О':'O','о':'o',
  'Р':'P','р':'p','С':'C','с':'c','Т':'T','т':'t','Х':'X','х':'x','Ү':'Y','ү':'y',
  'І':'I','і':'i','Ӏ':'I','ӏ':'i','Ј':'J','ј':'j','Ѕ':'S','ѕ':'s',
  'Α':'A','α':'a','Β':'B','Ε':'E','Η':'H','Ι':'I','Κ':'K','Μ':'M','Ν':'N','Ο':'O','ο':'o',
  'Ρ':'P','Τ':'T','Χ':'X','Υ':'Y',
  '０':'0','１':'1','３':'3','４':'4','５':'5','６':'6','７':'7','８':'8','９':'9',
  'Ａ':'A','Ｂ':'B','Ｃ':'C','Ｄ':'D','Ｅ':'E','Ｆ':'F','Ｇ':'G','Ｈ':'H','Ｉ':'I','Ｊ':'J',
  'Ｋ':'K','Ｌ':'L','Ｍ':'M','Ｎ':'N','Ｏ':'O','Ｐ':'P','Ｑ':'Q','Ｒ':'R','Ｓ':'S','Ｔ':'T',
  'Ｕ':'U','Ｖ':'V','Ｗ':'W','Ｘ':'X','Ｙ':'Y','Ｚ':'Z',
  'ａ':'a','ｂ':'b','ｃ':'c','ｄ':'d','ｅ':'e','ｆ':'f','ｇ':'g','ｈ':'h','ｉ':'i','ｊ':'j',
  'ｋ':'k','ｌ':'l','ｍ':'m','ｎ':'n','ｏ':'o','ｐ':'p','ｑ':'q','ｒ':'r','ｓ':'s','ｔ':'t',
  'ｕ':'u','ｖ':'v','ｗ':'w','ｘ':'x','ｙ':'y','ｚ':'z',
}));

function foldChar(ch) {
  if (FOLD.has(ch)) return FOLD.get(ch);
  // digit / letter confusables after basic fold
  if (ch === '0') return 'o';
  if (ch === '1' || ch === '|' || ch === '丨') return 'l';
  if (ch === 'I') return 'l';
  return ch;
}

/** @returns {string} empty if nothing left */
export function normalizeName(raw) {
  let s = String(raw == null ? '' : raw).normalize('NFKC');
  s = s.replace(ZW, '');
  s = s.replace(/\s+/g, ' ').trim();
  let out = '';
  for (const ch of s) {
    if (/[_\-.·•‧∙⋅]/.test(ch) || ch === ' ') continue; // separators equal
    const f = foldChar(ch);
    out += f;
  }
  return out.toLowerCase();
}

export const RESERVED_RAW = [
  'MAG', 'Lexx', 'admin', 'crew', 'экипаж', 'staff', 'support', 'moderator', 'Space Hunt',
  'SpaceHunt', 'spacehunt', 'Админ', 'Модератор',
];

export function reservedNorms(extra = []) {
  const set = new Set();
  for (const n of RESERVED_RAW.concat(extra)) {
    const k = normalizeName(n);
    if (k) set.add(k);
  }
  return set;
}

export const NAME_TAKEN_RU = 'Это имя уже занято';
export const NAME_TAKEN_EN = 'This name is already taken';
export const NAME_TAKEN = NAME_TAKEN_RU; // canonical server message (RU); client localizes via code
