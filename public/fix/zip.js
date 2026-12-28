// ZIP: the list of files is read from the data itself, not only from the index at the end, which is what usually breaks.
import { u16, u32, crc32, concat, enc, utf8, latin1, deflate } from '../lib/bytes.js';
import { strict, inflateRaw, solveBit, solveByte, salvage, join, holed } from './inflate.js';

const SIG = (u, p, a, b) => u[p] === 80 && u[p + 1] === 75 && u[p + 2] === a && u[p + 3] === b;
const goodName = (s) => s.length > 0 && s.length < 1024 && !/[\0-\x1f]/.test(s);
const nameOf = (b, flags) => { if (flags & 2048 || b.every((c) => c < 128)) return utf8(b); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return latin1(b); } };

/** Every entry found both ways: { name, method, crc, cs, us, d (data), time, flags, seen } */
function survey(u) {
  const loc = [], cen = []; let eocd = false;
  for (let p = u.indexOf(80); p >= 0 && p < u.length - 4; p = u.indexOf(80, p + 1)) {
    if (SIG(u, p, 3, 4) && p + 30 <= u.length) {
      const nl = u16(u, p + 26), xl = u16(u, p + 28), m = u16(u, p + 8), nb = u.subarray(p + 30, p + 30 + nl), name = nameOf(nb, u16(u, p + 6)); if (!goodName(name) || ![0, 8, 9, 12, 14, 93, 95, 98, 99].includes(m)) continue;
      const e = { o: p, name, flags: u16(u, p + 6), method: m, time: u32(u, p + 10), crc: u32(u, p + 14), cs: u32(u, p + 18), us: u32(u, p + 22), d: p + 30 + nl + xl }; if (e.cs === 4294967295 || e.us === 4294967295) zip64(u, p + 30 + nl, xl, e); loc.push(e); p += 29 + nl;
    } else if (SIG(u, p, 1, 2) && p + 46 + u16(u, p + 28) <= u.length) {
      const nl = u16(u, p + 28), xl = u16(u, p + 30), name = nameOf(u.subarray(p + 46, p + 46 + nl), u16(u, p + 8)); if (!goodName(name)) continue; const e = { name, flags: u16(u, p + 8), method: u16(u, p + 10), time: u32(u, p + 12), crc: u32(u, p + 16), cs: u32(u, p + 20), us: u32(u, p + 24), ext: u32(u, p + 38), o: u32(u, p + 42) }; if ([e.cs, e.us, e.o].includes(4294967295)) zip64(u, p + 46 + nl, xl, e); cen.push(e); p += 45 + nl;
    } else if (SIG(u, p, 5, 6)) eocd = true;
  }
  return { loc, cen, eocd };
}
function zip64(u, o, l, e) { for (const end = o + l; o + 4 <= end; o += 4 + u16(u, o + 2)) if (u16(u, o) === 1) { let q = o + 4; const g = () => { const v = u32(u, q) + u32(u, q + 4) * 4294967296; q += 8; return v; }; if (e.us === 4294967295) e.us = g(); if (e.cs === 4294967295) e.cs = g(); if (e.o === 4294967295) e.o = g(); return; } }

/**
 * Reads what it can. Each entry gets a state: ok (checksum right), exact (one changed bit or byte found and put back),
 * part (only the beginning), raw (kept as it is because it is encrypted or uses a rare method), lost.
 */
export async function readZip(u, { ms = 8000, onStep } = {}) {
  const { loc, cen, eocd } = survey(u), out = [], used = new Set(); let shift = 0;
  // Something added or removed at the start moves every address by the same amount.
  if (cen.length && loc.length) { const c = new Map(); for (const e of cen) for (const l of loc) if (l.name === e.name) { const d = l.o - e.o; c.set(d, (c.get(d) || 0) + 1); } shift = [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0; }
  const byAt = new Map(loc.map((l) => [l.o, l])), list = [];
  for (const e of cen) { let l = byAt.get(e.o + shift) || loc.find((x) => x.name === e.name && !used.has(x)); if (l) used.add(l); const o = l ? l.o : e.o + shift, d = l?.d; list.push({ ...e, o, d: l ? d : await place(u, o, e), index: true, head: !!l }); }
  for (const l of loc) if (!used.has(l) && !inside(l, list)) list.push({ ...l, index: false, head: true });
  list.sort((a, b) => a.o - b.o); const last = Object.create(null); let i = 0; const damaged = [], holes = [];
  for (const e of list) {
    onStep?.(i++ / list.length, e.name); const next = list.find((x) => x.o > e.o)?.o ?? endOf(u); const r = { name: e.name, time: e.time, method: e.method, state: 'lost', data: null, size: e.us, dir: /[\\/]$/.test(e.name), index: e.index, enc: !!(e.flags & 1) };
    if (r.dir) { r.state = 'ok'; r.data = new Uint8Array(0); out.push(r); continue; } if (e.d < 0 || e.d > u.length) { out.push(r); continue; }
    const known = e.index || !(e.flags & 8) || e.crc !== 0; let cs = e.cs; const room = u.length - e.d;
    if (e.flags & 1 || ![0, 8].includes(e.method)) { const n = known ? cs : Math.max(0, next - e.d - 16); if (n <= room && n > 0) { r.state = 'raw'; r.raw = u.subarray(e.d, e.d + n); r.crc = e.crc; r.flags = e.flags; r.enc = !!(e.flags & 1); } out.push(r); continue; }
    if (e.method === 0) { let c = u.subarray(e.d, e.d + (known ? cs : Math.max(0, next - e.d))), crc = e.crc; if (!known) { const q = descriptor(c); if (q) { c = c.subarray(0, q.n); crc = q.crc; } } r.data = c; if (crc32(c) === crc) r.state = 'ok'; else { const b = known && cs <= room && solveByte(c, crc); if (b) { r.data = c.slice(); r.data[b.at] = b.value; r.state = 'exact'; } else r.state = c.length ? 'part' : 'lost'; if (known && c.length < cs) r.missing = cs - c.length; } out.push(r); continue; }
    // Deflate: the fast decoder first, ours when that one refuses.
    if (known && cs <= room) { try { const d = await strict(u.subarray(e.d, e.d + cs), 'deflate-raw'); if (crc32(d) === e.crc) { r.data = d; r.packed = u.subarray(e.d, e.d + cs); r.crc = e.crc; r.state = 'ok'; out.push(r); continue; } } catch { /* damaged */ } }
    const t = inflateRaw(u.subarray(e.d)); let crc = e.crc, us = e.us; if (!known && t.ok) { let q = e.d + t.end; if (SIG(u, q, 7, 8)) q += 4; crc = u32(u, q); us = u32(u, q + 8); }
    if (t.ok && crc32(t.out) === crc) { r.data = t.out; r.state = 'ok'; r.fixedSize = true; } else { r.data = t.out; r.state = t.n ? 'part' : 'lost'; if (known && us && us !== 4294967295 && cs && cs <= room && !holed(u.subarray(e.d, e.d + cs))) damaged.push([r, u.subarray(e.d, e.d + cs), us, crc]); else if (known && us > t.n) { r.missing = us - t.n; if (cs <= room && us !== 4294967295) holes.push([r, u.subarray(e.d, e.d + cs), us]); } }
    out.push(r);
  }
  // The search for the exact bit, with the time shared among the damaged entries.
  damaged.sort((a, b) => a[1].length - b[1].length); const t0 = performance.now(); let k = 0; for (const [r, c, us, crc] of damaged) { const left = ms - (performance.now() - t0); if (left < 50) break; const s = solveBit(c, us, (o) => crc32(o) === crc, { crc, ms: left / Math.min(3, damaged.length - k), onStep: (p) => onStep?.(p, r.name) }); k++; if (s) { r.data = s.out; r.state = 'exact'; } }
  for (const [r, c, us] of [...damaged, ...holes]) if (r.state === 'part') { const p = salvage(c, us, { ms: 1500 }); if (p.length > 1) { r.data = join(p, us); r.holes = true; r.missing = Math.max(0, us - p.reduce((s, x) => s + x.out.length, 0)); } }
  for (const [r, , us] of damaged) if (r.state === 'part' && !r.holes && us > r.data.length) r.missing = us - r.data.length;
  // The same name twice: the better copy wins.
  const rank = { ok: 4, exact: 3, raw: 2, part: 1, lost: 0 }, keep = []; for (const r of out) { const o = last[r.name]; if (o && rank[o.state] >= rank[r.state]) { if (rank[r.state] < 3) continue; } if (o && rank[o.state] < rank[r.state]) keep.splice(keep.indexOf(o), 1); last[r.name] = r; keep.push(r); }
  return { entries: keep, index: cen.length > 0 && eocd, shift, found: loc.length, listed: cen.length };
}
/** Where the data of an entry starts when its own header is destroyed: the extra field is tried at every usual length. */
async function place(u, o, e) { if (o < 0 || o + 30 > u.length) return -1; const n = enc(e.name).length; for (let x = 0; x <= 64; x++) { const d = o + 30 + n + x, c = u.subarray(d, d + e.cs); if (c.length < e.cs) return -1; try { if (crc32(e.method === 8 ? await strict(c, 'deflate-raw') : c) === e.crc) return d; } catch { /* not here */ } } return o + 30 + n; }
const inside = (l, list) => list.some((e) => e.d > 0 && l.o > e.d && l.o < e.d + (e.cs || 0) && e.cs !== 4294967295);
const endOf = (u) => { for (let p = u.indexOf(80); p >= 0; p = u.indexOf(80, p + 1)) if (SIG(u, p, 1, 2)) return p; return u.length; };
function descriptor(c) { for (let p = c.length - 16; p >= 0; p--) if (SIG(c, p, 7, 8) && u32(c, p + 8) === p && u32(c, p + 12) === p) return { n: p, crc: u32(c, p + 4) }; return null; }

/** Writes a new, clean archive. Entries: { name, data } or { name, raw, crc, size, method, flags }. Good compressed data is copied as it is. */
export async function writeZip(entries, { store } = {}) {
  const parts = [], cen = []; let o = 0; const w16 = (v) => [v & 255, v >> 8 & 255], w32 = (v) => [v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24 & 255], big = (n) => n >= 4294967295;
  for (const e of entries) {
    const nb = enc(e.name.replaceAll('\\', '/')); let m = 0, d = e.data, us = d?.length ?? e.size, crc, fl = 2048; if (e.raw) { d = e.raw; m = e.method; crc = e.crc; fl |= e.flags & ~8 & ~2048; } else if (e.packed && e.crc !== undefined) { d = e.packed; m = 8; crc = e.crc; } else { crc = crc32(d); if (d.length > 24 && !store?.(e.name)) { const c = await deflate(d); if (c.length < d.length * .98) { d = c; m = 8; } } }
    const time = e.time || 0x5C210000, base = [...w16(big(us) ? 45 : 20), ...w16(fl), ...w16(m), ...w32(time), ...w32(crc), ...w32(d.length), ...w32(us), ...w16(nb.length)]; parts.push(new Uint8Array([80, 75, 3, 4, ...base, 0, 0]), nb, d);
    const x = big(o) ? [1, 0, 8, 0, ...w32(o % 4294967296), ...w32(Math.floor(o / 4294967296))] : []; cen.push(new Uint8Array([80, 75, 1, 2, 45, 0, ...base, ...w16(x.length), 0, 0, 0, 0, 0, 0, ...w32(e.dir ? 16 : 0), ...w32(big(o) ? 4294967295 : o)]), nb, new Uint8Array(x)); o += 30 + nb.length + d.length;
  }
  const c = concat(cen), n = entries.length, end = []; if (big(o) || n > 65534) { const q = o + c.length, w64 = (v) => [...w32(v % 4294967296), ...w32(Math.floor(v / 4294967296))]; end.push(new Uint8Array([80, 75, 6, 6, ...w64(44), 45, 0, 45, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...w64(n), ...w64(n), ...w64(c.length), ...w64(o), 80, 75, 6, 7, 0, 0, 0, 0, ...w64(q), 1, 0, 0, 0])); }
  end.push(new Uint8Array([80, 75, 5, 6, 0, 0, 0, 0, ...w16(Math.min(n, 65535)), ...w16(Math.min(n, 65535)), ...w32(c.length), ...w32(big(o) ? 4294967295 : o), 0, 0])); return concat([...parts, c, ...end]);
}
