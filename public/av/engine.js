// Antivirus of Vault File Lab: known fingerprints (ClamAV) and YARA rules (YARA-X). Nothing leaves the browser.
import { detectId, carve, TYPES } from '../lib/detect.js';
import { zipEntries, unzip } from '../lib/parse.js';
import { inflate, latin1, indexOf, concat, bin, is, u16, u32, hex } from '../lib/bytes.js';

const DEPTH = 4, MAX_ITEMS = 400, MAX_TOTAL = 256 * 1048576, MAX_RULES = 128 * 1048576;
export const unpack = async (u) => { const r = new Uint8Array(u.length); for (let i = 0; i < u.length; i++) r[i] = u[i] ^ 0xa5; return inflate(r, 'gzip', 128 * 1048576); };

/** A sorted table of 48 bit prefixes. The chance that a different file has the same prefix is about one in a hundred million. */
export function readTable(u) {
  const nn = u32(u, 0), n = u32(u, 4), na = u32(u, 8), names = JSON.parse(latin1(u, 12, nn)), hi = new Uint32Array(n), lo = new Uint16Array(n), fam = new Uint16Array(n); let p = 12 + nn, v = 0; const at = p + na;
  const next = () => { let x = 0, m = 1, b; do { b = u[p++]; x += (b & 127) * m; m *= 128; } while (b > 127); return x; };
  for (let i = 0; i < n; i++) { v += next(); hi[i] = Math.floor(v / 65536); lo[i] = v % 65536; } p = at; for (let i = 0; i < n; i++) fam[i] = next();
  return { n, get(h) { const a = parseInt(h.slice(0, 8), 16), b = parseInt(h.slice(8, 12), 16); let l = 0, r = n - 1; while (l <= r) { const m = (l + r) >> 1, d = hi[m] - a || lo[m] - b; if (!d) return names[fam[m]]; if (d < 0) l = m + 1; else r = m - 1; } return null; } };
}

/** The sections of a Windows program, cut the way ClamAV does. */
export function sections(u, base = 0) {
  const p = base + u32(u, base + 60); if (!is(u, base, 'MZ') || !is(u, p, 'PE\0\0')) return []; const n = Math.min(96, u16(u, p + 6)), opt = p + 24, fa = u32(u, opt + 36) || 512, up = (x) => Math.ceil(x / fa) * fa, down = (x) => Math.floor(x / fa) * fa, out = [];
  for (let i = 0; i < n; i++) { const s = opt + u16(u, p + 20) + i * 40; if (s + 40 > u.length) break; const raw = base + down(u32(u, s + 20)), len = Math.min(up(u32(u, s + 16)), u.length - raw); if (len > 0) out.push({ name: latin1(u, s, 8).replace(/\0[\s\S]*$/, ''), offset: raw, length: len }); }
  return out;
}

const b64 = (s) => { try { return bin(atob(s.replace(/[^A-Za-z0-9+/=]/g, ''))); } catch { return null; } };
/** The file and everything that can be opened inside it. */
export async function collect(u, name, onItem) {
  const out = [], notes = new Set(); let total = 0;
  const add = async (bytes, path, depth, at) => {
    if (!bytes?.length) return; if (out.length >= MAX_ITEMS || (depth && total + bytes.length > MAX_TOTAL)) { notes.add('limit'); return; } if (depth) total += bytes.length;
    const id = detectId(bytes); out.push({ path, id, u: bytes, at, depth }); onItem?.(out.length, path); if (depth >= DEPTH) { if (['zip', 'gzip', 'docx', 'xlsx', 'pptx', 'jar', 'apk'].includes(id)) notes.add('deep'); return; }
    const in2 = (b, n, o) => add(b, [...path, n], depth + 1, o);
    if (is(bytes, 0, 'PK\x03\x04') || is(bytes, 0, 'PK\x05\x06')) { const z = zipEntries(bytes); if (!z) notes.add('damaged'); else for (const f of z.list) { if (f.name.endsWith('/')) continue; if (f.enc) { notes.add('locked'); continue; } if (f.us > 134217728) { notes.add('limit'); continue; } try { await in2(await unzip(bytes, f, 134217728), f.name); } catch { notes.add('unread'); } } return; }
    if (id === 'gzip') { try { await in2(await inflate(bytes, 'gzip', 134217728), (name || 'file').replace(/\.t?gz$/i, '') || 'gzip'); } catch { notes.add('unread'); } return; }
    if (['7z', 'rar', 'xz', 'bzip2', 'zstd', 'cab', 'lz4'].includes(id)) { notes.add('format'); return; }
    if (id === 'vault' || id === 'pgp' || id === 'age' || id === 'vsafe') { notes.add('locked'); return; }
    if (id === 'pdf') { const parts = []; let p = 0, n = 0, sum = 0; while (n < 2000 && sum < 33554432 && (p = indexOf(bytes, 'stream', p)) >= 0) { if (latin1(bytes, Math.max(0, p - 3), 3) === 'end') { p += 6; continue; } let a = p + 6; if (bytes[a] === 13) a++; if (bytes[a] === 10) a++; const e = indexOf(bytes, 'endstream', a); if (e < 0) break; if (/FlateDecode/.test(latin1(bytes, Math.max(0, p - 400), Math.min(400, p)))) { try { const d = await inflate(bytes.subarray(a, e), 'deflate', 16777216); parts.push(d); sum += d.length; } catch { /* a damaged part */ } } n++; p = e + 9; } if (parts.length) await in2(concat(parts), 'PDF streams'); }
    if (id === 'text' || id === 'unknown') { const s = latin1(bytes, 0, Math.min(bytes.length, 33554432)); if (/^(received|from|return-path|delivered-to|mime-version|date|subject|message-id|content-type):/im.test(s.slice(0, 4000))) for (const m of s.matchAll(/((?:^[\w-]+:[^\n]*\n(?:[ \t][^\n]*\n)*)+)\r?\n([A-Za-z0-9+/=\r\n]{40,})/gm)) if (/content-transfer-encoding:\s*base64/i.test(m[1])) { const d = b64(m[2]); if (d) await in2(d, m[1].match(/name="?([^"\r\n;]+)/i)?.[1] || 'attachment'); } }
    if (TYPES[id][4] !== 'exec' || depth === 0) { const c = carve(bytes, 60).filter((x) => ['pe', 'elf', 'ole', 'zip', 'docx', 'xlsx', 'pptx', 'jar', 'apk', 'pdf', 'gzip', 'lnk'].includes(x.id)); for (let i = 0; i < c.length && i < 40; i++) { const x = c[i]; await in2(bytes.subarray(x.offset, x.end || bytes.length), TYPES[x.id][0], x.offset); } }
  };
  await add(u, [name], 0, 0); return { items: out, notes: [...notes] };
}

const md = (m, k) => m.metadata.find((x) => x.identifier === k)?.value;
export function readMatch(m) {
  const http = (s) => (/^https?:\/\//.test(s || '') ? s : ''), score = Number(md(m, 'score')) || 60;
  return { rule: m.identifier, text: String(md(m, 'description') || ''), author: String(md(m, 'author') || ''), url: http(md(m, 'source_url')), ref: http(md(m, 'reference')), licence: http(md(m, 'license_url')), score, at: m.patterns.flatMap((p) => p.matches.map((x) => ({ o: x.offset, l: x.length }))).sort((a, b) => a.o - b.o).slice(0, 20) };
}

/** `get(name, onProgress)` returns the bytes of a signature file; `yara` is the module of YARA-X, already started. */
export function createScanner({ get, info, digests, yara }) {
  let files, secs, rules, fp;
  return {
    async load(onStep) {
      if (!files) { files = readTable(await unpack(await get('files.bin', (p) => onStep?.('files', p)))); fp = new Set(info.fp); }
      if (!rules) { const src = new TextDecoder().decode(await unpack(await get('rules.bin', (p) => onStep?.('rules', p)))); onStep?.('compile', 0); const c = new yara.Compiler(); try { c.addSource(src); if (c.errors.length) throw new Error('rules'); rules = c.build(); } finally { c.free(); } onStep?.('compile', 1); }
    },
    async scan(u, name, onStep) {
      const t0 = Date.now(), res = { hits: [], checked: { files: 0, sections: 0, rules: 0, bytes: 0 }, notes: [] }; const step = (k, i, n, what) => onStep?.({ k, i, n, what });
      step('inside', 0, 1); const { items, notes } = await collect(u, name, (n, p) => step('inside', n, 0, p.at(-1))); res.notes = notes; const clean = new Set(), where = (x) => ({ path: x.path, at: x.depth === 1 && x.at !== undefined ? x.at : undefined, type: x.id });
      for (let i = 0; i < items.length; i++) { const x = items[i]; step('files', i, items.length, x.path.at(-1)); const d = await digests(x.u); res.checked.files++; if (fp.has(d.md5.slice(0, 12)) || fp.has(d.sha256.slice(0, 12))) { clean.add(x); continue; } const n = files.get(d.md5) || files.get(d.sha1) || files.get(d.sha256); if (n) res.hits.push({ kind: 'file', name: n, ...where(x) }); }
      step('files', items.length, items.length);
      const pe = items.filter((x) => x.id === 'pe' && !clean.has(x)); if (pe.length) { if (!secs) secs = readTable(await unpack(await get('sections.bin', (p) => step('download', p, 1)))); for (let i = 0; i < pe.length; i++) for (const s of sections(pe[i].u)) { step('sections', i, pe.length, s.name); const d = await digests(pe[i].u.subarray(s.offset, s.offset + s.length), true); res.checked.sections++; const n = secs.get(d.md5); if (n) res.hits.push({ kind: 'section', name: n, section: s.name, ...where(pe[i]) }); } }
      step('sections', pe.length, pe.length); const total = items.reduce((a, x) => a + Math.min(x.u.length, MAX_RULES), 0); let done = 0;
      for (const x of items) { step('rules', done, total, x.path.at(-1)); if (!clean.has(x)) { const b = x.u.subarray(0, MAX_RULES); if (b.length < x.u.length) res.notes.push('large'); const s = rules.scanner(); try { s.setMaxMatchesPerPattern(20); s.setTimeoutMs(90000); const r = s.scan(b); for (const m of r.matches || []) if (!m.isPrivate) res.hits.push({ kind: 'rule', ...readMatch(m), ...where(x) }); } catch (e) { res.notes.push(/time/i.test(String(e)) ? 'time' : 'unread'); } finally { s.free(); } } done += Math.min(x.u.length, MAX_RULES); }
      step('rules', total, total); res.checked.rules = info.rules.n; res.checked.bytes = items.reduce((a, x) => a + x.u.length, 0);
      // the same rule on the container and on its content is one finding: the most precise place wins
      const key = new Map(); for (const x of res.hits) { const k = x.kind + (x.rule || x.name) + (x.section || ''), o = key.get(k); if (!o || x.path.length > o.path.length) key.set(k, x); } res.hits = [...key.values()].sort((a, b) => (a.kind === 'rule') - (b.kind === 'rule') || (b.score || 0) - (a.score || 0));
      res.notes = [...new Set(res.notes)]; res.items = items.length; res.known = clean.has(items[0]); res.level = res.hits.some((x) => x.kind !== 'rule') ? 'bad' : res.hits.some((x) => x.score >= 75) ? 'warn' : res.hits.length ? 'low' : 'none'; res.ms = Date.now() - t0; return res;
    },
  };
}
void hex;
