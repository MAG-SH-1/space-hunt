// test helper: synthetic PNG / JPEG / WebP inputs (pixels -> real encoders). PNG/WebP via the vendored codecs; JPEG via the box-only
// @jsquash/jpeg encoder in /workspace/t2300c-avatars/wasm-try (tests only, never shipped).
import { readFileSync } from 'node:fs';
import { initCodecs } from '../src/avatar-codec.mjs';
export function pixels(w, h, seed = 1) { const d = new Uint8ClampedArray(w * h * 4); let x = seed * 2654435761 >>> 0;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const o = (y * w + i) * 4; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    d[o] = (i * 255 / w) | 0; d[o + 1] = (y * 255 / h) | 0; d[o + 2] = (x & 63) + (seed * 37 & 127); d[o + 3] = 255; }
  return d; }
export async function png(w, h, seed) { const m = await initCodecs(); return Buffer.from(m.png.encode(new Uint8Array(pixels(w, h, seed).buffer), w, h, 8)); }
export async function webp(w, h, seed) { const m = await initCodecs(); const r = m.enc.encode(pixels(w, h, seed), w, h, { quality: 75, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60, filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0, preprocessing: 0, autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, lossless: 0, exact: 0, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0 }); return Buffer.from(r.buffer ? new Uint8Array(r.buffer, r.byteOffset, r.byteLength) : r); }
let jenc = null;
export async function jpeg(w, h, seed, { orientation = 0 } = {}) {
  if (!jenc) { const J = '/workspace/t2300c-avatars/wasm-try/node_modules/@jsquash/jpeg/'; const { default: f } = await import(J + 'codec/enc/mozjpeg_enc.js'); const mod = new WebAssembly.Module(readFileSync(J + 'codec/enc/mozjpeg_enc.wasm'));
    jenc = await f({ noInitialRun: true, instantiateWasm: (imp, cb) => { const i = new WebAssembly.Instance(mod, imp); cb(i); return i.exports; } }); }
  const { defaultOptions } = await import('/workspace/t2300c-avatars/wasm-try/node_modules/@jsquash/jpeg/meta.js');
  let b = Buffer.from(jenc.encode(pixels(w, h, seed), w, h, { ...defaultOptions, quality: 80 }));
  if (orientation) {   // insert APP1 Exif (II, IFD0 with one Orientation entry) right after SOI
    const t = Buffer.alloc(26); t.write('II', 0, 'latin1'); t.writeUInt16LE(42, 2); t.writeUInt32LE(8, 4); t.writeUInt16LE(1, 8); t.writeUInt16LE(0x0112, 10); t.writeUInt16LE(3, 12); t.writeUInt32LE(1, 14); t.writeUInt16LE(orientation, 18); t.writeUInt32LE(0, 22);
    const app = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 0]), Buffer.from('Exif\0\0', 'latin1'), t]); app.writeUInt16BE(app.length - 2, 2);
    b = Buffer.concat([b.subarray(0, 2), app, b.subarray(2)]); }
  return b; }
