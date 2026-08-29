# Bijwerken & GitHub

Deze tool woont als submap **`ticker-line/`** in de verzamelrepo
**`github.com/pa3dso/ron`**. Dit document beschrijft hoe je wijzigingen doorvoert,
vrijgeeft en op GitHub volgt.

In alle commando's is `<TOKEN>` een **classic** Personal Access Token met scope
`repo` (github.com → Settings → Developer settings → Tokens (classic)).

---

## 1. Eenmalig — échte historie importeren

Bij de eerste keer is ticker-line als één "Add"-commit in `ron` gezet. Vervang die
platte kopie door een **subtree-import**, zodat de volledige commit-historie onder
`ticker-line/` komt te staan en GitHubs *History* / *Blame* / *Compare* per bestand
werken.

```bash
cd /home/ron
git clone https://<TOKEN>@github.com/pa3dso/ron.git
cd ron
git rm -r ticker-line
git commit -m "ticker-line: platte kopie vervangen door subtree-import"
git remote add tl /home/ron/ticker-line
git fetch tl
git subtree add --prefix=ticker-line tl/main
git remote remove tl
git push
```

Daarna bevat `pa3dso/ron` de hele geschiedenis van ticker-line onder de submap.

---

## 2. Dagelijkse workflow

### Model A — werk direct in de monorepo (aanbevolen)

`/home/ron/ron/ticker-line/` wordt de werkmap. De losse repo
`/home/ron/ticker-line` mag je archiveren; de historie zit nu in `ron`.

```bash
cd /home/ron/ron
git pull                                   # eerst bijwerken
cd ticker-line
#   ... code / docs wijzigen ...
npm test                                    # 42 main + 75 renderer
git add -A
git commit -m "ticker-line: <wat je deed>"
cd .. && git push
```

Gewone git — elke wijziging is per bestand zichtbaar op GitHub.

### Model B — losse repo behouden, syncen met subtree

Blijf in `/home/ron/ticker-line` committen en breng het daarna over:

```bash
cd /home/ron/ron && git pull
git subtree pull --prefix=ticker-line /home/ron/ticker-line main -m "ticker-line: sync"
git push
```

Meer gedoe; alleen zinvol als je de standalone repo apart wilt houden.

---

## 3. Wijzigingen volgen op GitHub

| Wat | Waar |
| --- | --- |
| Alleen commits die ticker-line raken | `github.com/pa3dso/ron/commits/main/ticker-line` |
| Geschiedenis van één bestand | open het bestand → knop **History** |
| Wie/wat per regel | knop **Blame** |
| Verschil tussen twee versies | `…/ron/compare/<oud>...<nieuw>` (tag, branch of commit-SHA) |
| Mail bij nieuwe versies | repo → **Watch → Custom → Releases** |

---

## 4. Een versie vrijgeven + de installer erbij

Tag per release — met prefix, want het is een verzamelrepo:

```bash
cd /home/ron/ron
git tag -a ticker-line-v0.1.0 -m "TickerLine 0.1.0"
git push origin ticker-line-v0.1.0
```

Dan op GitHub: **Releases → Draft a new release → tag `ticker-line-v0.1.0` →
"Generate release notes"** (vult automatisch de commits sinds de vorige tag) → sleep
`TickerLine Setup 0.1.0.exe` erin → **Publish**. Dat is meteen je changelog én
downloadpunt.

Verhoog vóór een release het versienummer in `ticker-line/package.json`
(`"version"`) zodat de gebouwde bestandsnamen kloppen.

---

## 5. Optioneel — tests automatisch draaien bij elke push

Plaats dit als `.github/workflows/ticker-line-test.yml` **in de root van `ron`**
(GitHub leest workflows alleen daar, niet in de submap):

```yaml
name: ticker-line tests
on:
  push: { paths: ["ticker-line/**"] }
  pull_request: { paths: ["ticker-line/**"] }
jobs:
  test:
    runs-on: ubuntu-latest
    defaults: { run: { working-directory: ticker-line } }
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: "20" }
      - run: npm ci
      - run: npm test
```

Daarna staat bij elke commit een groen/rood vinkje, en kunnen falende tests een
pull request blokkeren.
