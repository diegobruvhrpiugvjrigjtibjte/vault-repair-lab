// Removes the metadata and rebuilds the file. The content (pixels, sound, text) is copied as it is.
import { latin1, is, u16, u24, u32, bin, enc, concat, crc32, deflate, indexOf } from './bytes.js';
import { zipEntries, unzip, parse } from './parse.js';
import { detectId } from './detect.js';

const be16 = (n) => [n >> 8 & 255, n & 255], le16 = (n) => [n & 255, n >> 8 & 255], le32 = (n) => [n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24], be32 = (n) => [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255];

async function jpeg(u, log) {
  const out = [u.subarray(0, 2)], p = await parse(u, 'jpeg'), turn = p.flags.orientation; let i = 2;
  // without this the picture would appear on its side: the only thing kept is the direction
  if (turn > 1 && turn < 9) { const t = [...bin('Exif\0\0'), ...bin('MM\0*'), ...be32(8), ...be16(1), ...be16(0x112), ...be16(3), ...be32(1), ...be16(turn), 0, 0, ...be32(0)]; out.push(Uint8Array.from([0xff, 0xe1, ...be16(t.length + 2), ...t])); }
  while (i + 2 <= u.length) {
    if (u[i] !== 0xff) throw new Error('damaged'); const m = u[i + 1]; if (m === 0xff) { i++; continue; } if (m === 0xd9) { out.push(u.subarray(i, i + 2)); if (i + 2 < u.length) log.add('trailing'); return concat(out); }
    const l = u16(u, i + 2, false) + 2, d = i + 4; let drop = false;
    if (m === 0xfe) { drop = true; log.add('comment'); } else if (m >= 0xe1 && m <= 0xef) { const icc = m === 0xe2 && is(u, d, 'ICC_PROFILE'), adobe = m === 0xee && is(u, d, 'Adobe'); drop = !icc && !adobe; if (drop) log.add(is(u, d, 'Exif') ? 'Exif' : is(u, d, 'http://ns.adobe.com/x') ? 'XMP' : m === 0xed ? 'IPTC' : 'app'); }
    if (!drop) out.push(u.subarray(i, i + l)); i += l;
    if (m === 0xda) { const s = i; for (;;) { i = u.indexOf(0xff, i); if (i < 0 || i + 1 >= u.length) { out.push(u.subarray(s)); return concat(out); } if (u[i + 1] === 0 || (u[i + 1] >= 0xd0 && u[i + 1] <= 0xd7)) { i += 2; continue; } if (u[i + 1] === 0xff) { i++; continue; } break; } out.push(u.subarray(s, i)); }
  } return concat(out);
}
function png(u, log) { const out = [u.subarray(0, 8)]; let i = 8; while (i + 12 <= u.length) { const l = u32(u, i, false) + 12, t = latin1(u, i + 4, 4); if (/^(tEXt|zTXt|iTXt|eXIf|tIME|caBX|dSIG)$/.test(t)) log.add(t === 'eXIf' ? 'Exif' : t === 'tIME' ? 'dates' : 'text'); else out.push(u.subarray(i, i + l)); i += l; if (t === 'IEND') { if (i < u.length) log.add('trailing'); return concat(out); } } throw new Error('damaged'); }
function gif(u, log) { let i = 13 + (u[10] & 128 ? 3 << (u[10] & 7) + 1 : 0); const out = [u.subarray(0, i)], end = (p) => { while (p < u.length && u[p]) p += u[p] + 1; return p + 1; }; while (i < u.length) { const s = i; if (u[i] === 0x3b) { out.push(u.subarray(i, i + 1)); if (i + 1 < u.length) log.add('trailing'); return concat(out); } if (u[i] === 0x21) { i = end(i + 2); if (u[s + 1] === 0xfe) { log.add('comment'); continue; } if (u[s + 1] === 0xff && !/NETSCAPE|ANIMEXTS/.test(latin1(u, s + 3, 8))) { log.add('app'); continue; } } else if (u[i] === 0x2c) { const f = u[i + 9]; i = end(i + 11 + (f & 128 ? 3 << (f & 7) + 1 : 0)); } else throw new Error('damaged'); out.push(u.subarray(s, i)); } throw new Error('damaged'); }
function riff(u, log) { const end = Math.min(u.length, u32(u, 4) + 8), out = [Uint8Array.from(u.subarray(0, 12))]; let i = 12, x = -1; while (i + 8 <= end) { const t = latin1(u, i, 4), l = u32(u, i + 4), n = 8 + l + (l & 1), info = t === 'LIST' && latin1(u, i + 8, 4) === 'INFO'; if (/^(EXIF|XMP |_PMX|bext|iXML|id3 |ID3 |C2PA|cart|axml|aXML)$/.test(t) || info) log.add(t === 'EXIF' ? 'Exif' : /XMP|PMX/.test(t) ? 'XMP' : 'text'); else { if (t === 'VP8X') x = out.length; out.push(u.slice(i, Math.min(end, i + n))); } i += n; } if (x > 0) out[x][8] &= ~12; const r = concat(out); r.set(le32(r.length - 8), 4); if (end + (end & 1) < u.length) log.add('trailing'); return r; }
function mp3(u, log) { let a = 0, b = u.length; if (is(u, 0, 'ID3')) { a = 10 + ((u[6] & 127) << 21 | (u[7] & 127) << 14 | (u[8] & 127) << 7 | u[9] & 127); if (u[5] & 16) a += 10; log.add('ID3'); } if (is(u, b - 128, 'TAG')) { b -= 128; log.add('ID3'); } if (is(u, b - 32, 'APETAGEX')) { const l = u32(u, b - 20); b -= l; if (is(u, b - 32, 'APETAGEX')) b -= 32; log.add('APE'); } if (a >= b) throw new Error('damaged'); return u.slice(a, b); }
function flac(u, log) { const keep = []; let i = 4, last = false; while (!last && i + 4 <= u.length) { last = !!(u[i] & 128); const t = u[i] & 127, l = u24(u, i + 1); if (t === 0 || t === 3 || t === 5) keep.push(u.slice(i, i + 4 + l)); else if (t !== 1) log.add(t === 6 ? 'picture' : 'text'); i += 4 + l; } if (!keep.length) throw new Error('damaged'); keep.push(Uint8Array.from([4, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0])); keep.forEach((k, n) => { k[0] = k[0] & 127 | (n === keep.length - 1 ? 128 : 0); }); return concat([bin('fLaC'), ...keep, u.subarray(i)]); }
/** MP4 and MOV: sizes and positions do not change, the boxes with the data become empty space. */
function mp4(u0, log) { const u = u0.slice(), wipe = (i, l, why) => { u.set(bin('free'), i + 4); u.fill(0, i + (u32(u, i, false) === 1 ? 16 : 8), i + l); log.add(why); }; const walk = (a, b, d) => { for (let i = a; i + 8 <= b;) { let l = u32(u, i, false), h = 8; const t = latin1(u, i + 4, 4); if (l === 1) { l = u32(u, i + 8, false) * 4294967296 + u32(u, i + 12, false); h = 16; } else if (!l) l = b - i; if (l < h || i + l > b) { if (d === 0 && i + l > b) return; throw new Error('damaged'); } const p = i + h; if (t === 'udta' || (t === 'meta' && d > 0) || (t === 'uuid')) wipe(i, l, t === 'uuid' ? 'XMP' : 'text'); else if (t === 'mvhd' || t === 'tkhd' || t === 'mdhd') { const n = u[p] === 1 ? 16 : 8; if (u.subarray(p + 4, p + 4 + n).some((x) => x)) log.add('dates'); u.fill(0, p + 4, p + 4 + n); } else if (/^(moov|trak|mdia|moof|traf|mvex)$/.test(t)) walk(p, i + l, d + 1); i += l; } }; walk(0, u.length, 0); return u; }

export async function writeZip(files) {
  const out = [], dir = []; let o = 0;
  for (const f of files) { const n = enc(f.name), c = crc32(f.data), z = f.store || f.data.length < 32 ? f.data : await deflate(f.data), m = z === f.data || z.length >= f.data.length ? 0 : 8, d = m ? z : f.data, h = [...le16(20), ...le16(0x800), ...le16(m), 0, 0, 0x21, 0, ...le32(c), ...le32(d.length), ...le32(f.data.length), ...le16(n.length), 0, 0]; out.push(bin('PK\x03\x04'), Uint8Array.from(h), n, d); dir.push(bin('PK\x01\x02'), Uint8Array.from([20, 0, ...h, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...le32(o)]), n); o += 30 + n.length + d.length; }
  const cd = concat(dir); return concat([...out, cd, bin('PK\x05\x06'), Uint8Array.from([0, 0, 0, 0, ...le16(files.length), ...le16(files.length), ...le32(cd.length), ...le32(o), 0, 0])]);
}
const XH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', EMPTY = {
  'docProps/core.xml': XH + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>',
  'docProps/app.xml': XH + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"/>', 'docProps/custom.xml': XH + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"/>',
  'meta.xml': XH + '<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.3"><office:meta/></office:document-meta>',
};
async function office(u, log, id, depth) {
  const z = zipEntries(u); if (!z || z.list.some((f) => f.enc) || z.list.length > 5000) throw new Error('damaged'); const files = []; let total = 0;
  for (const f of z.list) { if (f.name.endsWith('/')) continue; if ((total += f.us) > 1073741824) throw new Error('size'); let data = await unzip(u, f); if (data.length !== f.us || data.cut) throw new Error('damaged'); if (EMPTY[f.name] && (id === 'odf') === (f.name === 'meta.xml')) { data = enc(EMPTY[f.name]); log.add('properties'); } else if (/^(word|xl|ppt)\/media\/|^Pictures\//.test(f.name) && !depth) { const k = detectId(data); if (['jpeg', 'png', 'webp', 'gif'].includes(k)) { try { const r = await clean(data, k, 1); if (r.removed.length) { data = r.bytes; log.add('pictures'); } } catch { /* leave it as it is */ } } } files.push({ name: f.name, data, store: f.method === 0 || f.name === 'mimetype' }); }
  if (z.list.some((f) => f.date > '1980-01-01 00:01')) log.add('dates'); const m = files.findIndex((f) => f.name === 'mimetype'); if (m > 0) files.unshift(files.splice(m, 1)[0]); return writeZip(files);
}
const RUN = { jpeg, png, gif, webp: riff, wav: riff, avi: riff, mp3, flac, mp4, mov: mp4, m4a: mp4, '3gp': mp4, docx: office, xlsx: office, pptx: office, odf: office };
export const CLEANABLE = Object.keys(RUN);
export async function clean(u, id, depth = 0) { if (!RUN[id]) throw new Error('unsupported'); const log = new Set(), bytes = await RUN[id](u, log, id, depth); return { bytes, removed: [...log] }; }
void indexOf;
