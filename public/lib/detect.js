// What a file really is, read from its content and not from its name.
import { is, u16, u32, latin1, utf8, utf16, indexOf, entropy, randomEntropy } from './bytes.js';

// id: [name en, name it, extensions, mime, group]
export const TYPES = {
  png: ['PNG picture', 'Immagine PNG', 'png apng', 'image/png', 'image'], jpeg: ['JPEG picture', 'Immagine JPEG', 'jpg jpeg jpe jfif', 'image/jpeg', 'image'], gif: ['GIF picture', 'Immagine GIF', 'gif', 'image/gif', 'image'], webp: ['WebP picture', 'Immagine WebP', 'webp', 'image/webp', 'image'], bmp: ['BMP picture', 'Immagine BMP', 'bmp dib', 'image/bmp', 'image'], ico: ['Windows icon', 'Icona di Windows', 'ico cur', 'image/x-icon', 'image'], tiff: ['TIFF picture', 'Immagine TIFF', 'tif tiff dng nef cr2 arw orf', 'image/tiff', 'image'], heic: ['HEIC picture', 'Immagine HEIC', 'heic heif hif', 'image/heic', 'image'], avif: ['AVIF picture', 'Immagine AVIF', 'avif', 'image/avif', 'image'], psd: ['Photoshop document', 'Documento di Photoshop', 'psd psb', 'image/vnd.adobe.photoshop', 'image'], svg: ['SVG drawing', 'Disegno SVG', 'svg', 'image/svg+xml', 'image'], jxl: ['JPEG XL picture', 'Immagine JPEG XL', 'jxl', 'image/jxl', 'image'],
  pdf: ['PDF document', 'Documento PDF', 'pdf ai', 'application/pdf', 'doc'], docx: ['Word document', 'Documento Word', 'docx docm dotx dotm', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'doc'], xlsx: ['Excel workbook', 'Cartella di Excel', 'xlsx xlsm xltx xltm', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'doc'], pptx: ['PowerPoint presentation', 'Presentazione PowerPoint', 'pptx pptm ppsx potx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'doc'], odf: ['OpenDocument file', 'File OpenDocument', 'odt ods odp odg ott ots', 'application/vnd.oasis.opendocument', 'doc'], epub: ['EPUB book', 'Libro EPUB', 'epub', 'application/epub+zip', 'doc'], ole: ['Old Office document (OLE)', 'Vecchio documento Office (OLE)', 'doc xls ppt msg msi vsd pub dot xlt', 'application/x-ole-storage', 'doc'], rtf: ['RTF document', 'Documento RTF', 'rtf', 'application/rtf', 'doc'], ps: ['PostScript document', 'Documento PostScript', 'ps eps ai', 'application/postscript', 'doc'],
  zip: ['ZIP archive', 'Archivio ZIP', 'zip cbz kmz ipa xpi vsix nupkg whl', 'application/zip', 'archive'], jar: ['Java archive', 'Archivio Java', 'jar war ear', 'application/java-archive', 'exec'], apk: ['Android app', 'App Android', 'apk apks aab xapk', 'application/vnd.android.package-archive', 'exec'], gzip: ['GZIP archive', 'Archivio GZIP', 'gz tgz gzip svgz', 'application/gzip', 'archive'], bzip2: ['BZIP2 archive', 'Archivio BZIP2', 'bz2 tbz2 bz', 'application/x-bzip2', 'archive'], xz: ['XZ archive', 'Archivio XZ', 'xz txz', 'application/x-xz', 'archive'], zstd: ['Zstandard archive', 'Archivio Zstandard', 'zst tzst', 'application/zstd', 'archive'], lz4: ['LZ4 archive', 'Archivio LZ4', 'lz4', 'application/x-lz4', 'archive'], '7z': ['7-Zip archive', 'Archivio 7-Zip', '7z', 'application/x-7z-compressed', 'archive'], rar: ['RAR archive', 'Archivio RAR', 'rar cbr', 'application/vnd.rar', 'archive'], tar: ['TAR archive', 'Archivio TAR', 'tar', 'application/x-tar', 'archive'], cab: ['Windows CAB archive', 'Archivio CAB di Windows', 'cab', 'application/vnd.ms-cab-compressed', 'archive'], iso: ['Disc image', 'Immagine di disco', 'iso', 'application/x-iso9660-image', 'archive'],
  pe: ['Windows program', 'Programma di Windows', 'exe dll sys scr ocx cpl efi mui', 'application/vnd.microsoft.portable-executable', 'exec'], dos: ['DOS program', 'Programma DOS', 'exe com', 'application/x-msdos-program', 'exec'], elf: ['Linux program (ELF)', 'Programma Linux (ELF)', 'elf so o ko axf', 'application/x-elf', 'exec'], macho: ['macOS program (Mach-O)', 'Programma macOS (Mach-O)', 'dylib bundle o macho', 'application/x-mach-binary', 'exec'], class: ['Java class', 'Classe Java', 'class', 'application/java-vm', 'exec'], dex: ['Android code (DEX)', 'Codice Android (DEX)', 'dex', 'application/octet-stream', 'exec'], wasm: ['WebAssembly module', 'Modulo WebAssembly', 'wasm', 'application/wasm', 'exec'], lnk: ['Windows shortcut', 'Collegamento di Windows', 'lnk', 'application/x-ms-shortcut', 'exec'], script: ['Script', 'Script', 'sh bash py pl rb js', 'text/x-shellscript', 'exec'],
  mp3: ['MP3 audio', 'Audio MP3', 'mp3', 'audio/mpeg', 'media'], wav: ['WAV audio', 'Audio WAV', 'wav wave', 'audio/wav', 'media'], flac: ['FLAC audio', 'Audio FLAC', 'flac', 'audio/flac', 'media'], ogg: ['OGG media', 'Contenuto OGG', 'ogg oga ogv opus', 'audio/ogg', 'media'], aac: ['AAC audio', 'Audio AAC', 'aac', 'audio/aac', 'media'], midi: ['MIDI music', 'Musica MIDI', 'mid midi', 'audio/midi', 'media'], m4a: ['M4A audio', 'Audio M4A', 'm4a m4b', 'audio/mp4', 'media'], mp4: ['MP4 video', 'Video MP4', 'mp4 m4v', 'video/mp4', 'media'], mov: ['QuickTime video', 'Video QuickTime', 'mov qt', 'video/quicktime', 'media'], '3gp': ['3GP video', 'Video 3GP', '3gp 3g2', 'video/3gpp', 'media'], avi: ['AVI video', 'Video AVI', 'avi', 'video/x-msvideo', 'media'], mkv: ['Matroska or WebM video', 'Video Matroska o WebM', 'mkv webm mka', 'video/x-matroska', 'media'], flv: ['Flash video', 'Video Flash', 'flv', 'video/x-flv', 'media'], asf: ['Windows Media file', 'File Windows Media', 'wmv wma asf', 'video/x-ms-asf', 'media'],
  sqlite: ['SQLite database', 'Database SQLite', 'sqlite sqlite3 db db3 s3db', 'application/vnd.sqlite3', 'data'], ttf: ['Font (TrueType or OpenType)', 'Carattere (TrueType o OpenType)', 'ttf otf ttc', 'font/ttf', 'data'], woff: ['Web font', 'Carattere per il web', 'woff woff2', 'font/woff2', 'data'], pcap: ['Network capture', 'Cattura di rete', 'pcap cap pcapng', 'application/vnd.tcpdump.pcap', 'data'], evtx: ['Windows event log', 'Registro eventi di Windows', 'evtx', 'application/x-ms-evtx', 'data'], regf: ['Windows registry hive', 'Registro di sistema di Windows', 'hiv dat', 'application/x-ms-registry', 'data'], kdbx: ['KeePass password database', 'Archivio password KeePass', 'kdbx kdb', 'application/x-keepass2', 'crypto'],
  vault: ['Vault Semplice encrypted file', 'File cifrato di Vault Semplice', 'vault', 'application/octet-stream', 'crypto'], vskey: ['Vault Semplice key', 'Chiave di Vault Semplice', 'vspriv vspub vsrecap json txt', 'application/json', 'crypto'], vsafe: ['Vault Safe backup', 'Backup di Vault Safe', 'vsafe', 'application/octet-stream', 'crypto'], pgp: ['OpenPGP message or key', 'Messaggio o chiave OpenPGP', 'asc pgp gpg sig', 'application/pgp-encrypted', 'crypto'], pem: ['Certificate or key (PEM)', 'Certificato o chiave (PEM)', 'pem crt cer key csr', 'application/x-pem-file', 'crypto'], age: ['File encrypted with age', 'File cifrato con age', 'age', 'application/octet-stream', 'crypto'], openssl: ['File encrypted with OpenSSL', 'File cifrato con OpenSSL', 'enc aes', 'application/octet-stream', 'crypto'], luks: ['Encrypted disk (LUKS)', 'Disco cifrato (LUKS)', 'img luks', 'application/octet-stream', 'crypto'],
  json: ['JSON data', 'Dati JSON', 'json webmanifest map ipynb geojson', 'application/json', 'text'], xml: ['XML data', 'Dati XML', 'xml xsd xsl plist rss gpx kml csproj xaml config resx', 'application/xml', 'text'], html: ['Web page', 'Pagina web', 'html htm xhtml', 'text/html', 'text'], text: ['Text', 'Testo', '*', 'text/plain', 'text'],
  empty: ['Empty file', 'File vuoto', '*', 'application/octet-stream', 'data'], unknown: ['Unknown format', 'Formato sconosciuto', '*', 'application/octet-stream', 'data'],
};
// extensions that contain plain text: they are fine for "text", never for a picture or a program
const TEXT_EXT = new Set('txt md csv tsv log ini cfg conf yml yaml toml js mjs cjs ts tsx jsx css scss html htm xml json svg py rb php java c h cpp hpp cs go rs kt swift sh bash bat cmd ps1 psm1 vbs sql tex srt vtt ics vcf eml reg inf nfo env gitignore properties gradle lua pl r m asm s diff patch pem crt cer key csr asc lock rtf ps eps sum sha256 md5 url'.split(' '));

const MAGIC = [
  ['png', '\x89PNG\r\n\x1a\n'], ['jpeg', '\xff\xd8\xff'], ['gif', 'GIF87a'], ['gif', 'GIF89a'], ['pdf', '%PDF-'], ['ps', '%!PS'], ['7z', '7z\xbc\xaf\x27\x1c'], ['rar', 'Rar!\x1a\x07'], ['gzip', '\x1f\x8b\x08'], ['bzip2', 'BZh'], ['xz', '\xfd7zXZ\0'], ['zstd', '\x28\xb5\x2f\xfd'], ['lz4', '\x04\x22\x4d\x18'], ['cab', 'MSCF\0\0\0\0'],
  ['elf', '\x7fELF'], ['wasm', '\0asm'], ['dex', 'dex\n03'], ['lnk', 'L\0\0\0\x01\x14\x02\0'], ['ole', '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'], ['rtf', '{\\rtf'], ['tiff', 'II*\0'], ['tiff', 'MM\0*'], ['tiff', 'II+\0'], ['psd', '8BPS'], ['ico', '\0\0\x01\0'], ['ico', '\0\0\x02\0'], ['jxl', '\xff\x0a'], ['jxl', '\0\0\0\x0cJXL '],
  ['flac', 'fLaC'], ['ogg', 'OggS'], ['midi', 'MThd'], ['mkv', '\x1a\x45\xdf\xa3'], ['flv', 'FLV\x01'], ['asf', '\x30\x26\xb2\x75\x8e\x66\xcf\x11'], ['mp3', 'ID3'], ['sqlite', 'SQLite format 3\0'], ['ttf', '\0\x01\0\0\0'], ['ttf', 'OTTO'], ['ttf', 'ttcf'], ['woff', 'wOFF'], ['woff', 'wOF2'], ['pcap', '\xd4\xc3\xb2\xa1'], ['pcap', '\xa1\xb2\xc3\xd4'], ['pcap', '\x0a\x0d\x0d\x0a'], ['evtx', 'ElfFile\0'], ['regf', 'regf'], ['kdbx', '\x03\xd9\xa2\x9a'],
  ['vault', 'VSVLT'], ['vault', 'VSCORELK'], ['vsafe', 'VSSAFE'], ['age', 'age-encryption.org/'], ['openssl', 'Salted__'], ['luks', 'LUKS\xba\xbe'], ['pgp', '-----BEGIN PGP'], ['pem', '-----BEGIN '],
];

/** Text or not? Returns the encoding, or null. */
export function textEncoding(u) {
  if (!u.length) return null;
  if (is(u, 0, '\xef\xbb\xbf')) return 'UTF-8 BOM'; if (is(u, 0, '\xff\xfe') && u.length % 2 === 0) return 'UTF-16 LE'; if (is(u, 0, '\xfe\xff') && u.length % 2 === 0) return 'UTF-16 BE';
  const s = u.subarray(0, 65536); let ctl = 0, high = 0, zeroEven = 0, zeroOdd = 0;
  for (let i = 0; i < s.length; i++) { const b = s[i]; if (b === 0) { if (i & 1) zeroOdd++; else zeroEven++; } else if (b < 32 && b !== 9 && b !== 10 && b !== 13 && b !== 12 && b !== 27) ctl++; else if (b > 126) high++; }
  if (zeroOdd > s.length * .3 && zeroEven < s.length * .02 && ctl < s.length * .02) return 'UTF-16 LE'; if (zeroEven > s.length * .3 && zeroOdd < s.length * .02 && ctl < s.length * .02) return 'UTF-16 BE';
  if (zeroEven + zeroOdd || ctl > s.length * .01) return null;
  if (!high) return 'ASCII';
  try { new TextDecoder('utf-8', { fatal: true }).decode(s, { stream: true }); return 'UTF-8'; } catch { return high < s.length * .3 ? 'Windows-1252' : null; }
}

export function decodeText(u, encoding) { return encoding === 'UTF-16 LE' ? utf16(u) : encoding === 'UTF-16 BE' ? utf16(u, false) : encoding === 'Windows-1252' ? new TextDecoder('windows-1252').decode(u) : utf8(u); }

function ftyp(u) {
  const b = latin1(u, 8, 4), more = latin1(u, 8, Math.min(64, u32(u, 0, false) - 8));
  if (/avi[fs]/.test(more)) return 'avif'; if (/heic|heix|hevc|mif1|msf1|heim/.test(more)) return 'heic'; if (b === 'qt  ') return 'mov'; if (/^M4[AB]/.test(b)) return 'm4a'; if (/^3g/.test(b)) return '3gp'; return 'mp4';
}
function zipKind(u) {
  const head = latin1(u, 0, Math.min(u.length, 4096)), tail = latin1(u, Math.max(0, u.length - 262144));
  const m = head.match(/mimetypeapplication\/(epub\+zip|vnd\.oasis\.opendocument)/); if (m) return m[1].startsWith('epub') ? 'epub' : 'odf';
  const has = (s) => tail.includes(s) || head.includes(s);
  if (has('[Content_Types].xml')) { if (has('word/')) return 'docx'; if (has('xl/')) return 'xlsx'; if (has('ppt/')) return 'pptx'; }
  if (has('AndroidManifest.xml')) return 'apk'; if (has('META-INF/MANIFEST.MF')) return 'jar'; return 'zip';
}

export function detectId(u) {
  if (!u.length) return 'empty';
  if (is(u, 0, 'PK\x03\x04') || is(u, 0, 'PK\x05\x06') || is(u, 0, 'PK\x07\x08')) return zipKind(u);
  if (is(u, 0, 'RIFF') && u.length >= 12) { const k = latin1(u, 8, 4); if (k === 'WAVE') return 'wav'; if (k === 'WEBP') return 'webp'; if (k === 'AVI ') return 'avi'; }
  if (is(u, 4, 'ftyp')) return ftyp(u); if (/^(moov|mdat|wide|free)$/.test(latin1(u, 4, 4)) && u32(u, 0, false) >= 8) return 'mov';
  if (is(u, 0, 'MZ')) { const p = u32(u, 60); return is(u, p, 'PE\0\0') ? 'pe' : 'dos'; }
  if (is(u, 0, '\xca\xfe\xba\xbe')) return u32(u, 4, false) > 0 && u32(u, 4, false) < 20 ? 'macho' : 'class';
  if ([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(u32(u, 0, false))) return 'macho';
  if (is(u, 0, 'BM') && u.length > 26 && [12, 40, 52, 56, 64, 108, 124].includes(u32(u, 14))) return 'bmp';
  if (is(u, 0, '-----BEGIN VAULT SEMPLICE')) return is(u, 0, '-----BEGIN VAULT SEMPLICE RECOVERY') ? 'vskey' : 'vault';
  for (const [id, m] of MAGIC) if (is(u, 0, m)) { if (id === 'ico' && !(u16(u, 4) > 0 && u16(u, 4) < 256 && u.length > 22)) continue; if (id === 'jxl' && m.length === 2 && textEncoding(u)) continue; if (id === 'bzip2' && !(u[3] >= 49 && u[3] <= 57)) continue; return id; }
  if (is(u, 257, 'ustar')) return 'tar'; if (is(u, 32769, 'CD001')) return 'iso';
  if (u[0] === 0xff && (u[1] & 0xf6) === 0xf0) return 'aac'; if (u[0] === 0xff && (u[1] & 0xe0) === 0xe0 && (u[1] & 6) && (u[2] >> 4) !== 15 && (u[2] >> 2 & 3) !== 3 && u[2] >> 4) return 'mp3';
  const e = textEncoding(u);
  if (e) {
    const t = decodeText(u.subarray(0, 16384), e).replace(/^\ufeff/, '').trimStart(), low = t.slice(0, 2000).toLowerCase();
    if (/-----BEGIN VAULT SEMPLICE RECOVERY|CORE LOCK/.test(t)) return 'vskey'; if (/-----BEGIN VAULT SEMPLICE/.test(t) || /^\s*(VlNWTFQ|VlNDT1JFTE)[A-Za-z0-9+\/=\s]*$/.test(t)) return 'vault';
    const vf = /^\{/.test(t) && /"format"\s*:\s*"((?:vault-semplice|secure-vault-web)[^"]*)"/.exec(t); if (vf) return /public|private|key|recap/.test(vf[1]) ? 'vskey' : 'vault';
    if (/^#!/.test(t)) return 'script'; if (/^<\?xml/.test(low)) return /<svg[\s>]/.test(low) ? 'svg' : /<html[\s>]/.test(low) ? 'html' : 'xml'; if (/^<svg[\s>]/.test(low)) return 'svg'; if (/^(<!--[\s\S]*?-->\s*)?(<!doctype html|<html[\s>])/.test(low)) return 'html';
    if (/^[[{]/.test(t)) { try { JSON.parse(u.length <= 16384 ? t : decodeText(u.subarray(0, 20971520), e).replace(/^\ufeff/, '')); return 'json'; } catch { /* plain text */ } }
    return 'text';
  }
  return 'unknown';
}

const GENERIC = new Set('bin dat data db img enc tmp temp bak old raw dump part crdownload download'.split(' '));
const DOUBLE = /\.(pdf|docx?|xlsx?|pptx?|jpe?g|png|gif|txt|mp[34]|zip)\s*\.(exe|scr|com|bat|cmd|pif|js|vbs|ps1|lnk|hta|msi|jar)$/i;
export const extOf = (name) => (/\.([^./\\\s]{1,12})$/.exec(name) || [])[1]?.toLowerCase() || '';

export function identify(u, name) {
  const id = detectId(u), [en, it, exts, mime, group] = TYPES[id], ext = extOf(name), list = exts.split(' ');
  let match = 'ok';
  if (!ext) match = 'none'; else if (GENERIC.has(ext)) match = 'ok'; else if (id === 'unknown' || id === 'empty') match = 'unknown'; else if (group === 'text' || id === 'script' || id === 'svg') match = list.includes(ext) || TEXT_EXT.has(ext) ? 'ok' : Object.entries(TYPES).some(([k, t]) => t[4] !== 'text' && k !== 'script' && t[2].split(' ').includes(ext)) ? 'wrong' : 'unusual';
  else if (!list.includes(ext)) match = Object.entries(TYPES).some(([, t]) => t[2].split(' ').includes(ext)) || TEXT_EXT.has(ext) ? 'wrong' : 'unusual';
  return { id, en, it, mime, group, ext, exts: list.filter((x) => x !== '*'), match, encoding: textEncoding(u), doubleExt: DOUBLE.test(name), rtl: /[\u202a-\u202e\u2066-\u2069]/.test(name) };
}

// ---- files inside the file ----
const CARVE = [['png', '\x89PNG\r\n\x1a\n'], ['jpeg', '\xff\xd8\xff'], ['gif', 'GIF87a'], ['gif', 'GIF89a'], ['pdf', '%PDF-1.'], ['zip', 'PK\x03\x04'], ['7z', '7z\xbc\xaf\x27\x1c'], ['rar', 'Rar!\x1a\x07'], ['gzip', '\x1f\x8b\x08'], ['riff', 'RIFF'], ['mp4', 'ftyp'], ['pe', 'MZ'], ['elf', '\x7fELF'], ['ole', '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'], ['sqlite', 'SQLite format 3\0'], ['flac', 'fLaC'], ['ogg', 'OggS'], ['xz', '\xfd7zXZ\0'], ['cab', 'MSCF\0\0\0\0'], ['wasm', '\0asm\x01\0\0\0'], ['lnk', 'L\0\0\0\x01\x14\x02\0'], ['vault', 'VSVLT4P'], ['vault', 'VSCORELK'], ['pem', '-----BEGIN ']];
/** Looks for the beginning of known files at every position after the first. */
export function carve(u, max = 400) {
  const first = Array.from({ length: 256 }, () => null); for (const c of CARVE) (first[c[1].charCodeAt(0)] ||= []).push(c);
  const out = []; let oggSkip = -1;
  for (let i = 1; i < u.length - 4 && out.length < max; i++) {
    const list = first[u[i]]; if (!list) continue;
    for (const [id0, m] of list) {
      if (!is(u, i, m)) continue; let id = id0, o = i;
      if (id === 'jpeg' && !((u[i + 3] >= 0xe0 && u[i + 3] <= 0xef) || u[i + 3] === 0xdb || u[i + 3] === 0xfe)) continue;
      if (id === 'pe') { const p = u32(u, i + 60); if (p < 64 || p > 4096 || !is(u, i + p, 'PE\0\0')) continue; }
      if (id === 'gzip' && (u[i + 3] & 0xe0 || u[i + 8] > 4 || (u[i + 9] > 13 && u[i + 9] !== 255))) continue;
      if (id === 'riff') { const k = latin1(u, i + 8, 4); id = { WAVE: 'wav', WEBP: 'webp', 'AVI ': 'avi' }[k]; if (!id) continue; }
      if (id === 'mp4') { o = i - 4; if (o < 1 || u32(u, o, false) < 12 || u32(u, o, false) > 256 || !/^[\w ]{4}$/.test(latin1(u, i + 4, 4))) continue; id = ftyp(u.subarray(o, o + 256)); }
      if (id === 'ogg') { if (i < oggSkip) continue; oggSkip = u.length; }
      out.push({ id, offset: o }); break;
    }
  }
  // the entries of an attached ZIP are one archive, not many files
  const res = []; let zipEnd = 0;
  for (const c of out) { if (c.id === 'zip') { if (c.offset < zipEnd) continue; const e = indexOf(u, 'PK\x05\x06', c.offset); if (e > 0) { c.end = Math.min(u.length, e + 22 + u16(u, e + 20)); zipEnd = c.end; c.id = zipKind(u.subarray(c.offset, c.end)); } else zipEnd = u.length; } res.push(c); }
  return res;
}
export const looksRandom = (u) => u.length >= 64 && entropy(u) > randomEntropy(u.length) - (u.length < 1024 ? .35 : .06);
