# Contributing

Thank you for your interest in Vault Repair Lab. ([Italiano](#italiano))

## Local development

1. Install Node.js 20 or later.
2. Run `npm run check` for the static checks and `npm test` for the tests of the engine.
3. Start the preview with `npm run dev`, or serve `public/` with any static server.

There is no build step: edit the files in `public/` directly.

## Pull requests

- Keep all the work on files in the browser: no uploads, trackers, accounts or files loaded from other sites.
- A healthy file must be recognised as healthy and left alone.
- Never present a guess as if it were the original: what is estimated or missing must be listed in the result.
- A damaged or hostile file must give a partial result, never a crash or an endless loop: add a test when you add a format.
- Text that comes from a file is always shown as text, never as HTML.
- Never add real files to the tests: use generated samples.
- Describe the behaviour, the reason and the tests you ran.

For security bugs follow [SECURITY.md](SECURITY.md) and do not post details in a public issue.

## Italiano

1. Installa Node.js 20 o successivo.
2. `npm run check` per i controlli statici e `npm test` per le prove del motore.
3. `npm run dev` per l'anteprima, oppure servi `public/` con un server statico qualsiasi.

Non c'è niente da compilare: si modificano direttamente i file in `public/`. I file devono restare nel browser, un file
sano va lasciato com'è, una stima non va mai presentata come l'originale e un file ostile non deve mai bloccare la pagina.
Non usare file veri nelle prove.
