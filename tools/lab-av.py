"""Prepares the signatures of the antivirus of Vault File Lab.

    pip install cvdupdate
    python lab-av.py [work folder]

Downloads the official ClamAV database (GPL v2) and the latest YARA Forge package, and writes in file-lab/av:
  files.bin     fingerprints of known malicious files (ClamAV .hdb and .hsb)
  sections.bin  fingerprints of sections of malicious programs (ClamAV .mdb)
  rules.bin     YARA rules, only from the collections whose licence allows redistribution
  info.json     dates, counts, checksums, known false positives, licences
The three .bin files are gzip data with every byte XORed with 0xA5: otherwise the antivirus of a visitor could
mistake the signatures for the malware they describe. It is not meant to hide anything.
"""
import collections, datetime, gzip, hashlib, io, json, os, re, subprocess, sys, tarfile, urllib.request, zipfile

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = next(p for p in (os.path.join(HERE, '../../file-lab/av'), os.path.join(HERE, '../public/av')) if os.path.isdir(p))
WORK = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '../.av')); os.makedirs(WORK, exist_ok=True)
CORE = {'ESET', 'FireEye-RT', 'GCTI', 'Trellix ARC', 'Telekom Security', 'Volexity', 'Dr4k0nia', 'Elceef', 'Cod3nym', 'DitekSHen', 'WithSecureLabs', 'SEKOIA', 'Synacktiv', 'Signature Base'}
MORE = {'ReversingLabs', 'JPCERTCC', 'BinaryAlert'}
# Rules that matched ordinary programs in our own tests.
DROP = set(open(os.path.join(HERE, 'lab-av-drop.txt'), encoding='utf-8').read().split()) if os.path.exists(os.path.join(HERE, 'lab-av-drop.txt')) else set()

def pack(name, raw):
    b = bytes(gzip.compress(raw, 9, mtime=0)).translate(bytes(i ^ 0xA5 for i in range(256)))
    with open(os.path.join(OUT, name), 'wb') as f: f.write(b)
    print(name, len(raw) // 1024, 'KB ->', len(b) // 1024, 'KB'); return {'size': len(b), 'sha256': hashlib.sha256(b).hexdigest()}

def varint(out, n):
    while n > 127: out.append(n & 127 | 128); n >>= 7
    out.append(n)

def table(rows):
    """rows: {48 bit prefix: family}. Families by frequency, then differences between sorted prefixes, then families."""
    fam = [k for k, _ in collections.Counter(rows.values()).most_common()]; idx = {k: i for i, k in enumerate(fam)}
    names = json.dumps(fam, separators=(',', ':')).encode(); a = bytearray(); b = bytearray(); last = 0
    for k in sorted(rows): varint(a, k - last); last = k; varint(b, idx[rows[k]])
    return len(names).to_bytes(4, 'little') + len(rows).to_bytes(4, 'little') + len(a).to_bytes(4, 'little') + names + bytes(a) + bytes(b)

def clam():
    db = os.path.join(WORK, 'cvd'); cvd = os.path.join(os.path.dirname(sys.executable), 'cvd')
    if '--offline' not in sys.argv:
        subprocess.run([cvd, 'config', 'set', '--dbdir', db, '--logdir', os.path.join(WORK, 'log')], check=True, capture_output=True); subprocess.run([cvd, 'update'], check=True, capture_output=True)
    files, secs, fp, ign, ver = {}, {}, set(), set(), {}; ent = {}
    for part in ('main', 'daily'):
        d = open(os.path.join(db, part + '.cvd'), 'rb').read(); h = d[:512].decode('latin1').split(':'); ver[part] = {'version': int(h[2]), 'head': d[:60].decode('latin1')}
        for m in (t := tarfile.open(fileobj=io.BytesIO(d[512:]), mode='r:gz')): ent[m.name] = t.extractfile(m).read().decode('latin1').splitlines()
    for n in ('daily.ign2', 'daily.ign'): ign |= {l.split(':')[-1] for l in ent.get(n, [])}
    fam = lambda s: re.sub(r'(-\d+)+$', '', re.sub(r'\.UNOFFICIAL$', '', s)) or s
    for n, lines in ent.items():
        x = n.split('.')[-1]
        for l in lines:
            if not l or l[0] == '#': continue
            p = l.split(':')
            if x in ('hdb', 'hsb') and len(p) > 2 and p[2] not in ign: files[int(p[0][:12], 16)] = fam(p[2])
            elif x == 'mdb' and len(p) > 2 and p[2] not in ign: secs[int(p[1][:12], 16)] = fam(p[2])
            elif x in ('fp', 'sfp') and len(p) > 2: fp.add(p[0][:12].lower())
    return files, secs, sorted(fp), ver

def yara():
    z = os.path.join(WORK, 'forge')
    if '--offline' not in sys.argv:
        os.makedirs(z, exist_ok=True); r = json.load(urllib.request.urlopen('https://api.github.com/repos/YARAHQ/yara-forge/releases/latest'))
        for a in r['assets']:
            if a['name'] in ('yara-forge-rules-core.zip', 'yara-forge-rules-extended.zip'): urllib.request.urlretrieve(a['browser_download_url'], os.path.join(z, a['name']))
    out, lic, n, date, seen = [], [], 0, '', set()
    for pkg, want in (('core', CORE), ('extended', MORE)):
        s = zipfile.ZipFile(os.path.join(z, f'yara-forge-rules-{pkg}.zip')).read(f'packages/{pkg}/yara-rules-{pkg}.yar').decode(); date = re.search(r'Creation Date: (\S+)', s)[1]
        for p in re.split(r'\n/\*\n \* YARA Rule Set\n', s)[1:]:
            name = re.search(r'Repository Name: (.*)', p)[1].strip()
            if name not in want: continue
            e = p.index('\n */\n'); text = re.sub(r'(?m)^ \* ?', '', p[p.index('* LICENSE') + 9:e]).strip(); k = 0
            if 'NO LICENSE' in text[:40]: raise SystemExit(name + ': the licence has disappeared')
            for r in re.split(r'\n(?=(?:private |global )*rule \w)', p[e + 5:]):
                m = re.match(r'\s*(?:private |global )*rule (\w+)', r)
                if not m or m[1] in DROP or m[1] in seen: continue
                seen.add(m[1]); r = re.sub(r'(?m)^\t\t(?:id|modified|hash|logic_hash|quality|tags|old_rule_name|hash\d+) = .*\n', '', r); out.append(r.strip()); k += 1
            n += k; lic.append({'name': name, 'url': re.search(r'Repository: (.*)', p)[1].strip(), 'rules': k, 'text': text})
    return 'import "dotnet"\nimport "hash"\nimport "math"\nimport "pe"\nimport "string"\n\n' + '\n\n'.join(out) + '\n', n, lic, date

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); files, secs, fp, ver = clam(); src, n, lic, date = yara(); print(len(files), len(secs), n, ver)
    info = {'made': datetime.date.today().isoformat(), 'clamav': {'main': ver['main'], 'daily': ver['daily']}, 'yara': date, 'files': {'n': len(files), **pack('files.bin', table(files))}, 'sections': {'n': len(secs), **pack('sections.bin', table(secs))}, 'rules': {'n': n, **pack('rules.bin', src.encode())}, 'fp': fp, 'sets': [{k: v for k, v in l.items() if k != 'text'} for l in lic]}
    with open(os.path.join(OUT, 'info.json'), 'w', encoding='utf-8', newline='\n') as f: json.dump(info, f, separators=(',', ':'))
    with open(os.path.join(OUT, 'LICENSES.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('files.bin and sections.bin are made from the ClamAV database, (c) Cisco Systems, GNU General Public License version 2.\nhttps://www.clamav.net  -  the text of the licence is in GPL-2.0.txt.\nThey are remade with _deploy/tools/lab-av.py (tools/lab-av.py in the public repository), which is their source.\n\nrules.bin holds YARA rules collected by YARA Forge (https://yarahq.github.io). Some descriptive fields were left out. Author and source of each rule are inside it and are shown with every match.\n')
        for l in lic: f.write(f"\n\n{'=' * 78}\n{l['name']}, {l['rules']} rules\n{l['url']}\n{'=' * 78}\n\n{l['text']}\n")
