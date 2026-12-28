# Security

([Italiano](#italiano))

## How the project works

Vault Repair Lab is a static site. Files are read, repaired and saved inside the browser: there is no server code and no
upload. The Content Security Policy only lets the pages contact the site itself. Files and passwords stay in the memory
of the tab; the browser stores the theme, the language and, if you ask for them, a copy of the program and the antivirus
signatures.

- Files are never run. Each repair works in its own separate process (a Web Worker).
- Documents and web pages are shown in a closed frame, where scripts, links and the network do not work.
- `.vault` files use the engine of Vault Semplice: Argon2id and AES-256-GCM.
- The antivirus is a second opinion: "No match found" does not mean that a file is safe.

A file that makes its content run as code in the page, data that leave the browser, or personal data that stay in a copy
although the page says they were removed are all security bugs.

## Reporting a vulnerability

Do not publish details or real files in an issue. Use **Security → Report a vulnerability** in this GitHub repository, or
write to info@vaultsemplice.com with the version, the browser, the steps to reproduce and the expected impact, using a
sample file without personal data.

## Italiano

Vault Repair Lab è un sito statico: i file vengono letti, riparati e salvati nel browser, senza caricamenti. File e
password restano nella memoria della scheda. I file non vengono mai eseguiti, ogni riparazione lavora in un processo
separato e i documenti si vedono in un riquadro chiuso. L'antivirus è un secondo parere.

Per una vulnerabilità non pubblicare dettagli né file veri in una issue: usa **Security → Report a vulnerability** del
repository oppure scrivi a info@vaultsemplice.com, indicando versione, browser, passaggi per riprodurre e impatto, con un
file di prova senza dati personali.
