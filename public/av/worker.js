// One antivirus for all the files: the signatures are read once and stay in memory while the page is open.
import { createScanner } from './engine.js';
import init, * as yara from './yara_x.js';

const STORE = 'lab-av-'; let info, ready, scanner;
const hexOf = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
/** A signature file: from the copy kept by the browser, or from the site. It is used only if its checksum is right. */
async function get(name, onProgress) {
  const want = info[name.split('.')[0]], url = `/av/${name}?v=${want.sha256.slice(0, 12)}`; let box = null; try { box = await caches.open(STORE + '1'); } catch { /* private window */ }
  const right = async (b) => b.length === want.size && hexOf(await crypto.subtle.digest('SHA-256', b)) === want.sha256; const kept = await box?.match(url); if (kept) { const b = new Uint8Array(await kept.arrayBuffer()); if (await right(b)) { onProgress?.(1); return b; } }
  const r = await fetch(url); if (!r.ok) throw new Error('download'); const b = new Uint8Array(want.size), rd = r.body.getReader(); let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; if (n + value.length > b.length) throw new Error('download'); b.set(value, n); n += value.length; onProgress?.(n / want.size); }
  if (!(await right(b))) throw new Error('checksum'); if (box) { try { for (const k of await box.keys()) if (new URL(k.url).pathname === `/av/${name}`) await box.delete(k); await box.put(url, new Response(b)); } catch { /* no room: it will be downloaded again */ } } return b;
}
async function digests(u, onlyMd5) {
  const L = await import('../vendor/hashes.js'), m = await L.createMD5(), s = onlyMd5 ? null : await L.createSHA1(); m.init(); s?.init(); for (let i = 0; i < u.length; i += 2097152) { const p = u.subarray(i, i + 2097152); m.update(p); s?.update(p); }
  return { md5: m.digest('hex'), sha1: s?.digest('hex'), sha256: onlyMd5 ? '' : hexOf(await crypto.subtle.digest('SHA-256', u)) };
}
const start = (send) => (ready ||= (async () => { info = await (await fetch('/av/info.json', { cache: 'no-cache' })).json(); await init({ module_or_path: '/av/yara_x.wasm' }); scanner = createScanner({ get, info, digests, yara }); await scanner.load((k, p) => send({ load: k, p })); })().catch((e) => { ready = null; throw e; }));

let queue = Promise.resolve();
onmessage = ({ data: { id, blob, name } }) => { queue = queue.then(async () => { const send = (part) => postMessage({ id, part }); try { await start(send); send({ loaded: { files: info.files.n, sections: info.sections.n, rules: info.rules.n, made: info.made } }); const r = await scanner.scan(new Uint8Array(await blob.arrayBuffer()), name, send); postMessage({ id, ok: { ...r, made: info.made } }); } catch (e) { postMessage({ id, error: String(e?.message || e) }); } }); };
