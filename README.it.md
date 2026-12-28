# Vault Repair Lab

[English](README.md) · [Italiano](README.it.md)

Ripara video, foto, documenti e archivi rovinati nel browser. È gratuito, non serve un account e i file non vengono
caricati: si leggono, si riparano e si salvano sul tuo dispositivo.

**App:** https://repair-lab.vaultsemplice.com/

![Vault Repair Lab](public/img/app-it.webp)

## Scaricare

- [Ultima versione](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-repair-lab/releases/latest): uno zip del sito pronto da servire, con il suo SHA-256
- [ZIP del codice sorgente](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-repair-lab/archive/refs/heads/main.zip)

## Cosa ripara

| File | Cosa fa |
|---|---|
| **Video**: MP4, MOV, M4V, 3GP, MKV, WebM, AVI, TS, MPEG, FLV, WMV | Ricostruisce l'indice mancante delle registrazioni interrotte (H.264, H.265, ProRes), salta i tratti rovinati, prende le impostazioni mancanti da un video sano dello stesso apparecchio |
| **Audio**: MP3, AAC, M4A, WAV, FLAC, OGG, WMA | Ritrova i pezzi, ricostruisce l'intestazione, toglie i dati estranei |
| **Foto**: JPEG, PNG, GIF, BMP, WebP, HEIC, SVG | JPEG, anche progressive: trova dove comincia e dove finisce il danno, rimette al suo posto il resto e ne riporta i colori a quelli giusti. La parte sana non viene compressa una seconda volta |
| **RAW e Photoshop** | Salva l'anteprima interna, spesso a piena risoluzione |
| **Documenti**: PDF, DOCX, XLSX, PPTX, OpenDocument, EPUB, DOC, XLS, RTF, JSON, XML, HTML, CSV, testo | Ricostruisce indice e pagine, ricuce le parti rovinate, riscrive quelle mancanti |
| **Archivi**: ZIP, RAR, 7z, TAR, GZIP, XZ, BZIP2 | Trova i file anche senza indice, li controlla uno per uno e corregge un singolo bit o byte sbagliato quando il checksum lo dimostra |

Ogni file riparato viene riesaminato, e la pagina elenca che cosa era rovinato, che cosa è stato fatto e che cosa è perso.

## Privacy

- **Lavoro locale**: niente viene caricato, e il sito vieta alle proprie pagine di contattare altri siti
- **Dati personali**: trova email, telefoni, IBAN, carte, codici fiscali, indirizzi, luoghi e campi nascosti
- **Copia anonima**: li sostituisce o li copre, poi riesamina la copia
- **Anteprima isolata**: i documenti si vedono in un riquadro chiuso, senza script, collegamenti o rete
- **Antivirus**: oltre 3 milioni di firme [ClamAV](https://www.clamav.net/) e 4.000 regole YARA, nel browser
- **Crittografia**: salva il risultato come file `.vault` di [Vault Semplice](https://vaultsemplice.com)
- **Modalità offline**: conserva una copia del programma e funziona senza connessione
- **Rapporti**: PDF o JSON, anche senza nomi, hash, date esatte e dati personali

## Limiti

- I dati che non esistono più non si possono inventare. Una stima è sempre segnalata come tale
- Per un video interrotto di solito serve un video sano fatto con lo stesso apparecchio e le stesse impostazioni
- L'audio non compresso e i WMV non hanno un controllo interno: un danno nel mezzo può non essere notato
- Le foto HEIC e AVIF interrotte presto possono andare perse, tranne l'anteprima
- Dei file DOC e XLS il testo o le celle passano in un documento nuovo
- I nomi di persona non vengono riconosciuti: vanno scritti. Il testo dentro immagini e scansioni non viene letto
- I file con password si riparano solo se la conosci, e solo per gli archivi
- Non recupera file cancellati da un disco o da una scheda di memoria
- Provato in Chrome su computer. Non ancora su un telefono vero, né in Firefox e Safari

## Usarlo in locale

Il sito è statico: non c'è niente da compilare. Serve Node.js 20 o successivo.

```bash
npm run check   # tutti i file caricati dalle pagine esistono, nessun dato privato nel sito
npm test        # riparazione di foto, video, documenti e archivi, dati personali, rapporti
npm run dev     # anteprima locale con wrangler (scaricato da npx)
```

Va bene anche un server statico qualsiasi, per esempio `python -m http.server --directory public`.

La struttura delle cartelle e l'elenco delle librerie sono nel [README inglese](README.md#structure). Le firme
dell'antivirus mantengono le loro licenze, elencate in [LICENSES.txt](public/av/LICENSES.txt).

## Documenti

- [Changelog](CHANGELOG.md)
- [Come contribuire](CONTRIBUTING.md)
- [Sicurezza](SECURITY.md)
- [Licenza](LICENSE), [permessi aggiuntivi](PERMISSIONS.md), [licenza commerciale](COMMERCIAL.md)

## Licenza

Copyright 2026 Diego Lacarbonara. Il codice è pubblico ma non è open source: è distribuito con la [licenza PolyForm Noncommercial 1.0.0](LICENSE), come Vault Semplice, con [permessi aggiuntivi](PERMISSIONS.md). Il sito repair-lab.vaultsemplice.com è gratuito per tutti, anche per lavoro, e i file sono tuoi. Chiunque può leggere e provare il codice. Per metterlo in un prodotto o servizio che produce guadagno serve una [licenza commerciale](COMMERCIAL.md). Inviando un contributo accetti che Diego Lacarbonara lo distribuisca con la licenza di questo repository e con licenze commerciali.

Fa parte dei progetti di [Vault Semplice](https://vaultsemplice.com/progetti).
