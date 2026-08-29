# TickerLine

Een zelfstandige **desktop-tickerbalk voor Windows 11**: een horizontaal scrollende
nieuwsregel onderaan het scherm, los van welke browser dan ook. De balk past zich aan
schermbreedte, resolutie en DPI aan en kan met één handeling aan/uit.

> **Nieuwe gebruiker?** Zie [`docs/HANDLEIDING.md`](docs/HANDLEIDING.md) voor
> installeren, bronnen instellen, weergave en probleemoplossing (met schema's).

## Functies

- **Onderaan-het-scherm balk** met echte Windows *AppBar*-registratie: het bureaublad-
  werkgebied wordt verkleind, dus gemaximaliseerde vensters overlappen de balk niet.
  (Uitschakelbaar → dan gewone altijd-bovenop overlay.)
- **Instellingen → Weergave**: snelheid (px/s), balkhoogte, lettertype, tekstgrootte,
  gewicht, tekstkleur, achtergrondkleur + dekking, tussenruimte, scheidingsteken,
  **1/2/3 fragmenten** (de balk in stukken; een fragment zonder bron blijft
  leeg) met instelbare **ruimte ertussen** die alleen de achtergrond toont.
  De weergave-instellingen (snelheid, richting, lettertype/grootte/gewicht,
  tekst-/achtergrondkleur, dekking, tussenruimte, scheidingsteken, pauze-bij-hover,
  tag tonen) zijn **per fragment** in te stellen: 1 fragment = 1 set, 3 fragmenten
  = 3 losse sets, elk apart opgeslagen (herstart-bestendig). Alles live.
- **Nieuwe items vallen op**: de tag van berichten die ná de vorige verversing
  binnenkwamen knippert kort van licht naar donker, tot de eerstvolgende verversing
  (uit te zetten via Weergave → "Nieuwe items: tag laten knipperen").
- **Scherm-keuze overleeft slaapstand**: het gekozen scherm wordt onthouden aan
  resolutie + positie. Komt de monitor na een slaapstand of reboot met een ander
  intern nummer terug, dan zoekt de balk hem daar weer op; is hij er even niet,
  dan wacht de balk zichtbaar op het primaire scherm en springt terug zodra het kan.
- **Per bron (tag)**: eigen kleur, lettertype en grootte voor het label, een
  optioneel **logo** (wordt bij het kiezen genormaliseerd naar 64 px hoog; geen
  logo → niets getoond), en in welk fragment de bron loopt.
- **Instellingen → Bronnen**: meerdere bronnen combineren, elk met eigen kleur/label,
  interval en max. aantal items. Mengmodus: om beurten / nieuwste eerst / bronvolgorde.
- **Bronnen**:
  - **RSS / Atom** — titel (of titel + samenvatting).
  - **Home Assistant** — `persistent_notification`-meldingen (near-realtime via websocket),
    **companion-app-/push-meldingen** via een eigen HA-event `tickerline_notify`
    (modus *push*, zie [`docs/homeassistant/`](docs/homeassistant/README.md)), of gekozen
    entiteiten. Long-lived access token.
  - **E-mail** — IMAP naar `mail.pa3dso.nl`, **alleen het onderwerp** van berichten
    (ongelezen, of sinds N uur). De body wordt nooit opgehaald.
  - **Tekstbestand** — een `.txt` (per regel of als geheel), volgt wijzigingen.
  - **Web-element (F12-picker)** — open een pagina, klik de elementen aan die je wilt
    tonen; er wordt een uniek CSS-selectorpad opgeslagen, de tekst wordt geschoond en
    als tickerregel getoond. Werkt ook op JavaScript-/SPA-pagina's (optie "JavaScript
    uitvoeren").
- **Aan/uit** met één handeling: klik op het tray-icoon, of de sneltoets (standaard
  `Ctrl+Alt+T`), of de schakelaar bovenin de instellingen. Uit = balk weg én
  schermruimte terug.
- **Met Windows starten** (autostart) in- of uitschakelbaar.
- Config als JSON in de userData-map (`%APPDATA%\ticker-line\config.json`), **atomisch
  opgeslagen** met een `.bak`; elke wijziging in de instellingen wordt automatisch
  bewaard, dus na een herstart komt de app met exact de laatste instellingen op.
  Secrets (token/wachtwoord) versleuteld met Windows DPAPI (`safeStorage`) in `secrets.enc`.
- **Logboek**: aan/uit via tray ("Logboek schrijven") of Instellingen → Algemeen, of
  forceer met de vlag `--log`. Schrijft alles ("onder de motorkap") naar
  `%APPDATA%\ticker-line\tickerline.log` (roteert bij 2 MB). "Open logbestand" opent het.

  ```powershell
  node_modules\.bin\electron.cmd . --log
  ```

## Ontwikkelen

```bash
npm install
node scripts/gen-icons.js   # eenmalig, genereert de tray/app-iconen
npm start
```

Ontwikkelen kan op Linux/macOS; de AppBar-integratie, autostart en secret-encryptie
zijn alleen op Windows 11 volledig te testen. Buiten Windows gedraagt de balk zich als
een gewone onderaan-overlay.

Deze tool woont als submap `ticker-line/` in de verzamelrepo `pa3dso/ron`. Voor de
git-/GitHub-workflow (wijzigingen doorvoeren, releases, tests in CI, historie volgen),
zie [`docs/BIJWERKEN.md`](docs/BIJWERKEN.md).

Waarom deze app op Electron draait (en wanneer je dat zou herzien): zie
[`docs/ARCHITECTUURKEUZE.md`](docs/ARCHITECTUURKEUZE.md).

## Licentie & hergebruik

MIT — zie [`LICENSE`](LICENSE). Wat je meelevert bij distributie (o.a. de verplichte
`LICENSES.chromium.html` uit de Electron-build), de licenties van alle componenten, de
privacy-/gegevensverklaring en een checklist voor een fork staan in
[`docs/HERGEBRUIK-EN-LICENTIES.md`](docs/HERGEBRUIK-EN-LICENTIES.md).

## Bouwen (Windows-installer)

```bash
npm run dist
```

Levert in `dist/` een NSIS-installer (`TickerLine Setup <versie>.exe`) én een
portable `.exe` (x64). De build is **niet ondertekend**; bij uitrollen geeft
Windows SmartScreen "onbekende uitgever" (Meer informatie → Toch uitvoeren).

### Bekende bouwfout: `winCodeSign … Cannot create symbolic link`

`electron-builder` haalt het pakket `winCodeSign` op; dat archief bevat
macOS-symlinks en 7-Zip mag die op Windows niet aanmaken zonder de bevoegdheid
*"symbolische koppelingen maken"* → de build stopt met `exit status 2`
("Een van de vereiste bevoegdheden is niet aan de client toegekend").

Oplossing — draai de build vanuit een **PowerShell als administrator**:

```powershell
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\electron-builder\Cache\winCodeSign" -ErrorAction SilentlyContinue
cd $HOME\ticker-line-new
npm.cmd run dist
```

Alternatief zonder admin: Windows-**Ontwikkelaarsmodus** aanzetten
(Instellingen → Privacy en beveiliging → Voor ontwikkelaars), daarna dezelfde
`Remove-Item` + `npm.cmd run dist`. `winCodeSign` wordt alleen voor het
(overgeslagen) ondertekenen gebruikt; de installer zelf heeft het niet nodig.

## Architectuur

```
src/main/        Electron main-proces
  main.js        vensters, tray, sneltoets, IPC, layout
  appbar.js      SHAppBarMessage via koffi (no-op buiten Windows)
  config.js      JSON-config + defaults
  secrets.js     safeStorage-encryptie
  aggregator.js  per bron pollen/subscriben, ontdubbelen, mengen
  sources/       rss · homeassistant · email · textfile · webscrape · clean
src/preload/     contextBridge-API's (ticker / settings / picker)
src/renderer/
  ticker/        de scrollende balk (rAF-marquee, px/seconde)
  settings/      instellingen-UI (Weergave / Bronnen / Algemeen)
vendor/finder.js unieke-CSS-selector generator voor de picker
```

## Testen (kort)

1. `npm start` op Windows 11 → balk onderaan; maximaliseer een venster → dekt de balk
   niet af. Wissel resolutie → balk herpositioneert.
2. Voeg een RSS-bron toe → koppen scrollen.
3. Sleep de sliders / kies lettertype en kleur → balk verandert direct.
4. Tray-klik of `Ctrl+Alt+T` → balk uit + werkgebied terug; nogmaals → terug.
5. Web-element: open de picker op een site, klik een kop → "Klaar" → verschijnt in de balk.
6. E-mail: gebruiker + wachtwoord voor `mail.pa3dso.nl` → onderwerpen verschijnen.
7. Home Assistant: basis-URL + token → maak een `persistent_notification` → verschijnt.
