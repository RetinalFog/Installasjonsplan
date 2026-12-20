# Installasjonsplan

Webapp og Android-app for elektrotegninger, kursfortegnelser, Bolignorm-kontroll, varmekabelberegning, sluttkontroll, revisjonssammenligning (Diff) og samlet dokumentasjon – laget for både **PC (mus/tastatur)** og **mobil/nettbrett (touch)**.

---

## Last ned og bruk appen (v1.3.0)

Klikk på filen du vil ha under, og trykk deretter **↓ (Download raw file)** (eller **View raw**) inne på filsiden på GitHub for å laste ned kun den ene filen:

| Plattform | Fil i repoet | Slik bruker du den |
| :--- | :--- | :--- |
| **PC / Mac / Nettleser** | [**Installasjonsplan.html**](downloads/Installasjonsplan.html) | Klikk filnavnet → trykk **↓ (Download raw file)** oppe til høyre → dobbeltklikk den nedlastede HTML-filen (åpnes rett i nettleseren, helt offline). |
| **Android (mobil / nettbrett)** | [**Installasjonsplan.apk**](downloads/Installasjonsplan.apk) | Klikk filnavnet → trykk **View raw** / **↓ (Download raw file)** → åpne APK-filen på mobilen og installer. |
| **iOS (iPhone / iPad)** | [**iOS / TestFlight-guide**](docs/IOS_PUBLISH.md) | Ferdig Xcode/Capacitor-prosjekt (`ios/`) med Swift-bro for Filer/iCloud, kamera og safe-area – klar for TestFlight/App Store-bygg på Mac. |
| **Opplæring & veiledning** | [**Les komplett Brukermanual (med bilder)**](docs/BRUKERMANUAL.md) | Komplett oppslagsverk med innholdsfortegnelse, skjermbilder og steg-for-steg veiledning rett her på GitHub. |

Du finner også versjonsinformasjon i [`downloads/version.json`](downloads/version.json) og tidligere versjoner under [**Releases**](https://github.com/RetinalFog/Installasjonsplan/releases).

---

## Hovedfunksjoner

- **Prosjektadministrator & fremtidsrettet filformat (v3):** Innebygd prosjektbibliotek (IndexedDB) + direkte kobling mot en valgt **lokal prosjektmappe** på både Android (APK) og PC (Chrome/Edge). Prosjektfiler (`.installasjonsplan.json`) lagres kompakt med **automatisk bilde-/PDF-deduplisering mellom revisjoner**, **varsel ved åpning av nyere filversjon** og **overskrivingsvern** ved delte mapper (f.eks. OneDrive/SharePoint).
- **Automatisk versjonssjekk:** Sjekker installert versjon mot nyeste utgave og anbefaler oppdatering når ny versjon er publisert (kan også kjøres manuelt under *Prosjektinnstillinger*).
- **Plantegning & presis CAD-veggtegning:** Last opp PDF eller bilde av bygningstegning, kalibrer målestokk i meter, bruk målebånd (`U`), zoom helt til 800 %, og tegn vegger enten med **dra**, **klikk-klikk** (med fri panorering/zoom underveis på mobil) eller **piltaster (`← ↑ ↓ →`) + eksakt lengde (`m`/`cm`/`mm`) + valgfri vinkel (°) + `Enter`** med automatisk kjeding – pluss dører (inkl. ren veggåpning uten dør), vinduer og romsoner.
- **Flere etasjer & skap:** Håndter flere etasjer med felles referansepunkt og kompakte stigepunkter (`Før opp` / `Før ned`), samt flere sikringsskap/fordelinger (f.eks. *Inntaksskap* + *Hovedfordeling*).
- **Norske elektrosymboler + egne symboler:** Skjulte og åpne stikkontakter, brytere, dimmere, lamper, downlights, termostater, varmekabel (med C/C og W/m²), panelovn, røykdetektor, bevegelsesdetektor (tak/vegg), generelle firkantsymboler, prosjekt-symbolskalering (`50 %–150 %`) og opplasting av egne symboler.
- **Kabler & kurspekere:** Halogenfri standard (IX / IFLI), bøyde skjulte og rette 90° åpne føringer, og kurspekere som peker automatisk mot riktig sikringsskap.
- **Sjekklister, bilder & sluttkontroll:** Prosjektspesifikke sjekklister med hurtigavkryssing, bildeopplasting/kamera med plasseringskart, måleverdier og automatisk Bolignorm-sjekk (NEK 400-8-823).
- **Revisjoner & Diff:** Lås godkjente revisjoner, sammenlign versjoner visuelt og hent ut automatisk tilleggsrapport.
- **Komplett PDF-dokumentasjon:** Forside, klikkbar innholdsfortegnelse, plantegninger i A0–A4 med målestokk og tittelfelt, kursfortegnelse, sluttkontroll-protokoll, varmekabelrapport, bilderapport og utstyrsliste.
- **Valgfri KI-arbeidsflyt:** Eksporter koordinatbilde + oppdragsfil til valgfri KI-modell og importer resultatet trygt tilbake med 1-klikks angring.

---

## Installérbar PC-app via GitHub Pages (valgfritt)

Prosjektet er klargjort som en fullverdig **PWA** (`manifest.webmanifest`, ikoner og offline Service Worker) med ferdig GitHub Actions-workflow i [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

Når/hvis du ønsker å publisere appen over HTTPS via GitHub Pages (krever offentlig repo eller GitHub Pro):
1. Gå til **Settings → Pages** i repoet og velg **Source: GitHub Actions**.
2. Gå til **Actions → Publiser PWA til GitHub Pages → Run workflow**.
3. Åpne GitHub Pages-adressen i Chrome eller Edge på PC og trykk **Installer app**-ikonet i adressefeltet – da får brukerne eget skrivebordsikon, frittstående app-vindu uten adressefelt, full lokal mappekobling, offline-støtte og automatisk versjonssjekk.

---

## Utvikling lokalt

```bash
npm install
npm run dev                # Start lokal utviklingsserver
npm run build              # Bygg webapp / PWA (dist/)
npm run build:singlefile   # Bygg frittstående HTML-fil i release/Installasjonsplan.html
npx cap sync android       # Synkroniser til Android-prosjektet
```

### Publisere ny versjon (HTML + APK automatisk)
Push en ny versjonstag til GitHub, så bygger GitHub Actions automatisk `Installasjonsplan.html`, `Installasjonsplan.apk` og `version.json`:

```bash
git tag v1.2.1
git push origin v1.2.1
```

---

## Faglig ansvarsfraskrivelse og utvikling

- **Faglig ansvar:** Installasjonsplan er et tegne- og dokumentasjonshjelpemiddel. Programvaren erstatter ikke faglig prosjektering eller kontroll – utførende virksomhet og ansvarlig installatør er selv ansvarlig for å verifisere tegninger, beregninger (f.eks. varmekabel og uttakskrav), sluttkontroll og samsvar med gjeldende lover, forskrifter (FEL / NEK 400) og leverandøranvisninger. Programvaren leveres «som den er» uten garantier (se [`LICENSE`](LICENSE)).
- **Personvern:** Appen samler ikke inn noen data om deg – alle prosjekter, tegninger og bilder lagres kun lokalt på din enhet (se [`PRIVACY.md`](PRIVACY.md)).
- **KI-assistert utvikling:** Prosjektet er utviklet av rettighetshaver med bruk av KI-assisterte utviklingsverktøy under menneskelig faglig styring, kravspesifikasjon, gjennomgang og testing.

---

## Lisens og bidrag

**Copyright © 2026 Daniel Yttergård**

- **Åpen kildekode (AGPLv3):** Installasjonsplan er lisensiert under [**GNU Affero General Public License v3.0 (AGPLv3)**](LICENSE) (se også [NOTICE](NOTICE)). Programmet er gratis å bruke både privat og i bedrifter.
- **Dine prosjekter er dine:** Plantegninger, PDF-er, bilder, sjekklister og `.installasjonsplan.json`-filer du lager med appen eies 100 % av deg og er ikke omfattet av AGPLv3.
- **Kommersiell lisens (Dual Licensing):** Bedrifter som ønsker å integrere Installasjonsplan i lukkede produkter, tilby egen white-label-tjeneste eller bruke koden uten AGPLv3-vilkårene, kan kontakte rettighetshaver **Daniel Yttergård** for kommersiell lisens.
- **Bidrag (CLA):** Alle bidrag via Pull Requests krever signering av vår [**Contributor License Agreement (CLA.md)**](CLA.md) (håndteres automatisk i Pull Request-en; se [CONTRIBUTING.md](CONTRIBUTING.md)).

