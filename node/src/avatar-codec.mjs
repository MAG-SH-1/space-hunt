// t2300c (display only): avatar image processing on the cluster nodes, same result as DO comms-server avatarSet() (t1244u):
//   PNG/JPEG/WebP <= 5 MB, >= 32x32 -> EXIF orientation applied (JPEG) -> centre square crop -> 256x256 and 64x64 WebP q80,
//   no metadata (EXIF/GPS/XMP/ICC are never copied: the WebP is encoded fresh from pixels).
// DO used sharp (native libvips); the nodes have no native modules, so this uses the jsquash/squoosh WebAssembly codecs
// (Apache-2.0, vendored in src/vendor/jsquash, see VERSIONS.txt). Bytes differ from sharp's, the shape of the result does not.
// Not part of hunt-core / the state hash: only one node encodes an upload, the others replicate the resulting bytes (avatar-store.mjs).
import { readFileSync } from 'node:fs';
const V = new URL('./vendor/jsquash/', import.meta.url);
const wasm = f => new WebAssembly.Module(readFileSync(new URL(f, V)));
if (!globalThis.ImageData) globalThis.ImageData = class ImageData { constructor(data, width, height) { this.data = data; this.width = width; this.height = height; } };
export const AV = { maxBytes: 5 * 1024 * 1024, sizes: [256, 64], quality: 80, perDay: 5, minSide: 32, maxPixels: 16e6 };   // DO maxPixels 50e6; the site shrinks to <= 2048 px first
export function sniffImage(b) {   // same as DO sniffImage
  if (!b || b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { fmt: 'png', mime: 'image/png', ext: 'png' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { fmt: 'jpeg', mime: 'image/jpeg', ext: 'jpg' };
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { fmt: 'webp', mime: 'image/webp', ext: 'webp' };
  return null;
}
// header-only size (before any decode, so a decompression bomb is refused without allocating pixels)
export function dimsOf(b, fmt) {
  try {
    if (fmt === 'png') { if (b.toString('latin1', 12, 16) !== 'IHDR') return null; return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; }
    if (fmt === 'jpeg') { let o = 2; while (o + 9 < b.length) { if (b[o] !== 0xff) { o++; continue; } const m = b[o + 1]; if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { o += 2; continue; } const n = b.readUInt16BE(o + 2);
      if ((m >= 0xc0 && m <= 0xcf) && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(o + 5), w: b.readUInt16BE(o + 7) }; o += 2 + n; } return null; }
    if (fmt === 'webp') { const id = b.toString('latin1', 12, 16);
      if (id === 'VP8 ') { if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null; return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff }; }
      if (id === 'VP8L') { if (b[20] !== 0x2f) return null; const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
      if (id === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) }; return null; }
  } catch { return null; }
  return null;
}
// a finished avatar file: RIFF/WEBP with only image chunks and exactly size x size (checked on every replicated blob)
export function checkAvatarWebp(b, size) {
  if (!Buffer.isBuffer(b) || b.length < 30 || b.length > 512 * 1024 || sniffImage(b)?.fmt !== 'webp' || b.readUInt32LE(4) + 8 !== b.length) return false;
  let o = 12; while (o + 8 <= b.length) { const id = b.toString('latin1', o, o + 4), n = b.readUInt32LE(o + 4); if (!['VP8 ', 'VP8L', 'VP8X', 'ALPH'].includes(id)) return false; o += 8 + n + (n & 1); }
  if (o !== b.length) return false; const d = dimsOf(b, 'webp'); return !!d && d.w === size && d.h === size;
}
let ready = null, M = null;
export function initCodecs() {
  if (!ready) ready = (async () => {
    const inst = (factory, mod) => factory({ noInitialRun: true, instantiateWasm: (imports, cb) => { const i = new WebAssembly.Instance(mod, imports); cb(i); return i.exports; } });
    const [{ default: enc }, { default: dwebp }, { default: djpeg }, png, rs] = await Promise.all([import('./vendor/jsquash/webp_enc.js'), import('./vendor/jsquash/webp_dec.js'), import('./vendor/jsquash/mozjpeg_dec.js'), import('./vendor/jsquash/squoosh_png.js'), import('./vendor/jsquash/squoosh_resize.js')]);
    png.initSync(wasm('squoosh_png_bg.wasm')); rs.initSync(wasm('squoosh_resize_bg.wasm'));
    M = { enc: await inst(enc, wasm('webp_enc.wasm')), dwebp: await inst(dwebp, wasm('webp_dec.wasm')), djpeg: await inst(djpeg, wasm('mozjpeg_dec.wasm')), png, rs };
    return M;
  })();
  return ready;
}
// JPEG EXIF orientation (1..8) from APP1, like sharp .rotate()
export function jpegOrientation(b) {
  let o = 2; while (o + 4 < b.length && b[o] === 0xff) { const m = b[o + 1], n = b.readUInt16BE(o + 2);
    if (m === 0xe1 && b.toString('latin1', o + 4, o + 10) === 'Exif\0\0') { const t = o + 10, le = b.toString('latin1', t, t + 2) === 'II', r16 = x => le ? b.readUInt16LE(x) : b.readUInt16BE(x), r32 = x => le ? b.readUInt32LE(x) : b.readUInt32BE(x);
      try { const ifd = t + r32(t + 4), cnt = r16(ifd); for (let i = 0; i < cnt; i++) { const e = ifd + 2 + i * 12; if (r16(e) === 0x0112) { const v = r16(e + 8); return v >= 1 && v <= 8 ? v : 1; } } } catch {} return 1; }
    if (m === 0xda) break; o += 2 + n; }
  return 1;
}
export function orient(img, o) {   // reference EXIF transform (tests compare the decoder with it) -> new {data,width,height}
  if (o === 1) return img; const { width: w, height: h, data: s } = img, swap = o >= 5, W = swap ? h : w, H = swap ? w : h, d = new Uint8ClampedArray(W * H * 4), s32 = new Uint32Array(s.buffer, s.byteOffset, w * h), d32 = new Uint32Array(d.buffer);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let X, Y;
    switch (o) { case 2: X = w - 1 - x; Y = y; break; case 3: X = w - 1 - x; Y = h - 1 - y; break; case 4: X = x; Y = h - 1 - y; break; case 5: X = y; Y = x; break; case 6: X = h - 1 - y; Y = x; break; case 7: X = h - 1 - y; Y = w - 1 - x; break; default: X = y; Y = w - 1 - x; }
    d32[Y * W + X] = s32[y * w + x]; }
  return { data: d, width: W, height: H };
}
function cropSquare(img) { const { width: w, height: h } = img, side = Math.min(w, h), sx = Math.floor((w - side) / 2), sy = Math.floor((h - side) / 2); if (w === h) return img;
  const s32 = new Uint32Array(img.data.buffer, img.data.byteOffset, w * h), d = new Uint8ClampedArray(side * side * 4), d32 = new Uint32Array(d.buffer);
  for (let y = 0; y < side; y++) d32.set(s32.subarray((sy + y) * w + sx, (sy + y) * w + sx + side), y * side); return { data: d, width: side, height: side }; }
const ENC = { quality: 80, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60, filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0, preprocessing: 0, autofilter: 0,
  partition_limit: 0, alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, lossless: 0, exact: 0, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0 };
// raw upload -> {out:{256:Buffer,64:Buffer}} | {error, code}   (codes as DO; English texts like the rest of the node comms API)
export async function makeAvatar(buf) {
  if (!buf || !buf.length) return { error: 'Empty file', code: 400 };
  if (buf.length > AV.maxBytes) return { error: 'Image is larger than 5 MB', code: 413 };
  const kind = sniffImage(buf); if (!kind) return { error: 'PNG, JPEG or WebP only', code: 415 };
  const dm = dimsOf(buf, kind.fmt); if (!dm || !dm.w || !dm.h) return { error: 'The file is damaged or not an image', code: 415 };
  if (dm.w * dm.h > AV.maxPixels) return { error: 'The file is damaged or not an image', code: 415 };
  if (Math.min(dm.w, dm.h) < AV.minSide) return { error: 'Image is smaller than 32×32', code: 400 };
  let m; try { m = await initCodecs(); } catch (e) { return { error: 'Images are temporarily unavailable', code: 503, why: String(e && e.message).slice(0, 80) }; }
  try {
    let img = kind.fmt === 'png' ? m.png.decode(new Uint8Array(buf)) : kind.fmt === 'jpeg' ? m.djpeg.decode(new Uint8Array(buf), true) : m.dwebp.decode(new Uint8Array(buf));
    const ori = kind.fmt === 'jpeg' ? jpegOrientation(buf) : 1, ew = ori >= 5 ? dm.h : dm.w, eh = ori >= 5 ? dm.w : dm.h;   // mozjpeg (2nd arg true) applies the EXIF orientation itself
    if (!img || !img.width || !img.height || img.width !== ew || img.height !== eh) return { error: 'The file is damaged or not an image', code: 415 };
    img = { data: new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.byteLength), width: img.width, height: img.height };
    img = cropSquare(img);
    const out = {};
    for (const z of AV.sizes) {
      const px = img.width === z ? img.data : m.rs.resize(new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength), img.width, img.height, z, z, 3, true, true);
      const r = m.enc.encode(px, z, z, ENC); if (!r) throw new Error('encode');
      out[z] = Buffer.from(r.buffer ? new Uint8Array(r.buffer, r.byteOffset, r.byteLength) : r);
      if (!checkAvatarWebp(out[z], z)) throw new Error('bad output');
    }
    return { out };
  } catch (e) { return { error: 'The file is damaged or not an image', code: 415, why: String(e && e.message).slice(0, 80) }; }
}
// t2835 item 4: chat / ticket picture -> {out:{full:Buffer, thumb:Buffer, w, h, tw, th}} | {error, code}. Always re-encoded to WebP (EXIF / GPS /
// metadata dropped, as DO sharp did), longest side <= IMG.maxSide, thumb longest side <= IMG.thumb. Same codecs as the avatars (WASM, no native).
export const IMG = { types: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 5 * 1024 * 1024, perMsg: 3, perDay: 10, maxSide: 1600, thumb: 360, maxPixels: 16e6 };
const fit = (w, h, max) => { const k = Math.min(1, max / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; };
export async function makeImage(buf) {
  if (!buf || !buf.length) return { error: 'Empty file', code: 400 };
  if (buf.length > IMG.maxBytes) return { error: 'Image is larger than 5 MB', code: 413 };
  const kind = sniffImage(buf); if (!kind) return { error: 'PNG, JPEG or WebP only', code: 415 };
  const dm = dimsOf(buf, kind.fmt); if (!dm || !dm.w || !dm.h || dm.w * dm.h > IMG.maxPixels) return { error: 'The file is damaged or not an image', code: 415 };
  let m; try { m = await initCodecs(); } catch (e) { return { error: 'Images are temporarily unavailable', code: 503, why: String(e && e.message).slice(0, 80) }; }
  try {
    let img = kind.fmt === 'png' ? m.png.decode(new Uint8Array(buf)) : kind.fmt === 'jpeg' ? m.djpeg.decode(new Uint8Array(buf), true) : m.dwebp.decode(new Uint8Array(buf));
    if (!img || !img.width || !img.height) return { error: 'The file is damaged or not an image', code: 415 };
    const src = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength), out = { w: 0, h: 0, tw: 0, th: 0 };
    for (const [k, max] of [['full', IMG.maxSide], ['thumb', IMG.thumb]]) {
      const [W, H] = fit(img.width, img.height, max), px = W === img.width && H === img.height ? src : m.rs.resize(src, img.width, img.height, W, H, 3, true, true);
      const r = m.enc.encode(px, W, H, ENC); if (!r) throw new Error('encode');
      out[k] = Buffer.from(r.buffer ? new Uint8Array(r.buffer, r.byteOffset, r.byteLength) : r);
      if (k === 'full') { out.w = W; out.h = H; } else { out.tw = W; out.th = H; }
    }
    return { out };
  } catch (e) { return { error: 'The file is damaged or not an image', code: 415, why: String(e && e.message).slice(0, 80) }; }
}
