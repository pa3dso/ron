# Architectuurkeuze — waarom Electron

**Status:** aanvaard · 2026-08-29 · geldt voor v0.1.x

## Context

TickerLine moet op Windows 11:

1. een willekeurige URL openen (ook JavaScript-/SPA-pagina's) en de gebruiker
   **echte gerenderde pagina-elementen laten aanwijzen** ("F12-picker"), er een uniek
   CSS-pad van maken en periodiek de schoongemaakte tekst schrapen;
2. een vloeiende, resolutie-onafhankelijke **scrollende balk** tonen met live
   instelbare stijl (kleur, lettertype, snelheid), 1–3 fragmenten, per-bron tags/logo;
3. tekst combineren uit **RSS, IMAP (alleen onderwerp), Home Assistant, tekstbestand
   en web-scrape**;
4. zich als **echte Windows AppBar** registreren (schermruimte reserveren), autostarten,
   secrets versleutelen (DPAPI) en atomair configureren.

Eis 1 is doorslaggevend: die vraagt om een **volwaardige browser-engine ín de app**.

## Overwogen opties

| Optie | Beoordeling |
| --- | --- |
| **Electron** (Chromium + Node) | Picker, renderer en alle bron-integraties (npm) in één runtime. AppBar via een kleine `koffi`-FFI. Nadeel: ~150 MB op schijf, ~80–120 MB RAM. |
| **Tauri** (Rust + systeem-WebView2) | ~5–15 MB, minder RAM; WebView2 is Chromium-based dus picker + renderer blijven werken. Vergt een **volledige herschrijving van de "main"-kant in Rust** (config, secrets, IMAP/RSS/HA/scrape, AppBar-FFI). Sommige npm-libs (imapflow) hebben geen gelijkwaardige Rust-crate. |
| **C# / .NET + WebView2** (WPF/WinUI) | Meest "Windows-native", vergelijkbare omvang rewrite als Tauri. Sterke DPAPI/AppBar/MSIX-ondersteuning. |
| **Puur native (Win32/WPF, geen web-engine)** | Renderer haalbaar, maar de **F12-picker vervalt** of je bolt er alsnog WebView2 op. Daarmee vervalt de winst. |

## Besluit

**Electron blijven gebruiken.** Zodra je Chromium moet embedden voor de picker, is de
meerprijs van Electron t.o.v. Tauri feitelijk "de Node-runtime + gebundelde i.p.v.
systeem-webview". Daar staat tegenover: geen tweede taal, één set libs, snelle iteratie,
en ~100 automatische tests die nu al groen staan. Geen enkele functionele eis wordt door
Electron gemist.

## Gevolgen

- **+** Picker, renderer en bronnen in één codebase; volwassen npm-ecosysteem.
- **+** AppBar/autostart/DPAPI met minimale native lijm (`src/main/appbar.js`).
- **−** Footprint: ~150 MB installatie, ~80–120 MB RAM voor een balk. Op een moderne
  desktop onopvallend, maar het is de enige echte kostenpost.
- **−** `winCodeSign`-frictie bij `npm run dist` (zie `README.md` → *Bekende bouwfout*).

## Wanneer herzien

Alleen als **footprint of RAM een concrete klacht** wordt (bijv. gebruik op zeer lichte
machines). Migratiedoel is dan **Tauri**: de HTML/CSS/JS van balk en instellingen
(`src/renderer/**`) is ~90 % herbruikbaar; de herschrijving zit in `src/main/**` (Rust).
Reken op weken werk, niet op een refactor.

## Voor gebruikers

TickerLine is een gewone desktop-app: je installeert 'm, hij draait in de systray en
heeft **geen browser nodig**. Onder de motorkap gebruikt hij dezelfde engine als Chrome
om de balk te tekenen en de "aanwijs"-functie te laten werken. Reken op circa 150 MB
schijfruimte en ~100 MB geheugen terwijl hij draait.
