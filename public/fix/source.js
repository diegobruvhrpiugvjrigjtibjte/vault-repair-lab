// Random access to a file without loading it all: a window of the file is kept in memory.
// In a worker the pieces come from FileReaderSync, in the tests from an array.
const WIN = 8 * 1048576;

export class Source {
  constructor(x) {
    if (x instanceof Uint8Array) { this.all = x; this.size = x.length; } else { this.blob = x; this.size = x.size; this.rd = new FileReaderSync(); this.a = this.b = 0; this.w = new Uint8Array(0); }
  }
  /** Bytes from o to o+n (fewer at the end of the file). The result is valid until the next call. */
  get(o, n) {
    if (o < 0 || o >= this.size || n <= 0) return new Uint8Array(0);
    const e = Math.min(this.size, o + n);
    if (this.all) return this.all.subarray(o, e);
    if (o < this.a || e > this.b) { const a = Math.max(0, o - 65536), b = Math.min(this.size, Math.max(e, a + WIN)); this.w = new Uint8Array(this.rd.readAsArrayBuffer(this.blob.slice(a, b))); this.a = a; this.b = b; }
    return this.w.subarray(o - this.a, e - this.a);
  }
  u8(o) { return this.get(o, 1)[0] ?? 0; }
  g32(o) { const w = this.get(o, 4); return (w[0] | w[1] << 8 | w[2] << 16 | w[3] << 24) >>> 0; }
  u32(o) { const w = this.get(o, 4); return w.length < 4 ? 0 : (w[0] << 24 | w[1] << 16 | w[2] << 8 | w[3]) >>> 0; }
  u64(o) { return this.u32(o) * 4294967296 + this.u32(o + 4); }
  copy(o, n) { return this.get(o, n).slice(); }
  str(o, n) { let s = ''; for (const c of this.get(o, n)) s += String.fromCharCode(c); return s; }
  /** First position of a byte pattern between a and b, or -1. */
  find(pat, a = 0, b = this.size) {
    const step = 4 * 1048576, m = pat.length;
    for (let o = a; o < b; o += step) {
      const w = this.get(o, Math.min(step + m - 1, b - o));
      for (let i = w.indexOf(pat[0]); i >= 0 && i + m <= w.length; i = w.indexOf(pat[0], i + 1)) { let k = 1; while (k < m && w[i + k] === pat[k]) k++; if (k === m) return o + i; }
    }
    return -1;
  }
}

/** Output made of new bytes and of [start, end] pieces of the original, so that big files are not copied in memory. */
export class Out {
  constructor() { this.parts = []; this.size = 0; }
  add(u) { if (u.length) { this.parts.push(u); this.size += u.length; } return this; }
  ref(a, b) { if (b <= a) return this; const l = this.parts.at(-1); if (Array.isArray(l) && l[1] === a) l[1] = b; else this.parts.push([a, b]); this.size += b - a; return this; }
  bytes(src) { const r = new Uint8Array(this.size); let o = 0; for (const p of this.parts) { if (Array.isArray(p)) for (let a = p[0]; a < p[1]; a += WIN) { const w = src.get(a, Math.min(WIN, p[1] - a)); r.set(w, o); o += w.length; } else { r.set(p, o); o += p.length; } } return r; }
  blob(blob, type) { return new Blob(this.parts.map((p) => (Array.isArray(p) ? blob.slice(p[0], p[1]) : p)), { type }); }
}

export class Bits {
  constructor(u, at = 0, end = u.length * 8) { this.u = u; this.p = at; this.e = end; }
  get left() { return this.e - this.p; }
  bit() { if (this.p >= this.e) throw new RangeError('bits'); const b = this.u[this.p >> 3] >> (7 - (this.p & 7)) & 1; this.p++; return b; }
  get(n) { let v = 0; if (this.p + n > this.e) throw new RangeError('bits'); while (n > 0) { const f = 8 - (this.p & 7), t = Math.min(f, n); v = v * (1 << t) + (this.u[this.p >> 3] >> (f - t) & (1 << t) - 1); this.p += t; n -= t; } return v; }
  skip(n) { this.p += n; if (this.p > this.e) throw new RangeError('bits'); }
  ue() { let z = 0; while (!this.bit()) if (++z > 32) throw new RangeError('ue'); return z ? 2 ** z - 1 + this.get(z) : 0; }
  se() { const v = this.ue(); return v & 1 ? (v + 1) / 2 : -(v / 2); }
}
