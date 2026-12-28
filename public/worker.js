// Everything heavy happens here, away from the page. One worker for each repair: stopping it stops the work at once.
import { repair, mimeOf } from './fix/index.js';
import { writeZip, readZip } from './fix/zip.js';
import { detectId, TYPES, extOf } from './lib/detect.js';
import { hex } from './lib/bytes.js';

const seven = async (o) => (await import('./vendor/7zz.js')).default({ ...o, locateFile: () => new URL('./vendor/7zz.wasm', import.meta.url).href });
const bytes = async (b) => new Uint8Array(await b.arrayBuffer());
/** Decoding a picture here means that a file made to attack the page never reaches it: only the colours come out. */
async function draw(blob, max) { const b = await createImageBitmap(blob); const k = Math.min(1, max / Math.max(b.width, b.height)); if (k === 1) return { bmp: b, w: b.width, h: b.height }; const o = { w: b.width, h: b.height }, w = Math.max(1, Math.round(b.width * k)), h = Math.max(1, Math.round(b.height * k)); const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, w, h); b.close(); return { bmp: c.transferToImageBitmap(), ...o }; }

const DO = {
  async repair({ blob, name, ref, force, clean, password, check }, send) {
    let last = 0; const r = await repair(blob, name, { ref, force, clean, password, seven, onStep: (p) => { const t = Date.now(); if (t - last > 120) { last = t; send({ p }); } } });
    for (const o of r.outputs) { o.blob = o.out ? o.out.blob(blob, o.type) : new Blob([o.bytes], { type: o.type }); o.size = o.blob.size; delete o.out; delete o.bytes; }
    // Second look: the repaired file goes through the same checks as a new one.
    const m = r.outputs[0]; if (check && m && !m.preview && !m.found) { send({ p: 1, check: true }); try { const q = await repair(m.blob, m.name, { seven, password }); r.second = q.status === 'ok' ? 'ok' : q.status; } catch { r.second = 'error'; } } return r;
  },
  draw: ({ blob, max = 1600 }) => draw(blob, max),
  async cover({ blob, boxes, type }) { const b = await createImageBitmap(blob), c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); g.fillStyle = '#000'; for (const [x, y, w, h] of boxes) g.fillRect(Math.floor(x * b.width), Math.floor(y * b.height), Math.ceil(w * b.width), Math.ceil(h * b.height)); return c.convertToBlob({ type, quality: .95 }); },
  async inspect({ blob, name, extra, words }) { const { inspect } = await import('./lib/pii.js'); return inspect(await bytes(blob), name, { extra, words }); },
  async text({ blob, name }) { const { textOf } = await import('./lib/pii.js'); return (await textOf(await bytes(blob), name)).slice(0, 200000); },
  async anonymize({ blob, name, ...o }) {
    const P = await import('./lib/pii.js'), u = await bytes(blob); if (detectId(u) === 'pdf') return pdfClean(u); const r = await P.anonymize(u, name, o), q = await P.inspect(r.bytes, name, { words: o.words }); return { blob: new Blob([r.bytes], { type: blob.type }), removed: r.removed, hidden: r.hidden, labels: r.labels, left: { found: q.found, fields: q.fields.filter((f) => f.p), gps: q.gps } };
  },
  async encrypt({ blob, name, password }) { const V = await import('./vendor/vault-engine.js'); const r = await V.encryptPasswordVault(await bytes(blob), { name, type: blob.type || mimeOf(extOf(name)) }, password, { securityLevel: 'alta' }); return new Blob([r], { type: 'application/octet-stream' }); },
  async sha({ blob }) { const { createSHA256 } = await import('./vendor/hashes.js'), h = await createSHA256(); h.init(); for (let a = 0; a < blob.size; a += 4194304) h.update(await bytes(blob.slice(a, a + 4194304))); return h.digest('hex'); },
  async zip({ files }) { const used = new Set(), l = []; for (const f of files) { let n = f.name, i = 2; while (used.has(n.toLowerCase())) n = f.name.replace(/(\.[^.]*)?$/, `-${i++}$1`); used.add(n.toLowerCase()); l.push({ name: n, data: await bytes(f.blob) }); } return new Blob([await writeZip(l, { store: (n) => /\.(jpe?g|png|webp|gif|heic|mp4|mov|mkv|webm|avi|mp3|m4a|aac|ogg|zip|7z|rar|gz|docx|xlsx|pptx|pdf|vault)$/i.test(n) })], { type: 'application/zip' }); },
  async unzip({ blob, names }) { const z = await readZip(await bytes(blob), { ms: 1 }); return z.entries.filter((e) => names.includes(e.name) && e.data).map((e) => ({ name: e.name.split('/').pop(), blob: new Blob([e.data]) })); },
  async type({ blob, name }) { const id = detectId(await bytes(blob.slice(0, 1048576))); return { id, t: TYPES[id]?.slice(0, 2), ext: extOf(name) }; },
};
/** The hidden fields of a PDF (author, program, dates, XMP) are left out; its pages are not touched. */
async function pdfClean(u) { await import('./vendor/pdf-lib.min.js'); const { PDFDocument, PDFName, PDFDict } = globalThis.PDFLib, d = await PDFDocument.load(u, { updateMetadata: false }); d.context.trailerInfo.Info = undefined; d.catalog.delete(PDFName.of('Metadata')); d.catalog.delete(PDFName.of('PieceInfo')); for (const [ref, o] of d.context.enumerateIndirectObjects()) { const q = o instanceof PDFDict ? o : o?.dict; if (q instanceof PDFDict) { if (q.get(PDFName.of('Type'))?.toString() === '/Metadata') { d.context.delete(ref); continue; } q.delete(PDFName.of('Metadata')); q.delete(PDFName.of('PieceInfo')); q.delete(PDFName.of('LastModified')); } } const { inspect } = await import('./lib/pii.js'), b = await d.save({ useObjectStreams: true }), q = await inspect(b, 'a.pdf'); return { blob: new Blob([b], { type: 'application/pdf' }), removed: ['properties'], hidden: 0, labels: 0, left: { found: [], fields: q.fields.filter((f) => f.p), gps: null } }; }

onmessage = async ({ data: { id, op, args } }) => { try { const r = await DO[op](args || {}, (part) => postMessage({ id, part })); postMessage({ id, ok: r }, r?.bmp ? [r.bmp] : []); } catch (e) { postMessage({ id, error: String(e?.message || e) }); } }; void hex;
