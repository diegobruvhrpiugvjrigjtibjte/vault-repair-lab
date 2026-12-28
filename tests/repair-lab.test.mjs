// Engine of Vault Repair Lab: photos, video, documents, archives, personal data, reports.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = [path.join(here, '../../repair-lab/'), path.join(here, '../public/')].find((d) => fs.existsSync(path.join(d, 'fix/index.js'))), L = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const { repair } = await L('fix/index.js'), { makeDocx, makeXlsx } = await L('fix/office.js'), { readZip, writeZip } = await L('fix/zip.js'), { writeTar, writeGzip } = await L('fix/archive.js'), P = await L('lib/pii.js'), M = await L('app/messages.js'), Rep = await L('app/report.js');
const read = (f) => new Uint8Array(fs.readFileSync(path.join(here, 'fixtures/repair', f))), txt = (s) => new TextEncoder().encode(s), str = (u) => new TextDecoder().decode(u);
const noise = (u, at, n, seed = 7) => { const q = u.slice(); for (let i = 0; i < n; i++) { seed = seed * 1103515245 + 12345 & 0x7fffffff; q[(at < 1 ? q.length * at | 0 : at) + i] = seed >> 8; } return q; }, zero = (u, at, n) => { const q = u.slice(); q.fill(0, at < 1 ? q.length * at | 0 : at, (at < 1 ? q.length * at | 0 : at) + n); return q; };
const main = (r) => { const o = r.outputs.find((x) => x.main) || r.outputs[0]; assert.ok(o, 'no output: ' + JSON.stringify(r.log)); return o.bytes || (() => { const p = o.out.parts.map((x) => (x instanceof Uint8Array ? x : null)); return p.every(Boolean) ? new Uint8Array(Buffer.concat(p)) : null; })(); };
const saved = (r) => ['fixed', 'partial'].includes(r.status);

test('healthy files are recognised as healthy and left alone', async () => {
  for (const f of ['base.jpg', 'prog.jpg', 'p.png', 'v.mp4', 'v.mkv']) { const r = await repair(read(f), f); assert.equal(r.status, 'ok', f + ' ' + JSON.stringify(r.log)); assert.equal(r.outputs.length, 0, f); }
  const d = await makeDocx(['Hello', 'world']); assert.equal((await repair(d, 'a.docx')).status, 'ok');
});
test('a photo with a damaged stretch keeps most of its picture, and the result is itself healthy', async () => {
  for (const [f, u] of [['noise', noise(read('base.jpg'), .4, 200)], ['zeros', zero(read('base.jpg'), .5, 600)], ['progressive', noise(read('prog.jpg'), .6, 200)]]) { const r = await repair(u, 'x.jpg'); assert.ok(saved(r), f + ' ' + r.status); if (f !== 'progressive') assert.ok(r.good > 50, f + ' ' + r.good); assert.equal((await repair(main(r), 'x.jpg')).status, 'ok', f); }
});
test('a photo cut short is closed properly', async () => { const o = read('base.jpg'), r = await repair(o.slice(0, o.length * .6 | 0), 'x.jpg'); assert.equal(r.status, 'partial'); assert.ok(r.good > 35 && r.good < 90, String(r.good)); assert.equal((await repair(main(r), 'x.jpg')).status, 'ok'); });
test('a png with wrong checksums or a missing tail opens again', async () => {
  const o = read('p.png'), a = o.slice(); a[29] ^= 255; const r = await repair(a, 'p.png'); assert.equal(r.status, 'fixed'); assert.equal((await repair(main(r), 'p.png')).status, 'ok'); assert.equal(main(r).slice(16, 24).join(), o.slice(16, 24).join());
  const c = await repair(o.slice(0, o.length * .7 | 0), 'p.png'); assert.ok(saved(c)); assert.equal((await repair(main(c), 'p.png')).status, 'ok');
});
test('a file sent as text gets its bytes back exactly', async () => { const o = read('p.png'), q = []; for (const b of o) { if (b === 10) q.push(13); q.push(b); } const r = await repair(Uint8Array.from(q), 'p.png'); assert.ok(r.log.some((l) => l.id === 'ascii')); assert.ok(saved(r)); assert.equal((await repair(main(r), 'p.png')).status, 'ok'); });
test('video: a cut recording asks for a sample, and is rebuilt when it gets one', async () => {
  const o = read('v.mp4'), at = Buffer.from(o).indexOf('moov') - 4; assert.ok(at > 1000, 'index at the end'); const cut = o.slice(0, at), r = await repair(cut, 'v.mp4'); assert.ok(['ref', 'partial', 'fixed'].includes(r.status), r.status);
  const s = await repair(cut, 'v.mp4', { ref: o }); assert.ok(saved(s), s.status + JSON.stringify(s.log)); assert.ok(s.outputs.length);
});
test('zip: without its index every file comes back', async () => {
  const files = [{ name: 'a.txt', data: txt('first '.repeat(300)) }, { name: 'b/c.txt', data: txt('second '.repeat(300)) }], z = await writeZip(files), cd = Buffer.from(z).indexOf(Buffer.from([80, 75, 1, 2])), r = await repair(z.slice(0, cd), 'a.zip'); assert.ok(saved(r), r.status);
  const b = await readZip(main(r)); assert.deepEqual(b.entries.map((e) => [e.name, str(e.data)]), files.map((f) => [f.name, str(f.data)]));
});
test('tar.gz cut short gives back what is still there', async () => { const z = await writeGzip(writeTar([{ name: 'one.txt', data: txt('one '.repeat(200)) }, { name: 'two.bin', data: read('base.jpg') }])), r = await repair(z.slice(0, z.length * .7 | 0), 'a.tar.gz'); assert.ok(saved(r), r.status); assert.ok(r.files.some((f) => f.name === 'one.txt')); });
test('documents: a cut Word file keeps its text', async () => { const ps = Array.from({ length: 60 }, (_, i) => `Paragraph number ${i} with some words`), d = await makeDocx(ps), r = await repair(d.slice(0, d.length - 300), 'a.docx'); assert.ok(saved(r), r.status); const z = await readZip(main(r)), x = str(z.entries.find((e) => e.name === 'word/document.xml').data); assert.ok(x.includes('Paragraph number 30 ')); });
test('json: missing brackets are closed', async () => { const r = await repair(txt('{"a": [1, 2, {"b": "c"'), 'a.json'); assert.ok(saved(r), r.status); assert.deepEqual(JSON.parse(str(main(r))), { a: [1, 2, { b: 'c' }] }); });
test('hopeless files are called hopeless', async () => { for (const u of [new Uint8Array(0), new Uint8Array(5000)]) { const r = await repair(u, 'x.jpg'); assert.equal(r.status, 'failed'); assert.equal(r.outputs.length, 0); } });
test('random damage never throws', async () => { for (const f of ['base.jpg', 'prog.jpg', 'p.png', 'v.mp4', 'v.mkv']) for (let i = 0; i < 6; i++) { const o = read(f), r = await repair(noise(o, (i + .5) / 7, 40 + i * 60, i + 3), f); assert.ok(['ok', 'fixed', 'partial', 'ref', 'failed'].includes(r.status), f + i); } });

const T = 'Mario Rossi, nato a Roma il 12/03/1980, abita in Via Giuseppe Garibaldi 14, 00153 Roma (RM). Email mario.rossi@example.com, cell. 347 1234567. IBAN IT60 X054 2811 1010 0000 0123 456, CF RSSMRA80A01H501U, carta 4111 1111 1111 1111.';
test('personal data is found, and gone from the anonymous copy', async () => {
  const w = ['Mario Rossi'], kinds = new Set(P.scanText(T, w).map((x) => x.kind)); for (const k of ['email', 'iban', 'card']) assert.ok(kinds.has(k), k + ' in ' + [...kinds]); assert.ok(!P.scanText('order 4111111111111112, price 1.234,56, version 1.2.3', []).some((x) => x.kind === 'card'));
  const a = await P.anonymize(await makeDocx([T]), 'a.docx', { words: w }); assert.ok(a.hidden >= 6, String(a.hidden)); assert.equal((await P.inspect(a.bytes, 'a.docx', { words: w })).found.length, 0); const z = await readZip(a.bytes); for (const e of z.entries) assert.ok(!/Rossi|example\.com|4111/.test(str(e.data)), e.name);
  const x = await P.anonymize(await makeXlsx([{ name: 'S', rows: [[0, [T]]] }]), 'a.xlsx', { words: w }); assert.equal((await P.inspect(x.bytes, 'a.xlsx', { words: w })).found.length, 0);
});
test('rtf: author and dates go even when the text stays', async () => { const u = txt('{\\rtf1\\ansi{\\info{\\author Anna Esempio}{\\operator Anna Esempio}{\\creatim\\yr2024\\mo5\\dy1}}Hello world\\par}'), a = await P.anonymize(u, 'a.rtf', { hide: false }); assert.ok(!str(a.bytes).includes('Anna')); assert.ok(str(a.bytes).includes('Hello world')); });
test('no text can make the search for personal data hang', () => { const N = 100000; for (const s of [' ', 'a', 'via ', 'Via Aa ', 'nato a ', '1 ', '12-', '1.', 'a.', 'a@b.', '\n', 'Lorem Ipsum Dolor ', '12 Lorem Ipsum Dolor Sit ', 'IT60 X05 ', 'password ', '-----BEGIN PRIVATE KEY-----']) { const t = performance.now(); P.scanText(s.repeat(N / s.length), ['Mario Rossi']); assert.ok(performance.now() - t < 3000, JSON.stringify(s)); } });

test('every message of the engine has its words in both languages', () => {
  const ids = new Set(); for (const f of fs.readdirSync(path.join(ROOT, 'fix'))) for (const m of fs.readFileSync(path.join(ROOT, 'fix', f), 'utf8').matchAll(/\bid: '([a-z0-9]+)'/g)) ids.add(m[1]); assert.ok(ids.size > 50); assert.deepEqual([...ids].filter((i) => !M.KNOWN.includes(i)), []);
  for (const id of ids) for (const it of [false, true]) { const s = M.explain([{ id, n: 2, k: 'x' }], it)[0].s; assert.ok(s && !/undefined|NaN/.test(s), id + ': ' + s); }
});
test('the anonymous report names nothing', async () => {
  const res = await repair(noise(read('base.jpg'), .4, 200), 'Mario Rossi passport.jpg'); const f = { name: 'Mario Rossi passport.jpg', size: 27217, sha: 'a'.repeat(64), shaOut: 'b'.repeat(64), secs: 1.23, res }, on = JSON.stringify(Rep.data([f], { anon: true, it: false })), off = JSON.stringify(Rep.data([f], { anon: false, it: false })); assert.ok(off.includes('Mario Rossi') && off.includes('a'.repeat(64))); assert.ok(!/Mario|Rossi|passport|a{64}|b{64}|27217/.test(on)); assert.ok(!/\d{4}-\d\d-\d\d/.test(on));
});
