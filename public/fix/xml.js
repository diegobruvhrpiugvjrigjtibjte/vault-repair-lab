// Makes damaged XML well formed again, losing as little as possible.
const TAG = /^<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>$/;
// Elements that cannot contain themselves directly: when one opens inside another, the first was cut.
const ALONE = { 'w:p': ['w:txbxContent', 'w:tc', 'w:comment', 'w:footnote'], 'w:r': ['w:txbxContent', 'w:p', 'w:hyperlink', 'w:ins'], 'w:t': [], 'w:tr': ['w:tc'], 'w:tc': ['w:tbl'], row: [], c: [], si: [], 'a:p': [], 'a:r': [], 'a:t': [], 'p:sp': [], sheetData: [], 'text:p': ['draw:text-box', 'table:table-cell'], 'table:table-row': ['table:table-cell'], 'table:table-cell': ['table:table'], p: [], w: [] };
const TEXTY = new Set(['w:t', 'a:t', 't', 'v', 'f', 'w:instrText', 'w:delText']);

/** { xml, changed, dropped } — dropped counts the broken pieces that were left out. */
export function fixXml(src, { root = '' } = {}) {
  let s = src.replace(/^\uFEFF/, ''), dropped = 0, closed = 0; const c = s.replace(/[\0-\x08\x0b\x0c\x0e-\x1f\uFFFE\uFFFF]+|\uFFFD{2,}/g, () => { dropped++; return ''; }); s = c;
  const out = [], st = []; let i = 0, seen = false; const decl = s.match(/^\s*<\?xml[^>]*\?>/); out.push(decl ? decl[0].trim() : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'); if (decl) i = decl[0].length; while (/\s/.test(s[i] || '')) i++; let rootOpen = false;
  if (root && !/^\s*<[A-Za-z]/.test(s.slice(i))) { const f = s.indexOf('<', i); i = f < 0 ? s.length : f; dropped++; }
  if (root && s.slice(i, i + 400).search(new RegExp('<' + root.match(/^<([\w:]+)/)[1] + '[\\s>]')) !== 0) { out.push(root); st.push(...[...root.matchAll(/<([\w:]+)[^>]*>/g)].map((m) => m[1])); rootOpen = seen = true; }
  const text = (t) => { if (!t) return; if (!st.length) { if (t.trim()) dropped++; return; } out.push(t.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/gi, '&amp;')); };
  while (i < s.length) {
    const a = s.indexOf('<', i); if (a < 0) { text(s.slice(i)); break; } if (a > i) text(s.slice(i, a));
    if (s.startsWith('<!--', a)) { const e = s.indexOf('-->', a); if (e < 0) { dropped++; break; } i = e + 3; continue; } if (s.startsWith('<![CDATA[', a)) { const e = s.indexOf(']]>', a); if (e < 0) { dropped++; break; } if (st.length) out.push(s.slice(a, e + 3)); i = e + 3; continue; } if (s[a + 1] === '?' || s[a + 1] === '!') { const e = s.indexOf('>', a); if (e < 0) break; if (!seen) out.push(s.slice(a, e + 1)); i = e + 1; continue; }
    const e = s.indexOf('>', a), nx = s.indexOf('<', a + 1); if (e < 0) { dropped++; break; } if (nx >= 0 && nx < e) { dropped++; i = nx; continue; } const raw = s.slice(a, e + 1), m = raw.match(TAG); i = e + 1; if (!m || dup(m[3])) { dropped++; continue; }
    const [, close, name, , self] = m;
    if (close) { const k = st.lastIndexOf(name); if (k < 0) { dropped++; continue; } while (st.length > k + 1) { out.push(`</${st.pop()}>`); closed++; } st.pop(); out.push(`</${name}>`); if (!st.length) break; continue; }
    if (st.length && TEXTY.has(st.at(-1)) && !self) { out.push(`</${st.pop()}>`); closed++; }
    if (ALONE[name] && st.includes(name)) { let k = st.length - 1; while (k >= 0 && st[k] !== name && !ALONE[name].includes(st[k])) k--; if (k >= 0 && st[k] === name) while (st.length > k) { out.push(`</${st.pop()}>`); closed++; } }
    if (rootOpen && st.length === 1 && name === st[0]) continue; seen = true; out.push(raw); if (!self) st.push(name); else if (!st.length) break;
  }
  const n = st.length; while (st.length) out.push(`</${st.pop()}>`); const xml = out.join(''); return { xml, changed: dropped + closed + n > 0, dropped, closed: closed + n, empty: !seen };
}
const dup = (a) => { const n = [...a.matchAll(/([\w:.-]+)\s*=\s*["']/g)].map((m) => m[1]); return new Set(n).size !== n.length; };
export const wellFormed = (s) => { const r = fixXml(s); return !r.changed && !r.empty; };
export const xmlText = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([\da-f]+);/gi, (_, x, n) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, x ? 16 : 10) || 32))).replace(/&amp;/g, '&');
