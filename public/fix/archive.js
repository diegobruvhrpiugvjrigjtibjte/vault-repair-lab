// GZIP, TAR and BZIP2 with our own code; 7z, RAR, XZ, CAB, ISO and others through 7-Zip compiled for the browser.
import { u32, crc32, concat, latin1, is, deflate, indexOf } from '../lib/bytes.js';
import { strict, inflateRaw, solveBit, salvage, join, adler32, holed } from './inflate.js';

/** Content of a .gz: { data, state, name } */
export async function readGzip(u, { ms = 15000, onStep } = {}) {
  let p = 0, name = ''; if (u[0] === 31 && u[1] === 139 && u[2] === 8 && !(u[3] & 224)) { const f = u[3]; p = 10; if (f & 4) p += 2 + u[p] + u[p + 1] * 256; for (const b of [8, 16]) if (f & b) { const s = p; while (p < u.length && u[p]) p++; if (b === 8) name = latin1(u, s, p - s); p++; } if (f & 2) p += 2; if (p > Math.min(u.length, 70000)) p = 10; } else p = 10;
  try { const d = await strict(u, 'gzip'); return { data: d, state: 'ok', name }; } catch { /* damaged */ }
  let c = u.subarray(p), r = inflateRaw(c, { marks: false }); const parts = []; while (r.ok && crc32(r.out) === u32(c, r.end)) { parts.push(r.out); c = c.subarray(r.end + 8); if (!(c[0] === 31 && c[1] === 139)) return { data: concat(parts), state: 'ok', name, tail: c.length }; c = c.subarray(10); r = inflateRaw(c, { marks: false }); }
  if (parts.length) return { data: concat([...parts, r.out]), state: 'part', name };
  const crc = u32(u, u.length - 8), size = u32(u, u.length - 4); if (u.length < 3145728 && size > 0 && size < u.length * 1032 && !holed(u.subarray(p, u.length - 8))) { const s = solveBit(u.subarray(p, u.length - 8), size, (o) => crc32(o) === crc, { crc, ms, onStep }); if (s) return { data: s.out, state: 'exact', name }; }
  if (r.ok && !u.subarray(p).length) return { data: r.out, state: 'part', name }; const l = salvage(u.subarray(p), 0); return { data: join(l), state: l.length && l[0].out.length ? 'part' : 'lost', name, pieces: l.length };
}
export const writeGzip = (u) => deflate(u, 'gzip');

const oct = (u, o, n) => { if (u[o] & 128) { let v = 0; for (let i = o + 4; i < o + n; i++) v = v * 256 + u[i]; return v; } const s = latin1(u, o, n).replace(/[\0 ]+/g, ' ').trim(); return /^[0-7]*$/.test(s) ? parseInt(s || '0', 8) : NaN; };
function header(u, p) { if (p + 512 > u.length || !u[p]) return null; let s = 256; for (let i = 0; i < 148; i++) s += u[p + i]; for (let i = 156; i < 512; i++) s += u[p + i]; const c = oct(u, p + 148, 8); return c === s && c > 256 ? { size: oct(u, p + 124, 12), type: String.fromCharCode(u[p + 156] || 48) } : null; }
const zname = (u, o, n) => { let e = o; while (e < o + n && u[e]) e++; return new TextDecoder().decode(u.subarray(o, e)); };
/** Files of a TAR. The checksum of every header says where the next good one is after a damaged zone. */
export function readTar(u) {
  const files = []; let p = 0, skipped = 0, long = '';
  while (p + 512 <= u.length) {
    const h = header(u, p); if (!h) { let z = true; for (let i = p; i < p + 512; i++) if (u[i]) { z = false; break; } if (z) { p += 512; continue; } skipped++; let q = p + 512, f = -1; for (; q + 512 <= u.length; q += 512) if (header(u, q)) { f = q; break; } if (f < 0) for (let i = indexOf(u, [117, 115, 116, 97, 114], p + 1); i >= 0; i = indexOf(u, [117, 115, 116, 97, 114], i + 1)) if (i >= 257 + p && header(u, i - 257)) { f = i - 257; break; } if (f < 0) break; if (files.length) files.at(-1).doubt = true; p = f; continue; }
    const d = u.subarray(p + 512, p + 512 + h.size), end = p + 512 + Math.ceil(h.size / 512) * 512; let name = zname(u, p, 100); const pre = is(u, p + 257, 'ustar') && u[p + 263] === 48 ? zname(u, p + 345, 155) : ''; if (pre) name = pre + '/' + name;
    if (h.type === 'L') { long = zname(d, 0, d.length); p = end; continue; } if (h.type === 'x') { const m = new TextDecoder().decode(d).match(/\d+ path=([^\n]*)/); if (m) long = m[1]; p = end; continue; } if (long) { name = long; long = ''; }
    // A file that covers another good header was cut: it ends there.
    let state = d.length < h.size ? 'part' : 'ok', data = d, nx = end; if (h.type === '0' && !header(u, end) && end + 512 < u.length && u.subarray(end, end + 512).some((x) => x)) { for (let q = p + 512; q < end && q + 512 <= u.length; q += 512) if (header(u, q)) { data = u.subarray(p + 512, q); nx = q; state = 'part'; break; } }
    files.push({ name, data: h.type === '5' ? new Uint8Array(0) : data, dir: h.type === '5', time: oct(u, p + 136, 12) || 0, state, missing: h.size - data.length, skip: !['0', '5', '7'].includes(h.type) }); p = nx;
  }
  return { files: files.filter((f) => !f.skip && f.name), skipped };
}
export function writeTar(files) {
  const out = [], put = (h, o, s) => { for (let i = 0; i < s.length; i++) h[o + i] = s.charCodeAt(i); }, one = (nameBytes, size, type, time) => { const h = new Uint8Array(512); h.set(nameBytes.subarray(0, 100)); put(h, 100, type === '5' ? '0000755\0' : '0000644\0'); put(h, 108, '0000000\0'); put(h, 116, '0000000\0'); put(h, 124, size.toString(8).padStart(11, '0') + '\0'); put(h, 136, Math.floor(time || 0).toString(8).padStart(11, '0') + '\0'); put(h, 148, '        '); put(h, 156, type); put(h, 257, 'ustar\x0000'); let s = 0; for (const b of h) s += b; put(h, 148, s.toString(8).padStart(6, '0') + '\0 '); return h; }, pad = (n) => new Uint8Array((512 - n % 512) % 512);
  for (const f of files) { const n = new TextEncoder().encode(f.name); if (n.length > 100) out.push(one(new TextEncoder().encode('././@LongLink'), n.length + 1, 'L', 0), n, new Uint8Array(1), pad(n.length + 1)); out.push(one(n, f.data.length, f.dir ? '5' : '0', f.time), f.data, pad(f.data.length)); } out.push(new Uint8Array(1024)); return concat(out);
}
export const isTar = (u) => { if (header(u, 0)) return true; for (let p = 512; p < Math.min(u.length, 131072); p += 512) if (is(u, p + 257, 'ustar') && header(u, p)) return true; return false; };

/** Blocks of a BZIP2 file, found by their mark even when they do not start on a byte. Each becomes a file of its own. */
export function bzipBlocks(u) {
  const B = [], bit = (i) => u[i >> 3] >> (7 - (i & 7)) & 1; let a = 0, b = 0; const E = u.length * 8, marks = [];
  for (let i = 0; i < E; i++) { a = (a << 1 | b >>> 23) & 0xffffff; b = (b << 1 | bit(i)) & 0xffffff; if (i > 46 && ((a === 0x314159 && b === 0x265359) || (a === 0x177245 && b === 0x385090))) marks.push([i - 47, a === 0x314159]); }
  marks.forEach(([s, block], k) => { if (!block) return; const e = marks[k + 1]?.[0] ?? E, n = e - s, r = new Uint8Array(4 + Math.ceil((n + 80) / 8)); r.set([66, 90, 104, 57]); let o = 32; const put = (v) => { if (v) r[o >> 3] |= 128 >> (o & 7); o++; }; for (let i = s; i < e; i++) put(bit(i)); for (const x of [0x177245, 0x385090]) for (let i = 23; i >= 0; i--) put(x >> i & 1); for (let i = 48; i < 80; i++) put(bit(s + i)); B.push({ bytes: r.subarray(0, Math.ceil(o / 8)), whole: k + 1 < marks.length }); }); return B;
}

/** Complete parts of LZMA2 data, the method of almost every .7z and .xz: [{ a, b, out }] with the places of the pieces that stand alone. */
export function lzma2Runs(u, p) {
  const runs = []; let cur = null; const E = u.length;
  while (p < E) { const c = u[p]; if (c === 0) break; let len, n, reset; if (c === 1 || c === 2) { n = (u[p + 1] << 8 | u[p + 2]) + 1; len = 3 + n; reset = c === 1; } else if (c >= 128) { n = ((c & 31) << 16 | u[p + 1] << 8 | u[p + 2]) + 1; len = (u[p + 3] << 8 | u[p + 4]) + 1 + (c >= 192 ? 6 : 5); reset = c >= 224; if (c >= 192 && u[p + 5] > 224) break; } else break; const cut = p + len > E; if (cut && p + 64 > E) break; if (reset || !cur) { if (!reset) break; cur = { a: p, b: p, out: 0 }; runs.push(cur); } p = Math.min(E, p + len); cur.b = p; cur.out += n; if (cut) cur.cut = true; }
  return runs;
}
/** A small .7z around raw LZMA2 data, for archives whose own index is gone. */
export function wrap7z(data, size, lzma = null) {
  const num = (v) => { if (v < 128) return [v]; const b = []; for (let i = 0; i < 8; i++) { b.push(v % 256); v = Math.floor(v / 256); } return [255, ...b]; }, name = [...'data'].flatMap((c) => [c.charCodeAt(0), 0]);
  let dict = 12; while (dict < 30 && (2 | dict & 1) * 2 ** ((dict >> 1) + 11) < size) dict++;
  const h = Uint8Array.from([1, 4, 6, 0, 1, 9, ...num(data.length), 0, 7, 11, 1, 0, 1, ...(lzma ? [0x23, 3, 1, 1, 5, ...lzma] : [0x21, 0x21, 1, dict]), 12, ...num(size), 0, 0, 5, 1, 17, 11, 0, ...name, 0, 0, 0, 0]), le = (v, n) => { const r = []; for (let i = 0; i < n; i++) { r.push(v % 256); v = Math.floor(v / 256); } return r; };
  const s = Uint8Array.from([...le(data.length, 8), ...le(h.length, 8), ...le(crc32(h), 4)]); return concat([Uint8Array.from([55, 122, 188, 175, 39, 28, 0, 4, ...le(crc32(s), 4)]), s, data, h]);
}

const C16R = new Uint16Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xEDB8 : c >>> 1; C16R[i] = c; }
/** RAR: every header has its own check, so the good ones are collected and put after a new beginning. Version 5 and version 4. */
export function rarBlocks(u) {
  const vi = (o) => { let v = 0, k = 1; for (let i = 0; i < 9; i++) { const b = u[o + i]; if (b === undefined) return null; v += (b & 127) * k; k *= 128; if (b < 128) return { v, e: o + i + 1 }; } return null; }, v5 = [], v4 = []; let solid = false;
  const five = (p) => { const z = vi(p + 4); if (!z || z.v < 4 || z.v > 65536 || z.e > p + 7 || z.e + z.v > u.length) return null; const t = u[z.e]; if (t < 1 || t > 5 || crc32(u.subarray(p + 4, z.e + z.v)) !== u32(u, p)) return null; let q = vi(z.e), f = q && vi(q.e); if (!f) return null; q = f; if (f.v & 1) q = vi(q.e); const d = f.v & 2 ? vi(q.e) : { v: 0 }; return d && { t, p, h: z.e + z.v, e: z.e + z.v + d.v }; };
  for (let p = 0; p + 12 < u.length;) { const b = five(p); if (b) { v5.push(b); if (b.e >= u.length) break; p = b.e; } else p++; } if (v5.some((b) => b.t === 2)) { const l = v5.filter((b) => b.t === 2); return { n: l.length, bytes: concat([Uint8Array.from([82, 97, 114, 33, 26, 7, 1, 0]), ...(v5.find((b) => b.t === 4) ? [u.subarray(v5.find((b) => b.t === 4).p, v5.find((b) => b.t === 4).h)] : []), (v5.find((b) => b.t === 1) ? u.subarray(v5.find((b) => b.t === 1).p, v5.find((b) => b.t === 1).h) : main5()), ...l.map((b) => u.subarray(b.p, Math.min(u.length, b.e))), end5()]) }; }
  const four = (p) => { const t = u[p + 2]; if (t < 0x73 || t > 0x7b) return null; const n = u[p + 5] | u[p + 6] << 8, f = u[p + 3] | u[p + 4] << 8; if (n < 7 || p + n > u.length) return null; let c = 0xffffffff; c = crc32(u.subarray(p + 2, p + n)) & 0xffff; if (c !== (u[p] | u[p + 1] << 8)) return null; const d = f & 0x8000 || t === 0x74 ? u32(u, p + 7) + (t === 0x74 && f & 0x100 ? u32(u, p + 32) * 4294967296 : 0) : 0; return { t, p, h: p + n, e: p + n + d }; };
  for (let p = 0; p + 7 < u.length;) { const b = four(p); if (b) { v4.push(b); if (b.e >= u.length) break; p = b.e; } else p++; } void solid; void C16R; const l = v4.filter((b) => b.t === 0x74); if (!l.length) return null; const m = v4.find((b) => b.t === 0x73); return { n: l.length, bytes: concat([Uint8Array.from([82, 97, 114, 33, 26, 7, 0]), m ? u.subarray(m.p, m.e) : Uint8Array.from([0xCF, 0x90, 0x73, 0, 0, 13, 0, 0, 0, 0, 0, 0, 0]), ...l.map((b) => u.subarray(b.p, Math.min(u.length, b.e))), Uint8Array.from([0xC4, 0x3D, 0x7B, 0, 0x40, 7, 0])]) };
}
const hdr5 = (b) => { const z = Uint8Array.from([b.length, ...b]), c = crc32(z); return concat([Uint8Array.of(c, c >>> 8, c >>> 16, c >>> 24), z]); }, main5 = () => hdr5([1, 0, 0]), end5 = () => hdr5([5, 0, 0]);

/** Runs 7-Zip on an archive. make: function that creates the module. Returns { files, log, code }. */
export async function sevenZip(make, u, name, { password = '' } = {}) {
  const log = []; const Z = await make({ print: (s) => log.push(s), printErr: (s) => log.push(s), noExitRuntime: true }); Z.FS.mkdir('/i'); Z.FS.mkdir('/o'); const s = Z.FS.open('/i/' + name, 'w+'); Z.FS.write(s, u, 0, u.length, 0, true); Z.FS.close(s);
  let code = 0; try { code = Z.callMain(['x', '-y', '-aou', '-bd', '-p' + (password || '-'), '-o/o', '/i/' + name]) ?? 0; } catch (e) { code = e?.status ?? 2; }
  const files = [], walk = (d) => { for (const n of Z.FS.readdir(d)) { if (n === '.' || n === '..') continue; const p = d + '/' + n, st = Z.FS.stat(p); if (Z.FS.isDir(st.mode)) walk(p); else { const data = Z.FS.readFile(p); files.push({ name: p.slice(3), data }); Z.FS.unlink(p); } } }; try { walk('/o'); } catch { /* nothing came out */ }
  const text = log.join('\n'); for (const f of files) f.state = new RegExp(`(ERROR|Data Error|CRC Failed|Unexpected end)[^\\n]*${f.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\n|$)`, 'i').test(text) ? 'part' : 'ok';
  return { files, log: text, code, encrypted: /Wrong password|encrypted/i.test(text) };
}
export { adler32 };
