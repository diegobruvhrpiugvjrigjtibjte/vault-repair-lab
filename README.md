# Vault Repair Lab

[English](README.md) · [Italiano](README.it.md)

Repairs damaged videos, photos, documents and archives in the browser. It is free, needs no account, and your files are
not uploaded: they are read, repaired and saved on your device.

**App:** https://repair-lab.vaultsemplice.com/

![Vault Repair Lab](public/img/app-en.webp)

## Download

- [Latest release](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-repair-lab/releases/latest): a zip of the ready-to-serve site, with its SHA-256
- [Source code ZIP](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-repair-lab/archive/refs/heads/main.zip)

## What it repairs

| Files | What it does |
|---|---|
| **Video**: MP4, MOV, M4V, 3GP, MKV, WebM, AVI, TS, MPEG, FLV, WMV | Rebuilds the missing index of interrupted recordings (H.264, H.265, ProRes), skips damaged stretches, takes the missing settings from a healthy video of the same device |
| **Audio**: MP3, AAC, M4A, WAV, FLAC, OGG, WMA | Finds the frames again, rebuilds the header, removes foreign data |
| **Photos**: JPEG, PNG, GIF, BMP, WebP, HEIC, SVG | JPEG, also progressive: finds where the damage starts and ends, puts the rest back in place and restores its colours. The healthy part is not compressed a second time |
| **RAW and Photoshop** | Saves the preview inside the file, often at full size |
| **Documents**: PDF, DOCX, XLSX, PPTX, OpenDocument, EPUB, DOC, XLS, RTF, JSON, XML, HTML, CSV, text | Rebuilds index and pages, mends the damaged parts, writes the missing ones again |
| **Archives**: ZIP, RAR, 7z, TAR, GZIP, XZ, BZIP2 | Finds the files without the index, checks each one, and corrects a single wrong bit or byte when the checksum proves it |

Every repaired file is examined again, and the page lists what was wrong, what was done and what is lost.

## Privacy

- **Local work**: nothing is uploaded, and the site forbids its own pages from contacting other sites
- **Personal data**: finds emails, phone numbers, IBANs, cards, tax codes, addresses, places and hidden fields
- **Anonymous copy**: replaces or covers them, then examines the copy again
- **Isolated preview**: documents are shown in a closed frame, without scripts, links or network
- **Antivirus**: over 3 million [ClamAV](https://www.clamav.net/) signatures and 4,000 YARA rules, in the browser
- **Encryption**: saves the result as a `.vault` file of [Vault Semplice](https://vaultsemplice.com)
- **Offline mode**: keeps a copy of the program and works without a connection
- **Reports**: PDF or JSON, also without names, hashes, exact dates and personal data

## Limits

- Data that no longer exist cannot be invented. An estimate is always marked as such
- An interrupted video usually needs a healthy video made with the same device and the same settings
- Uncompressed audio and WMV have no internal check: damage in the middle may go unnoticed
- HEIC and AVIF photos cut short early may be lost, except for the preview
- For DOC and XLS files the text or the cells move to a new document
- Names of people are not recognised: they must be typed. Text inside pictures and scans is not read
- Files with a password are repaired only if you know it, and only for archives
- It does not recover deleted files from a disk or a memory card
- Tested in Chrome on a computer. Not yet tested on a real phone, nor in Firefox and Safari

## Run it locally

The site is static: no build step. Requirements: Node.js 20 or later.

```bash
npm run check   # every file the pages load exists, no private data in the site
npm test        # repair of photos, video, documents and archives, personal data, reports
npm run dev     # local preview with wrangler (downloaded by npx)
```

Any static server works too, for example `python -m http.server --directory public`.

## Structure

```text
public/
  index.html             Introduction
  app/                   The laboratory: list, result, personal data, antivirus, report
  guide/, privacy/       Guide and privacy page
  fix/                   Repair engine
    index.js             Recognises the file and chooses the repair
    jpeg.js, prog.js     Photos, normal and progressive
    png.js, heif.js      Other pictures
    mp4.js, h26x.js      Index of the videos, frames of H.264 and H.265
    media.js, aac.js     Other videos and audio
    pdf.js, office.js    Documents
    zip.js, archive.js   Archives
    inflate.js           Damaged compressed data
  lib/pii.js             Personal data and anonymous copies
  av/                    Antivirus: engine, signatures, sources and licences
  worker.js              Runs each repair in a separate process
  sw.js                  Offline mode
  vendor/                Libraries, with their licences
tests/                   Node tests, with generated samples
scripts/check.mjs        Static checks
tools/lab-av.py          Builds the signature files in public/av
```

Other people's work, all served from this site: [7-Zip](https://www.7-zip.org/) (LGPL 2.1 with the unRAR restriction), code tables from
[aac.js](https://github.com/audiocogs/aac.js) (LGPL 3.0), [pdf-lib](https://github.com/cantoo-scribe/pdf-lib) in the Cantoo version (MIT),
[PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0), the engine of [Vault Semplice](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice),
[YARA-X](https://github.com/VirusTotal/yara-x) (BSD 3-Clause), and icons from Font Awesome Free (CC BY 4.0).
The antivirus signatures keep their own licences, listed in [LICENSES.txt](public/av/LICENSES.txt).

## Documents

- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [License](LICENSE), [additional permissions](PERMISSIONS.md), [commercial license](COMMERCIAL.md)

## License

Copyright 2026 Diego Lacarbonara. The code is public but it is not open source: it is released under the [PolyForm Noncommercial License 1.0.0](LICENSE), like Vault Semplice, with [additional permissions](PERMISSIONS.md). The site repair-lab.vaultsemplice.com is free for everyone, also for work, and your files are yours. Anyone may read and test the code. Putting the code in a product or service that makes money needs a [commercial license](COMMERCIAL.md). By sending a contribution you agree that Diego Lacarbonara may distribute it under the license of this repository and under commercial licenses.

Part of the [Vault Semplice](https://vaultsemplice.com/progetti) projects.
