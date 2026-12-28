// Personal data: found in the text and in the hidden fields of a file, and replaced on request.
// Codes with a check digit (IBAN, cards, Italian tax code, VAT number) are reported only when the check digit is right.
import { enc, latin1 } from './bytes.js';
import { parse } from './parse.js';
import { clean, CLEANABLE } from './clean.js';
import { detectId, extOf } from './detect.js';
import { readZip, writeZip } from '../fix/zip.js';
import { xmlText } from '../fix/xml.js';
import { decode } from '../fix/text.js';
import { oldOffice } from '../fix/cfb.js';
import { plain, kindOf } from '../fix/office.js';

/** kind: [English, Italian, English label, Italian label] */
export const KINDS = {
  email: ['Email address', 'Indirizzo email', 'email', 'email'], phone: ['Phone number', 'Numero di telefono', 'phone', 'telefono'], iban: ['Bank account (IBAN)', 'Conto bancario (IBAN)', 'iban', 'iban'], card: ['Payment card', 'Carta di pagamento', 'card', 'carta'],
  cf: ['Italian tax code', 'Codice fiscale', 'tax code', 'codice fiscale'], vat: ['VAT number', 'Partita IVA', 'vat', 'partita iva'], ssn: ['US social security number', 'Previdenza sociale USA', 'ssn', 'ssn'], address: ['Street address', 'Indirizzo', 'address', 'indirizzo'],
  birth: ['Date of birth', 'Data di nascita', 'birth', 'nascita'], ip: ['Network address (IP)', 'Indirizzo di rete (IP)', 'ip', 'ip'], place: ['Coordinates of a place', 'Coordinate di un luogo', 'place', 'luogo'], secret: ['Password or key', 'Password o chiave', 'secret', 'segreto'], word: ['Word chosen by you', 'Parola scelta da te', 'hidden', 'nascosto'],
};
const digits = (s) => s.replace(/\D/g, '');
const luhn = (d) => { let s = 0; for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i & 1) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; };
const mod97 = (s) => { let r = 0; for (const c of s.slice(4) + s.slice(0, 4)) { const v = parseInt(c, 36); r = (r * (v > 9 ? 100 : 10) + v) % 97; } return r === 1; };
const IBAN = { AD: 24, AE: 23, AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20, ES: 24, FI: 18, FR: 27, GB: 22, GI: 23, GR: 27, HR: 21, HU: 28, IE: 22, IL: 23, IS: 26, IT: 27, LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, SA: 24, SE: 24, SI: 19, SK: 24, SM: 27, TR: 26, UA: 29, VA: 22 };
const ODD = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
const taxCode = (s) => { let n = 0; for (let i = 0; i < 15; i++) { const v = s.charCodeAt(i) < 58 ? +s[i] : s.charCodeAt(i) - 65; n += i & 1 ? v : ODD[v]; } return String.fromCharCode(65 + n % 26) === s[15]; };
const MONTH = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|january|february|march|april|may|june|july|august|september|october|november|december', DATE = `(?:\\d{1,2}[/.\\- ]\\d{1,2}[/.\\- ]\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}°? (?:${MONTH}) \\d{4}|(?:${MONTH}) \\d{1,2},? \\d{4})`;
// The order matters: a piece of text already taken is not looked at again.
const RULES = [
  ['secret', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g], ['secret', /\b(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|sk_live_[A-Za-z0-9]{20,}|xox[abprs]-[A-Za-z0-9-]{20,}|AIza[A-Za-z0-9_-]{35})\b/g],
  ['secret', /(?<=\b(?:password|passwd|pwd|parola d.ordine|passcode)\s{0,3}[:=]\s{0,3})[^\s<>"',;[][^\s<>"',;]{3,63}/gi], ['email', /[\p{L}\p{N}_%+'-][\p{L}\p{N}._%+'-]{0,63}@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+\p{L}{2,24}/gu],
  ['iban', /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}/g, (s) => { const c = s.replace(/ /g, ''), n = IBAN[c.slice(0, 2)]; if (!n || c.length < n || !mod97(c.slice(0, n))) return 0; let k = 0, i = 0; while (k < n) if (s[i++] !== ' ') k++; return i; }],
  ['cf', /\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]\b/gi, (s) => taxCode(s.toUpperCase())],
  ['card', /(?<![\d.,+-])(?:\d[ -]?){12,18}\d(?![\d.,]\d|\d)/g, (s) => { const d = digits(s); return d.length >= 13 && d.length <= 19 && /^(4|5[1-5]|2[2-7]|3[47]|6(?:011|5)|3(?:0[0-5]|[68]))/.test(d) && (d[0] !== '4' || [13, 16, 19].includes(d.length)) && (!/^(5|2)/.test(d) || d.length === 16) && !/^(\d)\1+$/.test(d) && luhn(d); }],
  ['vat', /(?<=(?:p(?:artita)?\.? ?iva|p\.i\.|vat(?: (?:no|number|n)\.?)?)\s{0,2}[:.]?\s{0,2}(?:IT)?\s?)\d{11}\b/gi, (s) => luhn(s)], ['ssn', /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g],
  ['place', /(?<![\d.])-?\d{1,2}\.\d{4,8}\s?°?\s?[NS]?\s?[,;]\s?-?\d{1,3}\.\d{4,8}\s?°?\s?[EWO]?(?![\d.])/g], ['ip', /(?<![\d.\w]|\bvers(?:ion|ione)?\.? ?|\brelease )(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.\w])/g, (s) => !/^(0|127|255)\./.test(s) && !/(^|\.)0\.0(\.|$)/.test(s)],
  ['birth', new RegExp(`(?<=(?:nat[oa](?: a [\\p{L} ()']{2,40}?)?,?(?: il)?|data di nascita|date of birth|birth ?date|born(?: on)?|d\\.?o\\.?b\\.?)\\s{0,3}:?\\s{0,3})${DATE}`, 'giu')],
  ['address', /(?<![\p{L}\p{N}])(?:via|viale|v\.le|piazza|p\.zza|piazzale|corso|largo|vicolo|strada|contrada|lungomare)\s{1,3}(?:[\p{L}'’.]{1,24}|\d{1,2})(?:\s(?:[\p{L}'’.]{1,24}|\d{1,2})){0,5}?,?\s?(?:n\.?°?\s?)?\d{1,4}(?!\d)(?:\/?[a-zA-Z]\b)?(?:\s?[,-]?\s?\d{5}\s\p{L}[\p{L}']{1,24}(?:\s\p{Lu}[\p{L}']{1,24})?(?:\s\([A-Z]{2}\))?)?/giu, (s) => /^\S+\s+(?:(?:d[aei]l?l?[aeio]?|di|della|\d{1,2})\s)?[\p{Lu}\d]/u.test(s) && /\s\p{Lu}/u.test(s)],
  ['address', /\b\d{1,5}\s(?:\p{Lu}[\p{L}'.]*\s){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Boulevard|Blvd|Court|Ct|Square|Sq|Way|Place|Terrace|Close)\b\.?(?:,\s\p{Lu}[\p{L} ]{2,30})?(?:,\s[A-Z]{2}\s\d{5}(?:-\d{4})?|,?\s[A-Z]{1,2}\d[A-Z\d]?\s\d[A-Z]{2})?/gu],
  ['phone', /(?<![\w.,+-])(?:\+|00)[1-9]\d{0,2}(?:[ ./()-]{0,2}\d){7,12}(?![\d\w])/g], ['phone', /(?<![\w.,+-])3[2-9]\d[ ./-]?\d{3}[ .-]?\d{3,4}(?![\d\w]|[.,]\d)/g, (s) => [9, 10].includes(digits(s).length)], ['phone', /(?<![\w.,+-])0\d{1,3}[ ./-]\d{2,4}[ .-]?\d{2,4}(?:[ .-]?\d{1,3})?(?![\d\w]|[./-]\d)/g, (s) => digits(s).length >= 8 && digits(s).length <= 11 && !/^0\d[./-]\d\d[./-]\d{2,4}$/.test(s)],
  ['phone', /(?<![\w.,+-])\(?[2-9]\d{2}\)?[ .-]\d{3}[ .-]\d{4}(?![\d\w-])/g],
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Personal data in a text: [{ kind, value, at, end }], in order and without overlaps. */
export function scanText(text, words = []) {
  if (text.length > 200) text = text.replace(/(?:[\da-f]{2}\s*){100,}|[A-Za-z\d+/=]{200,}/gi, (m) => '\u0001'.repeat(m.length)); // pictures written as text
  const got = [], free = (a, b) => !got.some((g) => a < g.end && b > g.at); const run = (kind, re, test) => { for (const m of text.matchAll(re)) { let e = m[0].length; if (test) { const r = test(m[0]); if (!r) continue; if (typeof r === 'number') e = r; } const v = m[0].slice(0, e).trimEnd(); if (v && free(m.index, m.index + v.length)) got.push({ kind, value: v, at: m.index, end: m.index + v.length }); if (got.length > 20000) return; } };
  for (const w of [...words].sort((a, b) => b.length - a.length)) if (w.trim().length > 1) run('word', new RegExp(`(?<![\\p{L}\\p{N}])${esc(w.trim()).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu')); for (const [k, re, t] of RULES) run(k, re, t); return got.sort((a, b) => a.at - b.at);
}
const same = (x) => x.kind + ':' + (['card', 'phone', 'iban', 'cf'].includes(x.kind) ? x.value.replace(/[\s./()-]/g, '').toLowerCase() : x.value.toLowerCase());
/** Same thing written many times: one line with the number of times. */
export function group(list) { const m = new Map(); for (const x of list) { const k = same(x), g = m.get(k); if (g) g.n++; else m.set(k, { kind: x.kind, value: x.value, n: 1 }); } return [...m.values()]; }
/** Shows only the ends of a value. */
export const mask = (kind, v) => { if (kind === 'secret') return '••••••••'; if (kind === 'email') { const [a, b] = v.split('@'); return a[0] + '•••@' + b; } const n = [...v].length, k = n > 12 ? 3 : n > 6 ? 2 : 1; return [...v].map((c, i) => (i < k || i >= n - k || /[\s.,/()-]/.test(c) ? c : '•')).join(''); };

/** Gives every value a label: the same value always gets the same one, so the text can still be followed. */
export class Labels { constructor(it) { this.it = it; this.m = new Map(); this.c = {}; this.n = 0; } of(x) { const k = same(x); let l = this.m.get(k); if (!l) { this.c[x.kind] = (this.c[x.kind] || 0) + 1; l = `[${KINDS[x.kind][this.it ? 3 : 2]} ${this.c[x.kind]}]`; this.m.set(k, l); } this.n++; return l; } }
const wanted = (l, kinds) => (kinds ? l.filter((x) => x.kind === 'word' || kinds.includes(x.kind)) : l);
export function hideText(s, { words = [], kinds = null, labels }) { let o = '', p = 0; for (const x of wanted(scanText(s, words), kinds)) { o += s.slice(p, x.at) + labels.of(x); p = x.end; } return o + s.slice(p); }

const X = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), XA = (s) => X(s).replace(/"/g, '&quot;');
const PARA = /(?<=<\/(?:w:p|a:p|si|is|text:p|text:h|text|p|h\d|li|td)>)/, SEP = /^<(?:w:tab|w:br|w:cr|a:br|text:tab|text:line-break|br|text:s)\b/;
/** Text of an XML part, one paragraph at a time: a number can be split in many pieces of different style. */
function walkXml(xml, fn) { return xml.split(PARA).map((seg) => { const t = seg.split(/(<[^>]*>)/), map = []; let s = ''; t.forEach((p, i) => { if (i & 1) { if (SEP.test(p)) s += '\n'; return; } if (!p) return; const v = xmlText(p); map.push({ i, a: s.length, v }); s += v; }); const hits = fn(s); if (!hits?.length) return seg; for (const m of map) { let o = '', p = 0; const b = m.a + m.v.length; for (const h of hits) { if (h.end <= m.a || h.at >= b) continue; o += m.v.slice(p, Math.max(0, h.at - m.a)); if (h.at >= m.a) o += h.label; p = Math.min(m.v.length, h.end - m.a); } t[m.i] = X(o + m.v.slice(p)); } return t.join(''); }).join(''); }
const isText = (n) => /\.(xml|rels|x?html?|opf|ncx|vml)$/i.test(n) && !/(theme\d*|styles|settings|fontTable|webSettings|numbering|\[Content_Types\]|manifest|stylesWithEffects)\.xml$/i.test(n) && !/slideLayouts|slideMasters/.test(n);
const NUM = /<c\b((?:(?!\bt=)[^>])*)>(?:<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>))?<v>(\d{9,19})<\/v><\/c>/g;

async function openZip(u) { const z = await readZip(u, { ms: 1 }); if (!z.entries.length) throw new Error('damaged'); for (const e of z.entries) if (!e.dir && !e.data) throw new Error('damaged'); return z.entries.filter((e) => !e.dir); }
const officeText = (es) => { const out = []; for (const e of es) if (isText(e.name)) { const s = new TextDecoder().decode(e.data); walkXml(s, (t) => { if (t.trim()) out.push(t); }); for (const m of s.matchAll(NUM)) out.push(m[2]); for (const m of s.matchAll(/(?:Target|href)="(mailto:|tel:)([^"?]+)/gi)) out.push(decodeURIComponent(m[2].replace(/%(?![\da-f]{2})/gi, '%25'))); } return out.join('\n'); };
export const TEXTS = new Set(['json', 'xml', 'svg', 'html', 'rtf', 'csv', 'text', 'txt', 'md', 'log', 'ini', 'srt', 'vtt', 'yml', 'yaml', 'sql', 'tsv', 'gpx', 'kml', 'geojson', 'ics', 'vcf', 'eml', 'htm']);
const OFF = new Set(['docx', 'xlsx', 'pptx', 'odf', 'epub']);
const textual = (id, ext) => id === 'text' || TEXTS.has(id) || (id === 'unknown' && TEXTS.has(ext));

/** The bare text of a document, for the preview and for the search. */
export async function textOf(u, name) {
  const id = detectId(u); if (OFF.has(id)) { const m = new Map((await openZip(u)).map((e) => [e.name, e.data])), dec = new TextDecoder(); return plain(kindOf([...m.keys()]), m, (n) => (m.has(n) ? dec.decode(m.get(n)) : '')); }
  if (id === 'ole' || id === 'doc' || id === 'xls' || id === 'ppt') { const r = oldOffice(u); if (r.sheets) return r.sheets.map((s) => s.name + '\n' + [...s.rows].map(([, c]) => (c instanceof Map ? [...c.values()] : Object.values(c)).join('\t')).join('\n')).join('\n\n'); return (r.paragraphs || r.slides?.flat() || []).join('\n'); }
  if (extOf(name) === 'rtf' || id === 'rtf') return decode(u).s.replace(/\{\\\*?\\?(?:fonttbl|colortbl|stylesheet|info|pict|themedata|colorschememapping|latentstyles|datastore|generator|listtable|listoverridetable|rsidtbl)(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}/g, '').replace(/\\'([\da-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\u(-?\d+) ?\??/g, (_, n) => String.fromCharCode(n & 65535)).replace(/\\(par|line|row)\b ?/g, '\n').replace(/\\(tab|cell)\b ?/g, '\t').replace(/\\[a-z]+-?\d* ?|\\[^a-z]|[{}]/gi, '').trim(); return decode(u).s;
}
/** What a file says about people. extra: text taken from elsewhere (the pages of a PDF, an old document). */
export async function inspect(u, name, { extra = '', words = [] } = {}) {
  const id = detectId(u), ext = extOf(name), R = { id, fields: [], found: [], gps: null, canClean: CLEANABLE.includes(id) || id === 'rtf', canHide: OFF.has(id) || textual(id, ext), text: false }; let p = null; try { p = await parse(u, id, name); } catch { /* the hidden fields cannot be read */ }
  if (p) { R.fields = p.meta.filter((m) => m.p || /date|created|modified|software|producer|creator|make$|model|comment|title|subject|keywords|description/i.test(m.k)).slice(0, 200).map((m) => ({ g: m.g, k: m.k, v: m.v, p: !!m.p })); if (p.flags.gps) R.gps = p.flags.gps; }
  let t = extra; if (OFF.has(id)) { const es = await openZip(u); t += '\n' + officeText(es); let n = 0; for (const e of es) if (/\.(jpe?g|png|webp)$/i.test(e.name) && n++ < 60) { try { const q = await parse(e.data, detectId(e.data), e.name); if (q.flags.gps) { R.gps ||= q.flags.gps; R.fields.push({ g: e.name.split('/').pop(), k: 'Position', v: q.flags.gps.join(', '), p: true }); } } catch { /* next one */ } } }
  else if (textual(id, ext)) t += '\n' + decode(u).s; else if (['ole', 'doc', 'xls', 'ppt'].includes(id)) { try { t += '\n' + await textOf(u, name); } catch { /* not readable */ } } if (t.trim()) { R.text = true; R.found = group(scanText(t.slice(0, 2e7), words)); } return R;
}
/** A copy without personal data. kinds: which ones to hide in the text (null = all). */
export async function anonymize(u, name, { words = [], kinds = null, it = false, meta = true, hide = true } = {}) {
  const id = detectId(u), labels = new Labels(it), removed = new Set(); let b = u; if (hide && OFF.has(id)) { const es = await openZip(u), opt = { words, kinds, labels }; for (const e of es) { if (!isText(e.name)) continue; const s = new TextDecoder().decode(e.data); let r = walkXml(s, (t) => wanted(scanText(t, words), kinds).map((h) => ({ ...h, label: labels.of(h) }))); r = r.replace(/((?:Target|href)=")(mailto:|tel:)([^"]+)"/gi, (_, a) => `${a}#"`); r = r.replace(NUM, (all, at, v) => { const h = wanted(scanText(v, words), kinds); return h.length ? `<c${at} t="inlineStr"><is><t>${X(hideText(v, opt))}</t></is></c>` : all; }); if (/comments|people|footnotes|endnotes|document/i.test(e.name)) r = r.replace(/(w:(?:author|initials)=")[^"]*"/g, '$1-"'); if (r !== s) { e.data = enc(r); e.raw = e.packed = e.crc = undefined; } } const m = es.findIndex((e) => e.name === 'mimetype'); if (m > 0) es.unshift(es.splice(m, 1)[0]); b = await writeZip(es, { store: (n) => n === 'mimetype' }); }
  else if ((hide || (meta && id === 'rtf')) && textual(id, extOf(name))) { const d = decode(u), k = id === 'text' || id === 'unknown' ? extOf(name) : id, lab = ['json', 'geojson', 'csv', 'rtf'].includes(k) ? { of: (x) => labels.of(x) } : labels; const T = (x) => (hide ? hideText(x, { words, kinds, labels: lab }) : x); b = enc(T(k === 'rtf' && meta ? d.s.replace(/\{\\(?:\*\\)?(author|operator|company|manager|title|subject|keywords|doccomm|category|hlinkbase|creatim|revtim|printim|buptim)\b[^{}]*\}/g, () => { removed.add('properties'); return ''; }) : d.s)); }
  if (meta && CLEANABLE.includes(detectId(b))) { const r = await clean(b, detectId(b)); b = r.bytes; r.removed.forEach((x) => removed.add(x)); } void XA; void latin1; return { bytes: b, removed: [...removed], hidden: labels.n, labels: labels.m.size };
}
