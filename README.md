# Nodia Installasjonsplan (ElektroPlan)

Webapp for elektrotegninger, kursfortegnelser, Bolignorm-kontroll, varmekabelberegning, sluttkontroll, revisjonssammenligning (Diff) og komplett FDV-dokumentasjon – laget for både **PC (mus/tastatur)** og **mobil/nettbrett (touch)**.

---

## Last ned og bruk appen

Klikk på filen som passer enheten din (ligger direkte i [`downloads/`](downloads/)-mappen i dette repoet):

| Plattform | Fil i repoet | Slik bruker du den |
| :--- | :--- | :--- |
| **PC / Mac / Nettleser** | [**Nodia-Installasjonsplan.html**](downloads/Nodia-Installasjonsplan.html) · ([direkte nedlasting](https://github.com/RetinalFog/Nodia-Installasjonsplan/raw/main/downloads/Nodia-Installasjonsplan.html)) | Klikk *Download raw file* (eller *direkte nedlasting*) og dobbeltklikk filen – åpnes rett i nettleseren og fungerer helt offline. |
| **Android (mobil / nettbrett)** | [**Nodia-Installasjonsplan.apk**](downloads/Nodia-Installasjonsplan.apk) · ([direkte nedlasting](https://github.com/RetinalFog/Nodia-Installasjonsplan/raw/main/downloads/Nodia-Installasjonsplan.apk)) | Last ned APK-filen på Android-enheten, åpne den og tillat installasjon fra nettleser/filbehandler. *(Bygges automatisk av GitHub Actions til `downloads/`.)* |
| **Opplæring & veiledning** | [**Les komplett Brukermanual (med bilder)**](docs/BRUKERMANUAL.md) | Komplett oppslagsverk med innholdsfortegnelse, skjermbilder og steg-for-steg veiledning rett her på GitHub. |

Du finner også tidligere versjoner og byggelogger under [**Releases**](https://github.com/RetinalFog/Nodia-Installasjonsplan/releases) og [**Actions**](https://github.com/RetinalFog/Nodia-Installasjonsplan/actions).

---

## Hovedfunksjoner

- **Plantegning & PDF-underlag:** Last opp PDF eller bilde av bygningstegning, kalibrer målestokk i meter, eller tegn vegger (med valgbar veggtykkelse), dører, vinduer og romsoner selv.
- **Flere etasjer & skap:** Håndter flere etasjer med felles referansepunkt og stigepunkter (`Før opp ↑` / `Før ned ↓`), samt flere sikringsskap/fordelinger (f.eks. *Inntaksskap* + *Hovedfordeling*).
- **Norske elektrosymboler + egne symboler:** Skjulte og åpne stikkontakter, brytere, dimmere, lamper, downlights, termostater, varmekabel (med C/C og W/m²), panelovn, røykdetektor, bevegelsesdetektor (tak/vegg), generelle firkantsymboler og opplasting av egne symboler.
- **Kabler & kurspekere:** Halogenfri standard (IX / IFLI), bøyde skjulte og rette 90° åpne føringer, og kurspekere som peker automatisk mot riktig sikringsskap.
- **Sjekklister, bilder & sluttkontroll:** Prosjektspesifikke sjekklister med hurtigavkryssing, bildeopplasting med plasseringskart, måleverdier og automatisk Bolignorm-sjekk (NEK 400-8-823).
- **Revisjoner & Diff:** Lås godkjente revisjoner, sammenlign versjoner visuelt og hent ut automatisk tilleggsrapport.
- **Komplett PDF-dokumentasjon:** Forside, klikkbar innholdsfortegnelse, plantegninger i A0–A4 med målestokk og tittelfelt, kursfortegnelse, sluttkontroll-protokoll, varmekabelrapport, bilderapport og utstyrsliste.
- **Valgfri KI-arbeidsflyt:** Eksporter koordinatbilde + oppdragsfil til valgfri KI-modell og importer resultatet trygt tilbake med 1-klikks angring.

---

## Utvikling lokalt

```bash
npm install
npm run dev                # Start lokal utviklingsserver
npm run build              # Bygg webapp (dist/)
npm run build:singlefile   # Bygg frittstående HTML-fil i release/
npx cap sync android       # Synkroniser til Android-prosjektet
```

### Publisere ny versjon (HTML + APK automatisk)
Push en ny versjonstag til GitHub, så bygger GitHub Actions automatisk både `Nodia-Installasjonsplan.html` og `Nodia-Installasjonsplan.apk` og oppdaterer nedlastingslenkene over:

```bash
git tag v1.0.1
git push origin v1.0.1
```
