// Small helpers to read bytes, shared by the page, the worker and the tests.
export const latin1 = (u, o = 0, n = u.length - o) => {
  let s = ''; const end = Math.min(u.length, o + n);
  for (let i = Math.max(0, o); i < end; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, Math.min(end, i + 8192)));
  return s;
};
export const utf8 = (u) => new TextDecoder('utf-8').decode(u);
export const utf16 = (u, le = true) => new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(u);
export const enc = (s) => new TextEncoder().encode(s);
export const bin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
export const hex = (u, sep = '') => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join(sep);
export const hx = (n, w = 8) => n.toString(16).toUpperCase().padStart(w, '0');
export const is = (u, o, s) => { if (o < 0 || o + s.length > u.length) return false; for (let i = 0; i < s.length; i++) if (u[o + i] !== s.charCodeAt(i)) return false; return true; };
export const u16 = (u, o, le = true) => (o + 2 > u.length ? 0 : le ? u[o] | u[o + 1] << 8 : u[o] << 8 | u[o + 1]);
export const u24 = (u, o) => u[o] << 16 | u[o + 1] << 8 | u[o + 2];
export const u32 = (u, o, le = true) => (o + 4 > u.length ? 0 : (le ? u[o] | u[o + 1] << 8 | u[o + 2] << 16 | u[o + 3] << 24 : u[o] << 24 | u[o + 1] << 16 | u[o + 2] << 8 | u[o + 3]) >>> 0);
export const u64 = (u, o, le = true) => (le ? u32(u, o) + u32(u, o + 4) * 4294967296 : u32(u, o, false) * 4294967296 + u32(u, o + 4, false));
export const concat = (list) => { let n = 0; for (const x of list) n += x.length; const r = new Uint8Array(n); n = 0; for (const x of list) { r.set(x, n); n += x.length; } return r; };
export const cstr = (u, o, max = 256) => { let e = o; while (e < u.length && e < o + max && u[e]) e++; return latin1(u, o, e - o); };

export function indexOf(u, pat, from = 0, to = u.length) {
  const p = typeof pat === 'string' ? bin(pat) : pat, n = p.length; if (!n) return -1;
  const last = Math.min(to, u.length) - n; let i = Math.max(0, from);
  while (i <= last) { i = u.indexOf(p[0], i); if (i < 0 || i > last) return -1; let j = 1; while (j < n && u[i + j] === p[j]) j++; if (j === n) return i; i++; }
  return -1;
}
export function lastIndexOf(u, pat, from = u.length) {
  const p = typeof pat === 'string' ? bin(pat) : pat; let i = Math.min(from, u.length - p.length);
  while (i >= 0) { i = u.lastIndexOf(p[0], i); if (i < 0) return -1; let j = 1; while (j < p.length && u[i + j] === p[j]) j++; if (j === p.length) return i; i--; }
  return -1;
}

let TABLE;
export function crc32(u, crc = 0) {
  if (!TABLE) { TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
  let c = ~crc; for (let i = 0; i < u.length; i++) c = TABLE[(c ^ u[i]) & 255] ^ (c >>> 8); return ~c >>> 0;
}

/** Decompresses with the browser. Stops at `max` bytes, so a "zip bomb" cannot fill the memory. */
export async function inflate(u, format = 'deflate-raw', max = 64 * 1048576) {
  const reader = new Blob([u]).stream().pipeThrough(new DecompressionStream(format)).getReader(), parts = []; let n = 0, cut = false;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; if (n > max) { cut = true; reader.cancel().catch(() => {}); break; } } } catch (e) { if (!n) throw e; }
  const r = concat(parts); r.cut = cut; return r;
}
export async function deflate(u, format = 'deflate-raw') { return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer()); }

/** Shannon entropy in bits per byte. */
export function entropy(u, a = 0, b = u.length) {
  const n = b - a; if (n <= 0) return 0; const h = new Uint32Array(256); for (let i = a; i < b; i++) h[u[i]]++;
  let e = 0; for (let i = 0; i < 256; i++) if (h[i]) { const p = h[i] / n; e -= p * Math.log2(p); } return e;
}
/** Average entropy of n random bytes: a short block can never reach 8. */
const RE = [0, 0.996, 1.988, 2.973, 3.942, 4.882, 5.766, 6.549, 7.176, 7.59, 7.809];
export const randomEntropy = (n) => { if (n >= 1024) return 8 - 255 / (2 * n * Math.LN2); if (n < 2) return 0; const x = Math.log2(n), i = Math.floor(x); return RE[i] + (RE[Math.min(10, i + 1)] - RE[i]) * (x - i); };
export const human = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB' : (n / 1073741824).toFixed(2) + ' GB');
