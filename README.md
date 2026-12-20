# Installasjonsplan

Verktøy for elektrotegninger, kursfortegnelser, sluttkontroll, revisjoner og ferdig prosjektdokumentasjon – fungerer på både PC, nettbrett og mobil, helt uten konto eller skylagring.

---

## Last ned og bruk appen

Åpne appen rett i nettleseren under, eller last ned som lokal fil/Android-app (klikk filnavnet og trykk **↓ Download raw file** / **View raw** for å laste ned kun den ene filen):

| Plattform | Lenke / fil | Slik bruker du den |
| :--- | :--- | :--- |
| **Nettleser / Web-app** | [**Kjør direkte i nettleseren**](https://retinalfog.github.io/Installasjonsplan/) | Åpnes rett i nettleseren uten nedlasting og fungerer også offline. Kan installeres som web-app ved å klikke **Installer app**-ikonet i adressefeltet (Chrome/Edge på PC), eller **Del → Legg til på Hjem-skjerm** (iPhone) / **Meny → Installer app** (Android). |
| **PC / Mac (offline fil)** | [**Installasjonsplan.html**](downloads/Installasjonsplan.html) | Klikk filnavnet → trykk **↓ (Download raw file)** oppe til høyre → dobbeltklikk den nedlastede HTML-filen (åpnes rett i nettleseren, helt offline). |
| **Android (mobil / nettbrett)** | [**Installasjonsplan.apk**](downloads/Installasjonsplan.apk) | Klikk filnavnet → trykk **View raw** / **↓ (Download raw file)** → åpne APK-filen på mobilen og installer. |
| **Brukermanual** | [**Les komplett brukermanual (med bilder)**](docs/BRUKERMANUAL.md) | Steg-for-steg veiledning med skjermbilder rett her på GitHub. |

Tidligere utgaver finner du under [**Releases**](https://github.com/RetinalFog/Installasjonsplan/releases).

---

## Hovedfunksjoner

- **Plantegning og bygg:** Tegn rom og vegger selv, eller legg inn en bygningstegning (PDF eller bilde) som underlag og sett riktig målestokk. Støtter flere etasjer og flere sikringsskap i samme prosjekt.
- **Symboler og kabelføring:** Norske elektrosymboler, mulighet for å legge inn egne symboler, skjult og åpent anlegg, og kurspekere knyttet til riktig skap.
- **Beregninger og kontroll:** Automatisk sjekk av antall stikkontakter mot Bolignormen, beregning av varmekabel, egne fremdriftssjekklister og registrering av sluttkontroll.
- **Bilder på tegningen:** Ta eller legg til bilder direkte på punktene, med automatisk plasseringsoversikt til dokumentasjonen.
- **Revisjoner:** Lås godkjente utgaver, se tydelig hva som er endret siden sist, og få ut en egen oversikt over endringer og tillegg.
- **Ferdig dokumentasjon og eksport:** Samle alt i én ferdig PDF (forside, innholdsfortegnelse, målsatte tegninger i A0–A4, kursfortegnelse, sluttkontroll, varmekabel, bilderapport og utstyrsliste) – eller eksporter tegningen som DXF til andre tegneprogram.
- **Lokale prosjekter:** Alt lagres på din egen enhet uten innlogging. Du kan koble til en valgt prosjektmappe på PC eller mobil for å holde orden på prosjektene dine.
- **Valgfri KI-hjelp:** Eksporter tegningen til din foretrukne KI-modell for å få hjelp til å tegne opp vegger eller foreslå plassering av punkter, og importer resultatet trygt tilbake i appen.

---

## Faglig ansvarsfraskrivelse og utvikling

- **Faglig ansvar & sikkerhetskopi:** Installasjonsplan er et tegne- og dokumentasjonshjelpemiddel. Programvaren erstatter ikke faglig prosjektering eller kontroll – utførende virksomhet og ansvarlig installatør er selv ansvarlig for å verifisere tegninger, beregninger (f.eks. varmekabel og uttakskrav), sluttkontroll og samsvar med gjeldende lover, forskrifter (FEL / NEK 400) og leverandøranvisninger. Du er også selv ansvarlig for å ta sikkerhetskopi (backup) av egne prosjektfiler; nettleserdata kan slettes lokalt, og rettighetshaver har ikke tilgang til eller ansvar for tapte prosjekter. Programvaren leveres «som den er» uten garantier (se [`LICENSE`](LICENSE)).
- **Personvern:** Appen samler ikke inn noen data om deg – alle prosjekter, tegninger og bilder lagres kun lokalt på din enhet (se [`PRIVACY.md`](PRIVACY.md)).
- **KI-assistert utvikling:** Prosjektet er utviklet av rettighetshaver med bruk av KI-assisterte utviklingsverktøy under menneskelig faglig styring, kravspesifikasjon, gjennomgang og testing.

---

## Lisens og bidrag

**Copyright © 2026 Daniel Yttergård**

- **Åpen kildekode (AGPLv3):** Installasjonsplan er lisensiert under [**GNU Affero General Public License v3.0 (AGPLv3)**](LICENSE) (se også [NOTICE](NOTICE)). Programmet er gratis å bruke både privat og i bedrifter.
- **Dine prosjekter er dine:** Plantegninger, PDF-er, bilder, sjekklister og `.installasjonsplan.json`-filer du lager med appen eies 100 % av deg og er ikke omfattet av AGPLv3.
- **Kommersiell lisens (Dual Licensing):** Bedrifter som ønsker å integrere Installasjonsplan i lukkede produkter, tilby egen white-label-tjeneste eller bruke koden uten AGPLv3-vilkårene, kan kontakte rettighetshaver **Daniel Yttergård** for kommersiell lisens.
- **Bidrag (CLA):** Alle bidrag via Pull Requests krever signering av vår [**Contributor License Agreement (CLA.md)**](CLA.md) (håndteres automatisk i Pull Request-en; se [CONTRIBUTING.md](CONTRIBUTING.md)).
