# Home Assistant — push-meldingen op de tickerbalk

De TickerLine-bron **Home Assistant** heeft een modus **`push`**. In die modus
abonneert de app zich **uitsluitend** op één eigen HA-event (standaard
`tickerline_notify`) en toont `title` + `message` daaruit als tickerregel. Er
passeert geen enkele andere serviceoproep of state de verbinding.

**App-kant:** Instellingen → Bronnen → *Home Assistant* → Modus **push**,
HA custom-event = `tickerline_notify`, basis-URL bij voorkeur `https://…` (dan is
de websocket `wss://`, versleuteld), ververs-interval `0`.

**HA-kant:** kies één van onderstaande. Voeg de YAML toe via je
`configuration.yaml` (of een los `automations.yaml` / `scripts.yaml`) en herstart
HA of herlaad automations/scripts.

---

## Optie A — vang álle notify-acties (aanbevolen)

Elke `notify.*`-actie in HA — inclusief companion-app-push (`notify.mobile_app_*`) —
wordt ook op de balk gespiegeld. Niets per automation aanpassen.

```yaml
# configuration.yaml  ->  onder  automation:
- alias: TickerLine - spiegel notify naar de balk
  id: tickerline_notify_mirror
  mode: parallel
  max: 20
  trigger:
    - platform: event
      event_type: call_service
      event_data:
        domain: notify
  action:
    - event: tickerline_notify
      event_data:
        title: "{{ trigger.event.data.service_data.title | default('') }}"
        message: "{{ trigger.event.data.service_data.message | default('') }}"
```

> Het filteren gebeurt op de HA-server; de app ontvangt alleen `tickerline_notify`.

## Optie B — expliciet per actie

Voeg `script.tickerline_notify` toe als actie op precies de plekken die je wilt.

```yaml
# configuration.yaml  ->  onder  script:
tickerline_notify:
  alias: TickerLine melding
  fields:
    title:
      description: Titel (optioneel)
      example: Wasmachine
    message:
      description: Bericht
      example: Programma klaar
  sequence:
    - event: tickerline_notify
      event_data:
        title: "{{ title | default('') }}"
        message: "{{ message | default('') }}"
```

Gebruik in een automation of script:

```yaml
- action: script.tickerline_notify
  data:
    title: "Voordeur"
    message: "Geopend om {{ now().strftime('%H:%M') }}"
```

## Alleen bepaalde toestellen (variant op A)

Wil je alléén de companion-app-push van één telefoon, filter op de service-naam:

```yaml
  trigger:
    - platform: event
      event_type: call_service
      event_data:
        domain: notify
  condition:
    - "{{ trigger.event.data.service.startswith('mobile_app_ron') }}"
```

---

## Testen

Ontwikkelaarshulpmiddelen → **Acties** → `script.tickerline_notify` (of een
`notify.*`-actie bij optie A) aanroepen → de tekst verschijnt binnen enkele
seconden op de balk. In het TickerLine-logboek (`--log`) zie je
`[bron <id>/homeassistant]`-regels.

## Beperking

De aggregator ontdubbelt op *bron + tekst*: twee identieke meldingen kort na
elkaar tellen als één regel.
