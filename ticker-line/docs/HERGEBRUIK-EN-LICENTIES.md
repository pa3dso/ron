# Hergebruik &amp; licenties

Deze pagina beschrijft wat je meelevert als je TickerLine distribueert of hergebruikt,
welke licenties gelden, en hoe de app met gegevens omgaat. Bedoeld voor gebruikers én
voor een juridische toets bij hergebruik.

## Licentie van dit project

TickerLine staat onder de **MIT-licentie** (zie [`../LICENSE`](../LICENSE)).
`package.json` → `"license": "MIT"`, `"author": "ron"`.

> Bij een fork of doorlevering: vervang de copyrighthouder in `LICENSE` en `package.json`
> door je eigen naam/organisatie.

## Meegeleverde componenten

### Runtime-afhankelijkheden (npm) — allemaal MIT

| Pakket | Rol |
| --- | --- |
| `cheerio` | HTML parsen bij web-scrape |
| `rss-parser` | RSS/Atom lezen |
| `imapflow` | IMAP — **alleen de onderwerpregel** ophalen |
| `libmime`, `iconv-lite` | MIME-woorden / tekstcodering decoderen |
| `ws` | Home Assistant websocket |
| `font-list` | systeemlettertypen opsommen |
| `koffi` | FFI naar `shell32.dll` voor de Windows AppBar |

### Electron (MIT) — bundelt zelf meer

De verpakte app bevat via Electron ook **Chromium** (BSD-3-Clause + tientallen
sublicenties), **Node.js** (MIT + o.a. OpenSSL) en **FFmpeg** (LGPL-2.1+ in de
standaard Electron-build). `electron-builder` plaatst automatisch een
**`LICENSES.chromium.html`** bij de geïnstalleerde app (naast/onder `resources/`).

> **Deze `LICENSES.chromium.html` moet je meeleveren bij distributie — niet verwijderen.**
> Dat dekt de attributieplicht voor Chromium en zijn sublicenties.

### Code in de repo

- `src/**`, `test/**`, `scripts/**` — eigen code, MIT.
- `vendor/finder.js` — eigen, zelfstandige implementatie van een "uniek CSS-pad"-generator
  (vergelijkbaar met DevTools *Copy selector*). Levert geen aparte licentietekst mee.
  *Als je deze uit [`@medv/finder`](https://github.com/antonmedv/finder) (MIT) hebt
  afgeleid: neem die copyright-/licentieregel bovenaan het bestand over.*
- `assets/*.png` — eigen, met `scripts/gen-icons.js` gegenereerd.

## Verplichtingen bij hergebruik / doorverkoop

- **MIT** (dit project en alle npm-deps): lever de licentietekst + copyrightvermelding
  mee. Voor Chromium/Node/FFmpeg is dat `LICENSES.chromium.html` uit de Electron-build.
- **Geen copyleft die je eigen broncode raakt.** Er zit geen GPL in de app-code. FFmpeg
  is LGPL en wordt als losse bibliotheek meegeleverd (geen statische link in je code) —
  let hierop pas op als je zelf media-/codec-functionaliteit toevoegt.
- **Naam/branding** — "TickerLine" is geen geregistreerd merk; bij een fork mag je
  hernoemen. Pas dan ook `appId` in `electron-builder.yml` (`nl.pa3dso.tickerline`) aan.
- **Code-signing** — de meegeleverde build is *niet* ondertekend; distribueer bij
  voorkeur met een eigen certificaat om SmartScreen-waarschuwingen te voorkomen.

## Gegevens &amp; privacy

- **Geen telemetrie, geen "phone home".** De app stuurt niets naar de maker of naar
  derden. Al het netwerkverkeer gaat naar de bronnen die de gebruiker zelf instelt:
  RSS-feeds, de opgegeven IMAP-server, Home Assistant, en URL's voor de web-scrape/picker.
- **E-mail: uitsluitend de onderwerpregel** wordt via IMAP opgehaald (envelope only).
  De berichtinhoud wordt nooit opgehaald, opgeslagen of getoond.
- **Wachtwoorden en tokens** worden versleuteld met Windows DPAPI (`safeStorage`) in
  `%APPDATA%\ticker-line\secrets.enc` — lokaal, gebonden aan gebruiker + machine. Ze
  staan nooit in `config.json` en worden alleen naar de betreffende server gestuurd.
- **Config en logboek** staan lokaal in `%APPDATA%\ticker-line\`
  (`config.json` + `.bak`, `tickerline.log`). Het logboek staat standaard uit.
- **Element-picker** laadt de door de gebruiker opgegeven URL in een Chromium-venster;
  behandel dat als een gewone browser-navigatie (cookies, scripts van die site draaien).

## Checklist voor een fork / doorlevering

- [ ] `LICENSE`: copyrighthouder en jaartal aanpassen
- [ ] `package.json`: `author`, `name`, `version`
- [ ] `electron-builder.yml`: `appId`, `productName`
- [ ] branding in `README.md`, tray-tooltip, venstertitels, `assets/`
- [ ] `vendor/finder.js`: attributie toevoegen als je 'm hebt afgeleid van `@medv/finder`
- [ ] bij distributie: controleer dat `LICENSES.chromium.html` in de build zit
- [ ] eigen code-signing certificaat regelen
- [ ] deze privacy-alinea aanpassen aan jouw bronnen en gebruik
