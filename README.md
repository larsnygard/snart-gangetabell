# xtab

PWA for barn (8–12 år) som trenar den **lille gangetabellen (1–10)** gjennom
daglege oppdrag med **nivåsystem** (nivå 1–10) og **avatar-samling**. Heilt
offline etter fyrste opning, ingen backend, ingen personlege data. Alt UI på
norsk. (Het tidlegare «Lille Gangetabell» — URL-en er den same.)

**Live:** https://snart.com/gangetabell/

## Kjøra lokalt

Ingen build — statiske filer:

```sh
cd snart-gangetabell
python3 -m http.server 8123
# opne http://127.0.0.1:8123/
```

Service worker krev sikker samanheng (https eller localhost), så opne på
`127.0.0.1` for PWA-oppføringa.

## Testar

```sh
node tests/test_pwa.js      # 107.assert: manifest, SW, ikon, versjons-einskap, spellogikk
node --check js/*.js sw.js  # syntaks
```

Ekte browser-E2E (Playwright frå hermes-agent, manifest/installability,
full 25-oppgåves runde, ekte offline, fleire skjermstorleikar):

```sh
cd e2e
mkdir -p node_modules && ln -sfn ~/.hermes/hermes-agent/node_modules/.pnpm/playwright@1.65.0/node_modules/playwright node_modules/playwright
python3 -m http.server 8123 &            # i prosjektrota
PW_CHROMIUM=~/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome node run.js
```

## Kjøra/side

| Fil | Skildring |
|---|---|
| `index.html` | Éin side, 6 skjermar (heim, spill, resultat, galleri, fritt-oppsett, innstillingar) + 3 dialogar (velkom, avatar/full storleik, nullstilling) |
| `css/style.css` | Mobil-først; eigen blok for låge mobilar (heile spel-VM utan scroll) |
| `js/main.js` | Applikasjon/tilstand, knyttingar, øktmotor, nivåprøving, avatarpremie |
| `js/ui.js` | Skjermar, toast, WebAudio-lydar, vibrasjon, standard talltastatur (1 2 3 / 4 5 6 / 7 8 9 / × 0 ⌫), prikke-illustrasjon |
| `js/tasks.js` | Dagssett-generator (seed = `YYYY-MM-DD:antall`, nivåskalert) + fritreningsgenerator |
| `js/niva.js` | Nivåsystemet: tenketid 30→1 s, 10→28 oppgåver, opprykkskrav (berre opp, aldri ned) |
| `js/avatar.js` | 256 Sáhkku-avatarar som premie: deterministisk dagvalg, dedup mot samlinga |
| `js/scoring.js` | Poeng: 10 + tidsbonus + rekkjebonus; feil = 0, ikkje straff |
| `js/store.js` | localStorage under `xtab:` — brukar (m/ nivå), daglege, streak, mastery, vener, avatarar |
| `js/rng.js` | Deterministisk PRNG (FNV-1a + mulberry32) |
| `sw.js` | Cache-first app shell; versjonert cache-namn (`xtab-v<versjon>-<build>`) |
| `manifest.json` | namn/ikon/start_url/scope — relative URL-ar overalt |
| `tools/make-icons.py` | Regenererer alle PNG-ikon frå `icons/icon.svg` (rsvg + PIL) |
| `sendgangetabell.sh` | Deploy: rsync → proisp:www/gangetabell + Varnish PURGE + verifisering |

## Pedagogiske val

- **Nivåsystemet (1–10)**: nivå 1 startar med 30 sekund tenketid per oppgåve og
  10 oppgåver i dagssettet. Klargjer du ALLE oppgåvene med snitt under kravet
  (nivå 1: 20 s), stig du éin level — med fleire oppgåver (10→28) og kortare
  tenketid (30, 25, 20, 15, 10, 5, 4, 3, 2, 1 s). Målet er at dagssettet skal
  spelest på ca 3 minutt. Nivået går **ALDRI ned** — berre opp.
- **Avatar-premie**: kvart fullført dagssett gir éin ny avatar frå Sáhkku-poolen
  (256 figurar) til det personlege galleriet. Valet er deterministisk per dato
  («dagens avatar» for alle), eigde avatarar hoppar til neste ledige — premie
  kvar einaste dag i over to år.
- **Standard talltastatur** som telefon og kassa (1 2 3 / 4 5 6 / 7 8 9 / × 0 ⌫).
  `×` er gangeteiknet; i `?×?=48`-oppgåver skil han faktorane. Levering med
  Svar-knapp, Enter eller Space.
- **Dagssettet er identisk for alle** (seed = datoen + nivåets oppgåvetal). Same
  oppgåver, same vilkår — de som spelar saman, kan måle seg mot kvarandre over
  skuldra heime. Resultatet kan delast som tekst.
- **Avatarane er din**: trykk ei galleribrikke (eller premien i resultatet) so
  opnar avataren i full storleik, med eigen ⬇️-knapp for å lasta biletet ned
  som vanleg JPG-fil (også offline).
- **Feil er aldri raude** — berre vennleg oransje. Feil svar: 0 poeng (ingen
  trekk), fasiten kjem med forklaring og **éin omprov** (utan bonus). Barnet
  skal oppleve feil som læring, ikkje skam.
- **Visuell forklaring av kvart faktum**: prikkegrupper (6 grupper med 7 → 42)
  ved feil, og stratekitips ved spesifikke oppgåver
  («6×7 er det som 5×7 + 7», «9×6 er det som 10×6 − 6»).
- ** Dei tøffe faktua** (6×6, 6×7, 7×8, 8×9, 9×9 …) kjem oftare i fritrenning
  — appen spoorar kva spelaren sliter med (`mastery`: riktige/feil/snitttid)
  og vekt dei tyngre. Dagssettet forblir likt for alle.
- **Mestringsvisning** for foreldre: 110-fakta-rutenett grønt/blått/oransje
  (≥ 90 % rett under 2,5 s = mestra), berre på eininga.
- **Mestringssnarvegen**: 10 grunnpoeng, +10 innan 2 s, +5 innan 4 s,
  rekkjebonus +5/+10. Fart premierast, men right svar er alltid verdt noko.
- **Streak** med ild, milepælar (3/7/14/30/50/100) og **fryse** (1 per veke)
  som vernar rekkja mot éin gladen dag — ein venleg konsistensbelønning.
- **Utan press**: fritrenning (vel tabell 1–10 og tal oppgåver) gir ikkje
  poeng; atterspeling av fullført dagssett lagrar berre betre poengsum.
- **Utan personlege data**: kallenavn (tilfeldige «Blits 42»-namn) er valfritt,
  alt ligg i localStorage på eininga. Nullstill-knappen slettar alt.

## Tilgjengelegheit

Tastaturnavigering (taletastar, Backspace, Enter/Space = lever, piltassar for
samanlikning), `aria-label` på alle oppgåver (lesast av skjermlesar),
`role="status" aria-live="assertive"` på tilbakemelding, hopp-til-lenkje,
høg kontrast, ≥ 44 px oppgåvetekst, ≥ 56 px touch-mål,
`prefers-reduced-motion` slår av animasjonar, `viewport-fit=cover` +
safe-area for notCH-screen.

## Konvensjonar

- **Éin versjonskjelde:** `js/version.js` = `APP_VERSION`. `sw.js` har same
  streng (test låser), og `sendgangetabell.sh` sjekkar den før rsync.
  **Regel for kvart assetskjel: sw.js APP_VERSION + BUILD → opp.**
- **Relative URL-ar overalt** (manifest, sw, HTML) — appen kan tenast under
  kva undermappe som heilt.
- Manifest heiter `manifest.json` (ikkje `.webmanifest`), start_url/scope `./`.
- Ingen ytre avhengnader: WebAudio-lydar er kode, ikon er SVG/PNG, font er systemfont.

## Deploy

```sh
./sendgangetabell.sh   # rsync → proisp:~/www/gangetabell, PURGE, verifiser 200
```

Krev `ssh proisp` (BatchMode) og Varnish PURGE frå verten.

## Lisens

AGPL-3.0 — sjå `LICENSE`.
