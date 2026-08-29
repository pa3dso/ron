# TickerLine — handleiding

Een zelfstandige, horizontaal scrollende **nieuwsbalk onderaan je Windows 11-scherm**,
los van welke browser dan ook. Deze handleiding brengt je van installeren naar een
werkende, ingerichte balk.

---

## 1. Wat is TickerLine

- Een smalle balk onderaan het scherm met scrollende tekst uit bronnen die jij kiest.
- Registreert zich als echte Windows *AppBar*: gemaximaliseerde vensters overlappen
  de balk niet (uit te zetten → dan een gewone altijd-bovenop-strook).
- Aan/uit met één handeling; past zich aan schermbreedte, resolutie en DPI aan.
- Alle instellingen staan in één venster en zijn **direct** zichtbaar in de balk.

## 2. Hoe het werkt

```mermaid
flowchart LR
  subgraph B["Bronnen (per stuk in te stellen)"]
    RSS["RSS / Atom"]
    HA["Home Assistant"]
    MAIL["E-mail — alleen onderwerp"]
    TXT["Tekstbestand"]
    WEB["Web-element (F12-picker)"]
  end
  B --> AGG["Aggregator<br/>ophalen · ontdubbelen · mengen"]
  AGG --> BAR["Tickerbalk<br/>1 – 3 fragmenten"]
  BAR --> SCR["Gekozen scherm<br/>onderaan, schermruimte gereserveerd"]
  TRAY["Tray-icoon · sneltoets · schakelaar"] -->|aan / uit| BAR
```

Elke bron wordt op zijn eigen interval opgehaald (of near-realtime, bij Home
Assistant). De aggregator ontdubbelt, mengt volgens de gekozen volgorde en stuurt de
lijst naar de balk. De balk schuift de tekst met een vaste snelheid in px/seconde,
dus onafhankelijk van de resolutie.

## 3. Installeren

### Installer (aanbevolen)

1. Kopieer **`TickerLine Setup 0.1.0.exe`** naar het systeem en dubbelklik.
2. Windows SmartScreen meldt "onbekende uitgever" (de build is niet ondertekend):
   **Meer informatie → Toch uitvoeren**.
3. Kies eventueel een andere map, klik **Installeren**. De balk start meteen na afloop.

Snelkoppelingen komen in het Startmenu en op het bureaublad.

### Portable (zonder installatie)

**`TickerLine 0.1.0.exe`** direct uitvoeren — geen installatie, geen snelkoppelingen.
Handig om even te proberen of op een systeem waar je niets wilt installeren.

## 4. Eerste start

```mermaid
flowchart TD
  A["Installer / portable uitvoeren"] --> B["Balk verschijnt onderaan het primaire scherm"]
  B --> C["Tray-icoon rechtsonder (blauw = aan, grijs = uit)"]
  C --> D["Rechtsklik → Instellingen…"]
  D --> E["Tab Bronnen → + Bron toevoegen → Testen → Opslaan"]
  E --> F["Tab Weergave → kleur, snelheid, fragmenten"]
  F --> G["Tab Algemeen → scherm kiezen + Met Windows starten"]
```

Standaard staat er één RSS-bron (NOS Nieuws Algemeen) klaar, zodat je meteen tekst
ziet scrollen. Zie je het tray-icoon niet? Klik op het pijltje **^** bij de klok en
sleep het icoon naar de zichtbare balk.

## 5. Aan- en uitzetten

Drie gelijkwaardige manieren:

| Manier | Actie |
| --- | --- |
| Tray-icoon | **Linksklik** = aan/uit wisselen |
| Sneltoets | **`Ctrl+Alt+T`** (herbindbaar in Instellingen → Algemeen) |
| Instellingen | De schakelaar rechtsboven in het instellingenvenster |

Uit = de balk verdwijnt **en** de gereserveerde schermruimte komt terug.
De toestand blijft bewaard na een herstart.

## 6. Het instellingenvenster

Rechtsklik op het tray-icoon → **Instellingen…**. Drie tabs: **Weergave**,
**Bronnen**, **Algemeen**.

> Wijzigingen zijn **direct** zichtbaar in de balk en worden **automatisch
> opgeslagen**. Alleen op een bronkaart staat nog een losse **Opslaan**-knop naast
> **Testen**; veldwijzigingen daar worden ook al vanzelf bewaard.

## 7. Bronnen toevoegen

Tab **Bronnen** → kies een type in de lijst → **+ Bron toevoegen**. De kaart
verschijnt; klap hem open met **Bewerken**.

Per bron stel je in: **naam / tag**, **tag-kleur**, **tag-lettertype** en
**-grootte**, een optioneel **tag-logo** (wordt genormaliseerd; geen logo → niets
getoond), in welk **fragment** de bron loopt, het **ververs-interval** en het
**max. aantal items**. **Testen** haalt live een paar items op; **Alles verversen**
(bovenaan, of tray → *Bronnen nu verversen*) ververt onmiddellijk.

| Type | Belangrijkste velden | Opmerking |
| --- | --- | --- |
| **RSS / Atom** | Feed-URL · Toon *titel* of *titel + samenvatting* | HTML wordt verwijderd |
| **Home Assistant** | Basis-URL (`https://ha:8123`) · Modus *notifications* / *push* / *entities* · Long-lived token | *notifications* = `persistent_notification` (sidebar); *push* = companion-app-/notify-meldingen via een eigen HA-event |
| **E-mail (alleen onderwerp)** | IMAP-server · poort (`993` = TLS, `143` = STARTTLS) · gebruiker · wachtwoord · *Welke berichten*: `recent` / `unseen` / `sinceHours` | **alleen de onderwerpregel** wordt opgehaald — nooit de berichttekst |
| **Tekstbestand** | Pad naar `.txt` · Splitsen *per regel* of *als geheel* | volgt wijzigingen aan het bestand automatisch |
| **Web-element (F12-picker)** | Pagina-URL · *JavaScript uitvoeren* · **Selecteer elementen** | je klikt op de pagina de stukjes tekst aan die je wilt tonen |

### Home Assistant: companion-app / push-meldingen

Meldingen die HA naar de **companion-app** (telefoon) pusht, gaan via een
serviceoproep `notify.mobile_app_…` — die maakt géén `persistent_notification` en
verandert géén entity, dus de modus *notifications* ziet ze niet.

Kies daarom **Modus = push**. De app abonneert zich dan **uitsluitend** op één
eigen HA-event (standaard `tickerline_notify`) en toont `title` + `message`
daaruit. Aan de HA-kant zet je een kleine automation of script dat notify-meldingen
als dat event opnieuw uitzendt — de kant-en-klare YAML (vang-alles óf per actie)
staat in [`docs/homeassistant/README.md`](homeassistant/README.md).

Gebruik een `https://` basis-URL zodat de websocket versleuteld is (`wss://`), en
zet het ververs-interval op `0` (push heeft geen poll).

### E-mail: uitsluitend het onderwerp

TickerLine logt in via IMAP en leest **alleen de onderwerpregel** van berichten.
De inhoud van een bericht wordt nooit opgehaald en nooit getoond. Het wachtwoord
wordt versleuteld bewaard met Windows DPAPI (`secrets.enc`), niet in `config.json`.
Werkt de verbinding niet meteen: controleer poort/TLS met **Testen**; een server
zonder STARTTLS op poort 143 vereist het vinkje *"Onversleuteld toestaan"*.

### Andere mailservers (Gmail, Outlook, …)

De e-mailbron is een gewone IMAP-client — er is **geen aanpassing nodig** om een
andere server te gebruiken. Voeg simpelweg nóg een bron **"E-mail (alleen
onderwerp)"** toe met de gegevens van die server. `mail.pa3dso.nl` is alleen de
standaardwaarde in het veld.

**Beperking:** de bron logt in met gebruikersnaam + wachtwoord (geen OAuth). Dat werkt
met Gmail, persoonlijke Outlook.com, Yahoo en iCloud **mits je een app-wachtwoord
gebruikt**, en met elke eigen/generieke IMAP-server met een gewoon wachtwoord. Het
werkt **niet** met Microsoft 365 werk-/school-accounts (die verplichten OAuth).

#### Gmail — voorbeeld voor `ron.werther@gmail.com`

1. Zet **Verificatie in 2 stappen** aan (`myaccount.google.com` → Beveiliging).
2. Ga naar `myaccount.google.com/apppasswords`, naam `TickerLine` → **Maken**, en
   kopieer de 16-tekens code (getoond als `abcd efgh ijkl mnop` — spaties mogen weg).
3. Voeg een e-mailbron toe met onderstaande velden, klik **Testen**, dan **Opslaan**.

| Veld | Waarde |
| --- | --- |
| IMAP-server | `imap.gmail.com` |
| Poort | `993` |
| Impliciete TLS (poort 993) | aan |
| Certificaat niet verifiëren | uit |
| Onversleuteld toestaan | uit |
| Gebruiker | `ron.werther@gmail.com` |
| Wachtwoord | het **app-wachtwoord** (16 tekens — niet je Google-wachtwoord) |
| Spaties om wachtwoord negeren | aan |
| Map | `INBOX` |
| Welke berichten | `recent` (of `unseen` voor alleen ongelezen) |

IMAP staat bij Gmail tegenwoordig altijd aan. Je gewone Google-wachtwoord geeft
"inloggen geweigerd" — gebruik het app-wachtwoord. Een Gmail-label kan ook als
mapnaam, bv. `[Gmail]/Belangrijk`.

#### Overige servers (zelfde stramien, alleen de server-host verschilt)

| Provider | IMAP-server | Poort / TLS | Wachtwoord |
| --- | --- | --- | --- |
| Outlook.com (persoonlijk) | `outlook.office365.com` | 993 / TLS | app-wachtwoord (2FA vereist) |
| Yahoo Mail | `imap.mail.yahoo.com` | 993 / TLS | app-wachtwoord |
| iCloud Mail | `imap.mail.me.com` | 993 / TLS | app-specifiek wachtwoord |
| Eigen IMAP-server | *jouw host* | 993 (TLS) of 143 (STARTTLS) | gewoon wachtwoord |

Voor elke e-mailbron geldt: alleen de onderwerpregel wordt opgehaald, nooit de inhoud.

### Web-element picker ("F12")

```mermaid
flowchart LR
  U["Pagina-URL invullen"] --> S["Selecteer elementen"]
  S --> O["Venster opent de pagina"]
  O --> H["Beweeg over de pagina — elementen lichten op"]
  H --> K["Klik de gewenste stukjes tekst (meerdere mag)"]
  K --> D["Klaar"]
  D --> R["Tekst wordt geschoond en verschijnt in de balk"]
```

Voor pagina's die hun inhoud met JavaScript opbouwen: zet *JavaScript uitvoeren* aan.

## 8. Weergave

Tab **Weergave**, met bovenaan een live voorbeeldstrook.

**Balk-breed** (geldt voor de hele balk): balkhoogte · **aantal fragmenten (1/2/3)** ·
ruimte tussen fragmenten · **nieuwe items laten knipperen** · doorzichtig venster.

**Per fragment** — bij 1 fragment is dit gewoon "de balk"; bij 3 fragmenten zijn er
**3 losse sets** die elk apart worden opgeslagen (herstart-bestendig):
snelheid · looprichting · lettertype / -grootte / -gewicht · tekstkleur ·
achtergrondkleur + dekking · tussenruimte · scheidingsteken · pauze bij muis-over ·
bronlabel tonen. Knop **Standaardwaarden** zet één fragment terug.

- **Fragmenten** verdelen de balk in gelijke stukken. Een bron verschijnt in het
  fragment dat je bij díe bron kiest. Een fragment zonder bron blijft leeg. Tussen
  de fragmenten blijft ± 2 cm ruimte die alleen de achtergrond toont.
- **Knipperende tag** — een bericht dat *ná de vorige verversing* binnenkwam laat
  zijn tag kort van licht naar donker knipperen, zodat het opvalt. Het stopt bij de
  eerstvolgende verversing (of na 2 minuten voor bronnen zonder poll-interval).
  Uit te zetten met *"Nieuwe items: tag laten knipperen"*.

## 9. Scherm kiezen & slaapstand

Tab **Algemeen → Scherm**: *Primair scherm (automatisch)* of een specifiek scherm.

Het gekozen scherm wordt onthouden aan **resolutie + positie**. Komt een monitor na
een slaapstand of reboot met een ander intern nummer terug, dan zoekt de balk hem
daar weer op. Is het scherm er even niet, dan wacht de balk **zichtbaar op het
primaire scherm** en springt terug zodra het kan.

Balk kwijt? Tray-icoon → **Balk naar primair scherm**.

## 10. Met Windows starten

Tab **Algemeen → Met Windows starten**. De installer kan dit al hebben aangezet
(*runAfterFinish*). De app start dan bij het inloggen mee en verschijnt in de tray.

## 11. Config back-up & overzetten naar een ander systeem

Tab **Algemeen**: **Config exporteren…** en **Config importeren…** (JSON-bestand).

Wachtwoorden en tokens zitten **niet** in de export — die zijn per machine
versleuteld. Op het nieuwe systeem importeer je de config en vul je de secrets
opnieuw in via de bronkaarten.

## 12. Problemen oplossen

| Probleem | Wat te doen |
| --- | --- |
| Balk niet zichtbaar | Tray-icoon: staat hij **aan** (blauw)? Zo ja: tray → **Balk naar primair scherm** |
| Bron toont niets | **Testen** op de bronkaart; controleer URL / inloggegevens; kijk in het logboek |
| Kleuren of lettertype lijken niet door te komen | Zet **Doorzichtig venster** uit (tab Weergave) |
| Alles vastleggen voor analyse | Tray → **Logboek schrijven** aan, daarna **Open logbestand** |
| Bouwen mislukt met `winCodeSign … Cannot create symbolic link` | Zie [`README.md`](../README.md) → *Bekende bouwfout* (build draaien als administrator) |

Het logboek staat in `%APPDATA%\ticker-line\tickerline.log` (roteert bij 2 MB) en is
ook te forceren met de opstartvlag `--log`.

## 13. Waar staat wat

| Onderdeel | Pad |
| --- | --- |
| Instellingen | `%APPDATA%\ticker-line\config.json` (+ `config.json.bak`) |
| Wachtwoorden / tokens (versleuteld) | `%APPDATA%\ticker-line\secrets.enc` |
| Logboek | `%APPDATA%\ticker-line\tickerline.log` |
| Programma (na installer) | `%LOCALAPPDATA%\Programs\TickerLine\` |

---

Meer technische achtergrond (architectuur, ontwikkelen, bouwen) staat in
[`README.md`](../README.md).
