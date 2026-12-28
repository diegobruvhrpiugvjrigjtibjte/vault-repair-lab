// Deflate decoder that keeps what it managed to read, plus the search for the exact bit that was changed.
import { crc32 } from '../lib/bytes.js';

const LB = new Uint16Array([3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258]), LX = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0]);
const DB = new Uint16Array([1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577]), DX = new Uint8Array([0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13]);
const CO = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** Canonical Huffman table with one lookup of `max` bits. Null when the lengths cannot be a code. */
function table(len, n, strict) {
  const cnt = new Uint16Array(16), next = new Uint16Array(16); let max = 0; for (let i = 0; i < n; i++) if (len[i]) { cnt[len[i]]++; if (len[i] > max) max = len[i]; } if (!max) return strict ? null : { t: new Uint16Array(2), b: 1 };
  let left = 1, c = 0; for (let l = 1; l <= 15; l++) { left = left * 2 - cnt[l]; if (left < 0) return null; } if (left > 0 && (strict || max > 1)) return null; for (let l = 1; l <= max; l++) { c = c + cnt[l - 1] << 1; next[l] = c; }
  const t = new Uint16Array(1 << max); for (let i = 0; i < n; i++) { const l = len[i]; if (!l) continue; let k = next[l]++, r = 0; for (let j = 0; j < l; j++) { r = r << 1 | k & 1; k >>= 1; } for (let j = r; j < 1 << max; j += 1 << l) t[j] = i << 4 | l; } return { t, b: max };
}
let FIX; const fixed = () => { if (FIX) return FIX; const l = new Uint8Array(288).fill(8, 0, 144).fill(9, 144, 256).fill(7, 256, 280).fill(8, 280); return FIX = [table(l, 288), table(new Uint8Array(32).fill(5), 32)]; };

/** The loop that does almost all the work, alone in a function so that every variable stays in a register. */
function body(u, p, h, b, out, n, L, D, max, limit) {
  const N = u.length, Lt = L.t, Lm = (1 << L.b) - 1, Lb = L.b, Dt = D.t, Dm = (1 << D.b) - 1, Db = D.b; let bad = false, room = out.length - 300;
  for (;;) {
    if (n > room) { if (n > max) { bad = true; break; } const o = new Uint8Array(Math.min(max + 700, Math.max(out.length * 2, n + 1024))); o.set(out.subarray(0, n)); out = o; room = out.length - 300; if (n > room) { bad = true; break; } }
    while (b < Lb && p < N) { h |= u[p++] << b; b += 8; } let e = Lt[h & Lm], l = e & 15; if (l === 0 || l > b) { bad = true; break; } h >>>= l; b -= l; let s = e >> 4;
    if (s < 256) { out[n++] = s; if (n >= limit) { bad = true; break; } continue; } if (s === 256) break; s -= 257; if (s > 28) { bad = true; break; }
    let x = LX[s]; while (b < x && p < N) { h |= u[p++] << b; b += 8; } if (b < x) { bad = true; break; } const len = LB[s] + (h & (1 << x) - 1); h >>>= x; b -= x;
    while (b < Db && p < N) { h |= u[p++] << b; b += 8; } e = Dt[h & Dm]; l = e & 15; if (l === 0 || l > b) { bad = true; break; } h >>>= l; b -= l; s = e >> 4; if (s > 29) { bad = true; break; }
    x = DX[s]; while (b < x && p < N) { h |= u[p++] << b; b += 8; } if (b < x) { bad = true; break; } const q = DB[s] + (h & (1 << x) - 1); h >>>= x; b -= x; if (q > n) { bad = true; break; }
    if (q >= len && len > 40) out.copyWithin(n, n - q, n - q + len); else for (let i = n - q, k = n + len, j = n; j < k;) out[j++] = out[i++]; n += len; if (n >= limit) { bad = true; break; }
  }
  return { p, h, b, out, n, bad };
}

/**
 * Decodes raw deflate data. Never throws: { out, end (bytes read), ok, err (byte where it stopped), marks (starts of the blocks) }.
 * from: a mark to start again from; limit: stop after this many output bytes.
 */
export function inflateRaw(u, { max = 1073741824, from = null, limit = Infinity, marks = true, head = null } = {}) {
  let out = from ? new Uint8Array(Math.max(65536, from.n + 262144)) : new Uint8Array(Math.max(65536, Math.min(u.length * 4, 67108864))), n = from ? from.n : 0, p = from ? from.p : 0, hold = 0, bits = 0, last = 0, ok = false; const M = [], N = u.length;
  if (from) out.set(head.subarray(0, from.n)); if (from?.b) { hold = u[p++] >> from.b; bits = 8 - from.b; }
  const need = (k) => { while (bits < k) { if (p >= N) return false; hold |= u[p++] << bits; bits += 8; } return true; }, take = (k) => { const v = hold & (1 << k) - 1; hold >>>= k; bits -= k; return v; };
  const sym = (T) => { while (bits < T.b && p < N) { hold |= u[p++] << bits; bits += 8; } const e = T.t[hold & (1 << T.b) - 1], l = e & 15; if (!l || l > bits) return -1; hold >>>= l; bits -= l; return e >> 4; };
  const grow = (k) => { if (n + k <= out.length) return; const o = new Uint8Array(Math.min(max + 300, Math.max(out.length * 2, n + k))); o.set(out.subarray(0, n)); out = o; };
  run: while (!last) {
    const full = Math.floor(bits / 8); if (marks) M.push({ p: p - full - (bits & 7 ? 1 : 0), b: bits & 7 ? 8 - (bits & 7) : 0, n }); if (!need(3)) break; last = take(1); const type = take(2);
    if (type === 0) { take(bits & 7); if (!need(32 - 0) && bits < 32) break; const l = hold & 65535, c = hold >>> 16; if ((l ^ c) !== 65535) break; hold = 0; bits = 0; const k = Math.min(l, N - p); if (n + k > max) break; grow(k); out.set(u.subarray(p, p + k), n); n += k; p += k; if (k < l) break; if (last) ok = true; if (n >= limit) break; continue; }
    if (type === 3) break; let L, D;
    if (type === 1) [L, D] = fixed(); else {
      if (!need(14)) break; const hl = take(5) + 257, hd = take(5) + 1, hc = take(4) + 4; if (hl > 286 || hd > 30) break; const cl = new Uint8Array(19); for (let i = 0; i < hc; i++) { if (!need(3)) break run; cl[CO[i]] = take(3); } const C = table(cl, 19, true); if (!C) break;
      const ll = new Uint8Array(320); let i = 0; while (i < hl + hd) { const s = sym(C); if (s < 0) break run; if (s < 16) { ll[i++] = s; continue; } let r, v = 0; if (s === 16) { if (!i || !need(2)) break run; v = ll[i - 1]; r = 3 + take(2); } else if (s === 17) { if (!need(3)) break run; r = 3 + take(3); } else { if (!need(7)) break run; r = 11 + take(7); } if (i + r > hl + hd) break run; while (r--) ll[i++] = v; }
      if (!ll[256]) break; L = table(ll, hl); D = table(ll.subarray(hl), hd); if (!L || !D) break;
    }
    const r = body(u, p, hold, bits, out, n, L, D, max, limit); p = r.p; hold = r.h; bits = r.b; out = r.out; n = r.n; if (r.bad) break;
    if (last) ok = true;
  }
  if (ok && !limitHit(n, limit)) { p -= Math.floor(bits / 8); } return { out: out.subarray(0, n), end: p, ok, err: ok ? -1 : p, marks: M, n };
}
const limitHit = (n, l) => n >= l && l !== Infinity;

/** The browser's own decoder, which is faster, but strict: any mistake is an error. */
export async function strict(u, format) { const rd = new Blob([u]).stream().pipeThrough(new DecompressionStream(format)).getReader(), l = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; l.push(value); n += value.length; if (n > 2147483647) throw new Error('size'); } const r = new Uint8Array(n); n = 0; for (const x of l) { r.set(x, n); n += x.length; } return r; }
/** Compressed data never holds a long run of the same byte 0: there the bytes were overwritten, and no single change can bring them back. */
export const holed = (u) => { let z = 0; for (let i = 0; i < u.length; i++) { z = u[i] ? 0 : z + 1; if (z > 40) return true; } return false; };
export function adler32(u) { let a = 1, b = 0; for (let i = 0; i < u.length;) { const e = Math.min(u.length, i + 3800); for (; i < e; i++) { a += u[i]; b += a; } a %= 65521; b %= 65521; } return (b << 16 | a) >>> 0; }

/** Next place, in bits, where a block of compressed data can start: its header is so constrained that chance hits are rare. */
export function nextBlock(u, from, { ms = 4000, now = () => performance.now() } = {}) {
  const t0 = now(), blank = new Uint8Array(32768), cl = new Uint8Array(19), end = u.length - 20, g = (q, k) => (u[q >> 3] | u[(q >> 3) + 1] << 8 | u[(q >> 3) + 2] << 16) >>> (q & 7) & (1 << k) - 1;
  for (let p = from * 8; p < end * 8; p++) {
    if (g(p + 1, 2) !== 2) continue; if ((p & 65535) < 4 && now() - t0 > ms) return null; const hl = g(p + 3, 5), hd = g(p + 8, 5); if (hl > 29 || hd > 29) continue; const hc = g(p + 13, 4) + 4; let left = 128; cl.fill(0); for (let i = 0; i < hc; i++) { const v = g(p + 17 + i * 3, 3); cl[CO[i]] = v; if (v) left -= 128 >> v; } if (left) continue;
    const m = { p: p >> 3, b: p & 7, n: 32768 }, r = inflateRaw(u, { from: m, head: blank, limit: 32768 + 40000, marks: false }); if (r.ok || r.n >= 32768 + 40000) return m;
  } return null;
}
/**
 * Reads around the destroyed zones. Returns pieces { at, out } in order; `at` is the place in the content when it is known,
 * and bytes that could not be known are 0 in the output.
 */
export function salvage(u, size = 0, opt = {}) {
  const runs = []; for (let i = 0; i + 48 <= u.length; i += 24) { const v = u[i]; if (u[i + 23] !== v || (v !== 0 && v !== 255 && v !== 246)) continue; let a = i, b = i; while (a > 0 && u[a - 1] === v) a--; while (b < u.length && u[b] === v) b++; if (b - a >= 48) { runs.push([a, b]); i = b; } }
  const out = []; let r = inflateRaw(runs.length ? u.subarray(0, runs[0][0]) : u, { marks: false }); if (r.n) out.push({ at: 0, out: r.out }); if (r.ok) return out; let p = runs.length ? runs[0][1] : r.err + 1;
  for (let k = 0; k < 64; k++) { const m = nextBlock(u, p, opt); if (!m) break; const z = runs.find((x) => x[0] > m.p), e = z ? z[0] : u.length; r = inflateRaw(u.subarray(0, e), { from: m, head: new Uint8Array(32768), marks: false }); out.push({ at: -1, out: r.out.subarray(32768) }); if (r.ok) { if (size) out.at(-1).at = size - out.at(-1).out.length; break; } p = z ? z[1] : r.err + 1; }
  return out;
}
/** The pieces put back at their place when the size is known, otherwise one after the other. */
export function join(list, size = 0) { if (list.length < 2) return list[0]?.out ?? new Uint8Array(0); const tail = list.at(-1), n = list.reduce((s, x) => s + x.out.length, 0); if (size && tail.at >= 0 && n <= size) { const r = new Uint8Array(size); let o = 0; for (const x of list.slice(0, -1)) { r.set(x.out, o); o += x.out.length; } r.set(tail.out, tail.at); return r; } const r = new Uint8Array(n); let o = 0; for (const x of list) { r.set(x.out, o); o += x.out.length; } return r; }

/** Reads the data one symbol at a time and notes where each one starts, in bits, and how much output there was. */
function symbols(u) {
  const at = [], outN = [], blk = [], B = []; let p = 0, n = 0, ok = false; const E = u.length * 8, get = (k) => { if (p + k > E) throw 0; let v = 0; for (let i = 0; i < k; i++, p++) v |= (u[p >> 3] >> (p & 7) & 1) << i; return v; };
  try { for (;;) {
    const s = p, nb = B.length, last = get(1), type = get(2); if (type === 3) throw 0; if (type === 0) { p = p + 7 & ~7; const l = get(16), c = get(16); if ((l ^ c) !== 65535 || p + l * 8 > E) throw 0; B.push({ s, d: p, raw: true }); p += l * 8; n += l; if (last) { ok = true; break; } continue; }
    let L, D; if (type === 1) [L, D] = fixed(); else { const hl = get(5) + 257, hd = get(5) + 1, hc = get(4) + 4; if (hl > 286 || hd > 30) throw 0; const cl = new Uint8Array(19); for (let i = 0; i < hc; i++) cl[CO[i]] = get(3); const C = table(cl, 19, true); if (!C) throw 0; const ll = new Uint8Array(320); let i = 0; while (i < hl + hd) { const e = C.t[peek(u, p) & (1 << C.b) - 1], k = e >> 4; if (!(e & 15)) throw 0; p += e & 15; if (k < 16) { ll[i++] = k; continue; } let r, v = 0; if (k === 16) { if (!i) throw 0; v = ll[i - 1]; r = 3 + get(2); } else r = k === 17 ? 3 + get(3) : 11 + get(7); if (i + r > hl + hd) throw 0; while (r--) ll[i++] = v; } if (!ll[256]) throw 0; L = table(ll, hl); D = table(ll.subarray(hl), hd); if (!L || !D) throw 0; }
    B.push({ s, d: p, L, D }); for (;;) { at.push(p); outN.push(n); blk.push(nb); const r = one(u, p, L, D); if (r < 0 || p + (r & 63) > E) throw 0; p += r & 63; if (r >> 6 === 511) break; n += r >> 6; } if (last) { ok = true; break; }
  } } catch (e) { if (e !== 0) throw e; } return { at, outN, blk, B, n, end: p, ok };
}
const peek = (u, p) => { const i = p >> 3; return (u[i] | u[i + 1] << 8 | u[i + 2] << 16) >>> (p & 7); };
/** One symbol: bits used in the low 6 bits, bytes produced above them (511 = end of the block), or -1. */
function one(u, p, L, D) {
  let i = p >> 3, w = (u[i] | u[i + 1] << 8 | u[i + 2] << 16) >>> (p & 7); const e = L.t[w & (1 << L.b) - 1], l = e & 15, s = e >> 4; if (!l) return -1; if (s < 256) return 64 | l; if (s === 256) return 511 << 6 | l; const k = s - 257; if (k > 28) return -1; let q = p + l; i = q >> 3; w = (u[i] | u[i + 1] << 8 | u[i + 2] << 16) >>> (q & 7); const n = LB[k] + (w & (1 << LX[k]) - 1); q += LX[k];
  i = q >> 3; w = (u[i] | u[i + 1] << 8 | u[i + 2] << 16) >>> (q & 7); const f = D.t[w & (1 << D.b) - 1]; if (!(f & 15) || f >> 4 > 29) return -1; q += (f & 15) + DX[f >> 4]; return n << 6 | q - p;
}

/**
 * Looks for the single changed bit that makes the data right again: the checksum of the content says when it is found.
 * size: length of the original content, when known. check(out) is true only for the original.
 * Every bit is tried. After a change the reading usually falls back in step within a few symbols: when it does, the new
 * length is known at once, and the data is decoded whole only if that length is the right one.
 */
export function solveBit(src, size, check, { crc = null, ms = 8000, now = () => performance.now(), onStep } = {}) {
  if (src.length > 3145728) return null; const u = new Uint8Array(src.length + 8); u.set(src); const t0 = now(), S = symbols(u), W = u.subarray(0, src.length), index = new Int32Array(src.length * 8 + 64).fill(-1), T = S.at.length; for (let i = 0; i < T; i++) index[S.at[i]] = i; const top = S.ok ? S.end : Math.min(src.length * 8, S.end + 48);
  const full = () => { const r = inflateRaw(W, { marks: false, max: size ? size + 1 : 268435456 }); return r.ok && (!size || r.n === size) && check(r.out) ? r.out : null; }; let tries = 0, stop = false; const E = S.ok && S.n === size && crc !== null && size <= 6291456 ? effects(u, S, crc) : null;
  const test = (b, t) => {
    W[b >> 3] ^= 1 << (b & 7); try {
      let p = S.at[t], n = S.outN[t]; const blk = S.B[S.blk[t]]; let go = false; for (let k = 0; k < 600; k++) { const r = one(u, p, blk.L, blk.D); if (r < 0) return null; p += r & 63; if (r >> 6 === 511) { go = !size || n < size || p >= src.length * 8 - 8; break; } n += r >> 6; if (size && n > size) return null; const j = index[p]; if (j > t && S.blk[j] === S.blk[t]) { const d = n - S.outN[j]; if (E && d === 0) { if (!E.fits(p, t, j, blk, b)) return null; } go = S.ok ? !size || S.n + d === size : d !== 0; break; } if (k === 599) go = true; }
      if (!go) return null; if ((++tries & 7) === 0 && now() - t0 > ms) { stop = true; return null; } const o = full(); return o && { bytes: W.slice(), out: o, at: b >> 3, bit: b & 7 };
    } finally { W[b >> 3] ^= 1 << (b & 7); }
  };
  // The headers of the blocks first: they are few, and a mistake there ruins everything.
  for (const B of S.B) for (let b = B.s; b < B.d; b++) { if (now() - t0 > ms) return null; W[b >> 3] ^= 1 << (b & 7); const o = full(); if (o) return { bytes: W.slice(), out: o, at: b >> 3, bit: b & 7 }; W[b >> 3] ^= 1 << (b & 7); }
  const hb = S.B.at(-1)?.d ?? 0; if (!S.ok) for (let b = Math.max(hb, S.end - 16); b < Math.min(src.length * 8, S.end + 2400); b++) { if (index[b] >= 0 && b < S.end) continue; if (now() - t0 > ms) return null; W[b >> 3] ^= 1 << (b & 7); const o = full(); if (o) return { bytes: W.slice(), out: o, at: b >> 3, bit: b & 7 }; W[b >> 3] ^= 1 << (b & 7); }
  // Then every symbol, from the last one back when the reading stopped early.
  for (let i = 0; i < T && !stop; i++) { const t = S.ok ? i : T - 1 - i, a = S.at[t], e = t + 1 < T && S.blk[t + 1] === S.blk[t] ? S.at[t + 1] : Math.min(top, a + 48); if (onStep && (i & 4095) === 0) onStep(i / T); if ((i & 255) === 0 && now() - t0 > ms) return null; for (let b = a; b < e && !stop; b++) { const r = test(b, t); if (r) return r; } }
  return null;
}

/**
 * How much every byte of the output weighs on the final CRC-32, counting also the copies made from it later on.
 * With it a change that does not move the rest is judged without decoding anything.
 */
function effects(u, S, want) {
  const N = S.n, out = inflateRaw(u.subarray(0, S.end + 7 >> 3), { marks: false }).out, src = new Int32Array(N).fill(-1), goal = (crc32(out) ^ want) >>> 0; if (out.length !== N) return null;
  for (let t = 0; t < S.at.length; t++) { const B = S.B[S.blk[t]], r = one(u, S.at[t], B.L, B.D), l = r >> 6; if (l < 3 || l === 511) continue; const q = dist(u, S.at[t], B.L, B.D); for (let i = S.outN[t], e = i + l; i < e; i++) src[i] = i - q; }
  const F = new Uint32Array(N * 8); let c = new Uint32Array(8); for (let k = 0; k < 8; k++) c[k] = T[1 << k]; for (let i = N - 1; i >= 0; i--) { for (let k = 0; k < 8; k++) { F[i * 8 + k] ^= c[k]; c[k] = T[c[k] & 255] ^ c[k] >>> 8; } const q = src[i]; if (q >= 0) for (let k = 0; k < 8; k++) F[q * 8 + k] ^= F[i * 8 + k]; }
  const tmp = new Uint8Array(65536);
  return { fits(endBit, t, j, B) {
    const a = S.outN[t], z = S.outN[j]; let n = 0, p = S.at[t], sum = 0; if (z - a > tmp.length) return true;
    while (p < endBit) { const r = one(u, p, B.L, B.D), l = r >> 6; if (l === 1) tmp[n++] = B.L.t[peek(u, p) & (1 << B.L.b) - 1] >> 4; else { const q = dist(u, p, B.L, B.D); if (q > a + n) return false; for (let i = 0; i < l; i++, n++) tmp[n] = n - q >= 0 ? tmp[n - q] : out[a + n - q]; } p += r & 63; }
    for (let i = a; i < z; i++) { const d = tmp[i - a] ^ out[i]; if (d) for (let k = 0; k < 8; k++) if (d >> k & 1) sum ^= F[i * 8 + k]; const q = src[i]; if (q >= a) { const e = tmp[q - a] ^ out[q]; if (e) for (let k = 0; k < 8; k++) if (e >> k & 1) sum ^= F[i * 8 + k]; } } return sum >>> 0 === goal;
  } };
}
function dist(u, p, L, D) { const e = L.t[peek(u, p) & (1 << L.b) - 1]; p += (e & 15) + LX[(e >> 4) - 257]; const f = D.t[peek(u, p) & (1 << D.b) - 1]; p += f & 15; return DB[f >> 4] + (peek(u, p) & (1 << DX[f >> 4]) - 1); }

const T = new Uint32Array(256), R = new Uint8Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ c >>> 1 : c >>> 1; T[i] = c >>> 0; R[c >>> 24] = i; }
/** The one byte that explains a wrong CRC-32: { at, value } or null. Exact, and fast at any length. */
export function solveByte(u, want) {
  let s = (crc32(u) ^ want) >>> 0; if (!s) return null; let hit = null;
  // Going back from the end, the effect of a changed byte v is T[v]: when the remainder is in the table, that is the place.
  for (let i = u.length - 1; i >= 0; i--) { const k = R[s >>> 24]; if (T[k] === s) { if (hit) return null; hit = { at: i, value: u[i] ^ k }; if (u.length < 16) return hit; } s = ((s ^ T[k]) << 8 | k) >>> 0; }
  return hit;
}
