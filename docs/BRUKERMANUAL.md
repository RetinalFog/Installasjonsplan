# Installasjonsplan – Komplett Brukermanual

> [!NOTE]
> **Gjeldende versjon: v1.3.0** · **Rettighetshaver:** Daniel Yttergård · **Lisens:** [GNU AGPLv3](../LICENSE)  
> Last ned siste versjon av både frittstående PC-fil (`Installasjonsplan.html`) og Android-app (`Installasjonsplan.apk`) fra [**forsiden av repoet**](../README.md) eller under [**Releases**](https://github.com/RetinalFog/Nodia-Installasjonsplan/releases).

---

## Innholdsfortegnelse

1. [Kom i gang – Nedlasting, demoprosjekt & arbeidsflate](#1-kom-i-gang--nedlasting-demoprosjekt--arbeidsflate)
2. [Prosjektadministrator, lokal arbeidsmappe & sikkerhetskopi](#2-prosjektadministrator-lokal-arbeidsmappe--sikkerhetskopi)
3. [Navigasjon på PC og mobil (Zoom opptil 800 %, glassmenyer & symbolskala)](#3-navigasjon-på-pc-og-mobil-zoom-opptil-800--glassmenyer--symbolskala)
4. [Bakgrunns-PDF, skalering i meter (`M`) & målebånd (`U`)](#4-bakgrunns-pdf-skalering-i-meter-m--målebånd-u)
5. [Vegger (klikk-klikk, piltaster & vinkel), dører/åpninger, vinduer, romsoner & tekst](#5-vegger-klikk-klikk-piltaster--vinkel-døreråpninger-vinduer-romsoner--tekst)
6. [Elektrosymboler, snapping, firkantsymboler, flervalg & masseendring](#6-elektrosymboler-snapping-firkantsymboler-flervalg--masseendring)
7. [Kabling (halogenfri IX/IFLI), kurspekere & flere sikringsskap](#7-kabling-halogenfri-ixifli-kurspekere--flere-sikringsskap)
8. [Flere etasjer, kalkerpapir & stigepunkter (`Før opp / Før ned`)](#8-flere-etasjer-kalkerpapir--stigepunkter-før-opp--før-ned)
9. [Varmekabelberegner (C/C & W/m²) & Bolignorm-kontroll (NEK 400-8-823)](#9-varmekabelberegner-cc--wm²--bolignorm-kontroll-nek-400-8-823)
10. [Kursfortegnelse, symbolliste & produkt-/bestillingsliste](#10-kursfortegnelse-symbolliste--produkt-bestillingsliste)
11. [Sjekklister, fremdriftsmodus & hurtigavkryssing](#11-sjekklister-fremdriftsmodus--hurtigavkryssing)
12. [Sluttkontroll & bildedokumentasjon med plasseringskart](#12-sluttkontroll--bildedokumentasjon-med-plasseringskart)
13. [Revisjoner, revisjonsskyer (`Δ`), sammenligning (Diff) & tilleggsrapport](#13-revisjoner-revisjonsskyer-δ-sammenligning-diff--tilleggsrapport)
14. [Utskriftsramme (A0–A4), PDF-tegninger & Komplett dokumentasjon (FDV)](#14-utskriftsramme-a0a4-pdf-tegninger--komplett-dokumentasjon-fdv)
15. [Valgfri KI-arbeidsflyt (Eksporter & Importer per etasje)](#15-valgfri-ki-arbeidsflyt-eksporter--importer-per-etasje)
16. [Tastatursnarveier (PC), oppdateringer & tips på byggeplass](#16-tastatursnarveier-pc-oppdateringer--tips-på-byggeplass)

---

## 1. Kom i gang – Nedlasting, demoprosjekt & arbeidsflate

**Installasjonsplan** fungerer helt offline – både i nettleseren på PC/Mac og som egen Android-app:

| Plattform | Fil / metode | Slik kommer du i gang |
| :--- | :--- | :--- |
| **PC / Mac (offline fil)** | `Installasjonsplan.html` | Last ned filen fra repoet og dobbeltklikk for å åpne i Chrome, Edge, Safari eller Firefox. |
| **Android (mobil / nettbrett)** | `Installasjonsplan.apk` | Last ned APK-filen på mobilen og installer. Støtter kamera direkte, valg av lokal prosjektmappe og «Lagre som…» på alle filer. |
| **Installérbar PC-app (PWA)** | GitHub Pages (HTTPS) | Når appen åpnes via HTTPS i Chrome/Edge kan du klikke **Installer app** i adressefeltet for eget skrivebordsikon, frittstående vindu uten adressefelt og full lokal mappekobling. |

### Innebygd demoprosjekt
Første gang du åpner appen uten lagrede prosjekter, lastes **«Demoprosjekt – Enebolig Solbakken»** automatisk slik at du kan prøve alle funksjoner med én gang:
- **2 etasjer** (`1. etasje` og `2. etasje`) koblet sammen med kompakt hul stigepil `S1`.
- **2 sikringsskap** (**Inntaksskap** og **Hovedfordeling**) som begge har sin egen `K1`.
- **Halogenfri kabling**, kurspekere, varmekabel i bad (`CC 11,1 cm · 106 W/m²`), romsoner med Bolignorm-sjekk og sluttkontrollverdier.
- **2 revisjoner** (`Rev 1.0 Godkjent` og `Rev 1.1 Utkast` med revisjonssky `Δ1`) for umiddelbar testing av **Sammenlign (Diff)**.

Du oppretter nytt blankt prosjekt når som helst via **Prosjekter (`Ctrl+O`) → + Nytt prosjekt**.

### Oversikt over arbeidsflaten (PC)
- **Toppmeny:** Appnavn og prosjektnavn, **Prosjekter (`Ctrl+O`)**, Angre/Gjør om, Revisjonsvelger, *Lås som godkjent / Ny revisjon*, *Sammenlign*, *Visning*, *Eksporter*, Tastatursnarveier (`?`) og *Prosjektinnstillinger (`⚙`)*.
- **Etasjelinje:** Bytt mellom etasjer, `+ Ny etasje`, *Kalkerpapir* (underlag fra annen etasje), *Lås bygning (`L`)* og *Referanse (`O`)*.
- **Venstre verktøylinje:** Alle tegneverktøy med hurtigtaster (`V, H, W, D, N, B, K, P, E, S, T, U, M`), *Last opp PDF / Bilde* og søkbart symbolbibliotek med `+ Eget`.
- **Tegneflate (midt):** Interaktiv plantegning med zoom-linje nederst til venstre (`-`, `%`, `+`, **⤢ Tilpass**, **Velg flere**) og hurtigkontroller for bakgrunns-PDF nederst til høyre.
- **Høyre panel:** Viser **Prosjektstatus** (fremdrift, sluttkontroll og Bolignorm-sjekk) når ingenting er valgt, og bytter automatisk til **Inspektør** når du klikker på et symbol, en vegg, en dør, et rom, en kabel eller merker flere symboler.

![Hovedvisning i Installasjonsplan på PC](images/01-oversikt-pc.png)

### Anbefalt arbeidsflyt for et nytt prosjekt
1. **Opprett prosjekt og fyll ut metadata:** Klikk **Prosjekter → + Nytt prosjekt**, og legg inn firmanavn, prosjektnr, adresse, tegnet av, firmalogo og eventuelt forsidebilde under `⚙` (Prosjektinnstillinger).
2. **Tegn bygget eller importer PDF:** Last opp PDF/bilde og kalibrer én kjent vegg med **Skala (`M`)**, eller tegn vegger raskt med **Vegg (`W`)** + piltaster/lengde. Legg inn dører/åpninger (`D`), vinduer (`N`) og romsoner (`B`), og klikk **Lås bygning (`L`)**.
3. **Plasser el-utstyr og kabling:** Sett ut symboler (snappes automatisk til vegg), juster på linje med flervalg, trekk kabler (`K`) og legg på kurspekere (`P`).
4. **Før fremdrift, bilder og sluttkontroll:** Bruk sjekklister, hurtigavkryssing, måleverdier og bildedokumentasjon underveis.
5. **Lås revisjon og lever dokumentasjon:** Lås `Rev 1.0`, lag `Rev 1.1` ved tillegg, og eksporter målfast PDF (A0–A4) eller **Samlet dokumentasjon (FDV / PDF)**.

---

## 2. Prosjektadministrator, lokal arbeidsmappe & sikkerhetskopi

Klikk **Prosjekter** i toppmenyen (snarvei **`Ctrl+O`** på PC, eller via **Meny → Prosjektadministrator** på mobil) for å håndtere alle prosjektene dine på ett sted.

![Prosjektadministrator med lokalt prosjektbibliotek og fane for lokal mappe](images/03-prosjektadministrator.png)

### Mine prosjekter (Innebygd prosjektbibliotek – IndexedDB)
- Appen lagrer prosjektene dine **asynkront i lokal IndexedDB** (håndterer hundrevis av MB med PDF-underlag og bilder uten 5 MB-begrensningen i vanlig `localStorage`, og helt uten hakking ved redigering).
- Her kan du søke i prosjekter, opprette **+ Nytt prosjekt**, **Åpne**, **Dupliser** (fint for å lage prosjektsmaler), **Last ned fil** eller **Slett**.

### Lokal mappe (PC + Android)
Under fanen **Lokal mappe** kan du koble appen direkte til en fast mappe på enheten din (f.eks. `Dokumenter/Prosjekter` eller en synkronisert **OneDrive / SharePoint / Google Drive**-mappe):
- **Android-app (APK):** Bruker Androids innebygde mappevelger med varig tillatelse – velg mappen én gang, så listes alle prosjektfiler der og kan åpnes og lagres direkte tilbake.
- **PC (Chrome / Edge via HTTPS / installert PWA):** Bruker nettleserens *File System Access API*. Trykk **`Ctrl+S`** når som helst for å lagre rett tilbake til filen på disken.
- **Lokal HTML-fil (`file://`) / Firefox / Safari:** Bruker automatisk det innebygde prosjektbiblioteket (IndexedDB) + knappene **Åpne fil…** og **Lagre aktivt som fil…**.

### Fremtidsrettet filformat (`.installasjonsplan.json`, skjema v3)
- **Automatisk bilde- og PDF-deduplisering:** PDF-bakgrunner, firmalogo og bilder lagres kun **én gang** i en felles ressursdel i filen, selv om prosjektet har 5–10 revisjoner (sparer ofte 60–80 % filstørrelse!).
- **Overskrivingsvern ved delte mapper:** Hvis en fil i en delt OneDrive/SharePoint-mappe har blitt endret av en annen enhet siden du åpnet den, stopper appen overskrivingen og lar deg velge **Lagre som ny kopi** eller **Overskriv eksisterende fil**.
- **Varsel ved nyere filversjon:** Hvis du åpner en fil lagret i en nyere versjon av appen, får du et tydelig gult varselbånd med knapp for å lagre som ny kopi så nye felter ikke går tapt.
- **Bakoverkompatibilitet:** Eldre `.elektroplan.json`-filer åpnes sømløst.
- **Velg lagringssted ved eksport:** Både på Android og PC får du velge nøyaktig hvor eksporterte PDF-er, PNG-er og prosjektfiler skal lagres.

---

## 3. Navigasjon på PC og mobil (Zoom opptil 800 %, glassmenyer & symbolskala)

| Enhet | Zoom (20 % – 800 %) | Panorering | Finne tilbake til bygget |
| :--- | :--- | :--- | :--- |
| **PC** | Scroll-hjul mot musepeker, eller `+` / `-` | `Space` + dra, mellomklikk, høyreklikk, eller dra på tom flate i *Velg* (`V`) | Klikk **⤢ Tilpass** eller trykk `0` |
| **Mobil / nettbrett** | To-finger *pinch-to-zoom* (låst til begge fingre slipper – ingen hopp) | To fingre, eller én finger på tom flate (også under symbol- og veggplassering!) | Trykk **⤢ Tilpass** nederst til venstre |

![Mobilvisning av Installasjonsplan med frostet glasspanel for tegneverktøy og flytende bunnmeny](images/02-mobilvisning.png)

### Arbeidsflyt på mobil og nettbrett
- **Glassgjennomsiktige menyer:** Både verktøymenyen (*Tegn*), bunnmenyen og inspektørpanelet på mobil har et lyst, halvgjennomsiktig frostet glassutseende som lar deg se plantegningen bak mens du jobber.
- **Forhåndsvisning før plassering:** Når du plasserer symboler, dører, vinduer eller stigepunkter på mobil, kan du panorere med én finger og **tappe** for å se forhåndsvisningen, rotere med **↻ 90°**, og bekrefte med den grønne **✓ Plasser**-knappen.
- **Skjul meny ved plassering:** Huk av **«Ikke vis automatisk ved plassering»** øverst i inspektøren (eller under *Visning*) for å sette ut mange symboler, dører eller kabler uten avbrudd.

### Symbolstørrelse i trange rom (`50 % – 150 %`)
- Under **Visning → Symbolstørrelse (prosjekt)** (både på PC og i mobilmenyen) kan du justere størrelsen på alle elektriske symboler i prosjektet med glidebryter eller hurtigvalg (`65 % · 80 % · 100 % · 125 %`).
- Kombinert med **800 % zoom** og tynne, skarpe symbolstreker holder selv små bad, tekniske rom og boder seg oversiktlige. *(Sikringsskap beholder alltid fysisk millimeterstørrelse.)*

---

## 4. Bakgrunns-PDF, skalering i meter (`M`) & målebånd (`U`)

### Importere og skalere bakgrunns-PDF / bilde
1. Klikk **Last opp PDF / Bilde** (venstre verktøylinje på PC, eller *PDF* i bunnmenyen på mobil).
2. Velg ønsket **PDF-side** hvis filen har flere sider, og la **«Start 2-punkts skalering etter opplasting»** stå på.
3. Dra målelinjen langs én kjent vegg eller mållinje på tegningen (f.eks. `8,40 m`).
4. Oppgi lengden i meter og velg **«Skaler PDF-underlaget til riktig størrelse (Anbefalt)»**.

Da stemmer rutenett, vegger, romareal (m²), varmekabelberegning, målebånd og målfast `1:50` / `1:100` PDF-utskrift på millimeteren. Nederst til høyre på tegneflaten kan du når som helst **skjule/vise bakgrunnen** (øye-knappen), justere **gjennomsiktighet**, endre **PDF-skala (%)**, starte **Skaler (`M`)** eller låse opp (`🔓`) for å flytte underlaget.

### Målebånd (`U`) – Mål avstander i meter og millimeter
Velg **Målebånd (`U`)** i verktøylinjen for å måle avstander direkte på tegningen (fungerer også på godkjente/låste revisjoner):
- **Dra** mellom to punkter, eller **klikk punkt A og deretter punkt B** (snapper lett til vegghjørner, dører og symboler).
- Viser en oransje målelinje med eksakt lengde i **meter og millimeter**, samt **ΔX**, **ΔY** og **vinkel (°)** i topplinjen.
- Klikk **Nullstill** eller trykk `Esc` for å fjerne målingen.

![Målebånd i bruk over stue med avstand i meter og millimeter](images/05-maalebaand.png)

---

## 5. Vegger (klikk-klikk, piltaster & vinkel), dører/åpninger, vinduer, romsoner & tekst

### Vegger (`W`) – 3 måter å tegne på
Velg **Vegg (`W`)** i venstremenyen. Topplinjen husker forrige **veggtykkelse** i millimeter (`100 / 150 / 200 / 250 mm` eller valgfri verdi) og gir deg tre sømløse tegnemåter:

1. **Dra-og-slipp:** Klikk og dra rett ut med automatisk `0° / 45° / 90°`- og hjørnesnap.
2. **Klikk-klikk (perfekt på både PC og mobil):**
   - Klikk/tapp én gang for å sette **startpunkt** (blå sirkel).
   - På mobil kan du nå **panorere med én finger og zoome med to fingre** uten å miste startpunktet!
   - Klikk/tapp der veggen skal slutte. Slå på **Kjede** hvis du vil at neste vegg skal starte automatisk fra sluttpunktet.
3. **Presis CAD-input (piltaster + lengde + vinkel):**
   - Etter at startpunktet er satt, trykk **`→`** (`0°`), **`↓`** (`90°`), **`←`** (`180°`) eller **`↑`** (`270°`) på tastaturet (eller bruk pilknappene i topplinjen på mobil).
   - Skriv lengden rett på tastaturet uten å klikke i noe felt – f.eks. **`5`**, **`4,2`**, **`5m`**, **`250cm`** eller **`1200mm`** – så strekker forhåndsvisningen seg til eksakt mål.
   - Endre eventuelt **Vinkel (°)** fritt (f.eks. `30°`, `45°`, `135°`, `225°`).
   - Trykk **`Enter`** (eller **✓ Plasser**) – veggen opprettes og fortsetter automatisk fra sluttpunktet slik at du kan tegne et helt rom på sekunder (`→ 5 Enter`, `↓ 4 Enter`, `← 5 Enter`, `↑ 4 Enter`). Trykk **`Esc`** eller **Avslutt** når du er ferdig.

![CAD-veggtegning med retningsknapper, eksakt lengde, vinkel og blå 5,00 m forhåndsvisning](images/04-cad-vegg.png)

- **Redigere eksisterende vegg:** Klikk på en vegg i *Velg* (`V`) og dra i de to **endepunkt-håndtakene** for å justere lengde/vinkel, eller skriv inn eksakt **Lengde (mm)** og **Veggtykkelse (mm)** i høyre inspektør. Skrå veggskjøter rundes automatisk pent sammen.

### Dør / Veggåpning (`D`) & Vindu (`N`)
- Snapper automatisk til vegger, følger veggens vinkel og tilpasser utsparing/karm automatisk til tykke vegger.
- **Dør m/slag vs. Kun åpning (uten dør):** Når **Dør (`D`)** er valgt – eller på en eksisterende dør i inspektøren – kan du velge **Kun åpning (uten dør)** for å lage en ren åpning gjennom en hel vegg uten å måtte tegne to separate vegger.
- Trykk `R` for å rotere / snu slagretning, eller juster eksakt **Bredde (mm)** i inspektøren.

### Romsoner (`B`), tekstnotater (`T`) & Lås bygning (`L`)
- **Romsone (`B`):** Tegn enten **Flerkant / L-form** (klikk hjørne for hjørne langs komplekse rom) eller **Rektangel** (kan også gjøres om til flerkant etterpå med `+` på kanten).
- **Ren romtekst uten boks:** Romnavn, areal (`m²`) og beskrivelse flyter rent uten boks/ramme (med hvit kontur for lesbarhet over PDF-bakgrunn), og kan dras for å flytte romsonen.
- **Automatisk romoppdatering:** Flytter du et symbol inn i et annet rom, oppdateres romnavnet på symbolet automatisk.
- **Tekstnotat (`T`):** Legg inn kommentarer og huskelapper hvor som helst (kan skjules/vises under *Visning*).
- **Lås bygning (`L`):** Låser alle vegger, dører, vinduer og romsoner midlertidig slik at du kan jobbe raskt med elektro uten å flytte på bygget ved et uhell.

---

## 6. Elektrosymboler, snapping, firkantsymboler, flervalg & masseendring

### Symbolbibliotek & veggsnapping
Venstremenyen inneholder søkbare norske elektrosymboler (åpne og skjulte med veggboks):
- **Stikkontakter:** Enkel, dobbel og 3-fas med jord (åpen og skjult).
- **Brytere & styring:** Enpolet, topolet, serievender, vekselvender, kryssvender, dimmer, bevegelsesdetektor (tak og vegg) og termostat (åpen og skjult).
- **Lys, varme & sikkerhet:** Taklampe/lampepunkt, downlight, vegglampe, varmekabel, panelovn og røykdetektor.
- **Fordeling & data:** Sikringsskap/fordeling (med fysiske mål i mm: bredde, dybde, høyde), datapunkt (RJ45) og generelle firkantsymboler.

- **Smart veggsnapping:** Symboler legger seg rent mot ytterkanten av veggen (uansett veggtykkelse), mens skjulte symboler plasserer veggboks-sirkelen inne i veggen. Retningen låses mens du drar langs en vegg, og ved bryterpaneler i høyden stables symbolene ryddig utover. Snap-avstanden kan justeres under *Visning*.
- **Bytt symbol (bevarer revisjonshistorikk):** Klikk **Bytt symbol**-ikonet i inspektøren for å endre f.eks. en enpolet bryter til en dimmer uten å slette punktet – da beholdes ID, kabler, sjekkliste og historikk i revisjonsloggen.

### Generelle firkantsymboler & egne symboler (`+ Eget`)
- **Generelt firkantsymbol (åpen og skjult):** En firkant der du velger egen kode (f.eks. `P1`, `VP`, `EL`) og beskrivelse. Alle symboler med samme kode **arver og synkroniserer** automatisk beskrivelse og El-nr (uavhengig av om de er åpne eller skjulte) og kommer med i symbollisten.
- **Legg til eget symbol (`+ Eget`):** Last opp egen SVG eller PNG, gi det navn og kategori, og bruk det direkte på tegningen (lagres inne i prosjektfilen så det følger med ved deling).

### Flervalg, symmetrisk fordeling & «Merk alle av samme sort»
- **Velg flere (`A`):** Hold `Shift` + klikk/dra en boks på PC, eller bruk **Flere** / **Velg flere** på mobil og PC.
- **Justering & symmetri:** I topplinjen kan du justere på rett linje (**Linje ↔ / ↕**), fordele likt mellom ytterpunkter (**Fordel ↔ / ↕**), eller fordele **symmetrisk i rom** (**Rom ↔ / ↕** med ½ c/c fra vegg og 1 c/c mellom punktene – ideelt for downlights!).
- **Smarte hjelpelinjer:** Viser automatisk senterlinjer i rom og like c/c-avstander mens du drar symboler (hold `Alt` for å skru av midlertidig).
- **Merk alle av samme sort & masseendring:** Når du merker 2 eller flere symboler av samme type, dukker knappen **Merk alle (N)** opp – perfekt for å endre **El-nr**, **kurs**, **montasjehøyde** eller **rom** på alle doble stikkontakter samtidig (på aktiv etasje eller alle etasjer).

---

## 7. Kabling (halogenfri IX/IFLI), kurspekere & flere sikringsskap

### Kabling (`K`)
- Klikk/tapp fra første punkt til neste punkt for å trekke forbindelse (fungerer mellom symboler, sikringsskap, kurspekere og stigepunkter).
- **Halogenfri standard:** Bruker automatisk **`IX 3G2,5 i 16mm K-rør`** for skjult anlegg (stiplet bue) og **`IFLI 3G2,5`** for åpent anlegg (heltrukken 90°-føring), med valgfri kabeltype, bue/rett føring og skjult/synlig kursmerking på kabelen.
- **Sammenkoblet kursendring:** Endrer du kursnummeret på ett punkt, spør appen om du vil oppdatere alle sammenkoblede punkter på samme kurs samtidig (koblinger gjennom sikringsskap ignoreres automatisk).

### Kurspekere (`P`) & flere sikringsskap
- **Kurspeker (`P`):** Viser hvor kursen kommer inn (standard pil-lengde `25`, peker automatisk mot nærmeste sikringsskap eller et skap du velger selv, evt. manuell vinkel). Du kan koble kabler direkte til kurspekeren.
- **Flere sikringsskap (f.eks. Inntaksskap + Hovedfordeling):** Gi hvert skap et eget **Skapnavn** i inspektøren. Symboler som kobles via kurspeker eller skap arver riktig **Fordeling / Skap**, slik at `Inntaksskap · K1` og `Hovedfordeling · K1` holdes helt adskilt i både tegning og kursfortegnelse!

---

## 8. Flere etasjer, kalkerpapir & stigepunkter (`Før opp / Før ned`)

- **Flere etasjer:** Klikk **`+ Ny etasje`** i etasjelinjen. Du kan velge om den nye etasjen skal kopiere **Yttervegger**, **Alle vegger** eller starte **Tom**.
- **Referansepunkt (`O`):** Sett referansepunktet `⊕` i samme hushjørne på alle etasjer, slik at etasjene ligger nøyaktig over hverandre.
- **Kalkerpapir:** Velg en annen etasje i **Kalkerpapir**-menyen for å se den svakt gjennom tegningen du jobber på – genialt for å treffe sjakter, stigepunkter og bærevegger.
- **Kompakt stigepunkt (`E` – Før opp / Før ned):** Tegnes som en kompakt, **hul pil** med liten `S1`-etikett ved siden av (lett å skille fra kurspekere i trange rom). Appen kan automatisk opprette speilet stigepunkt i etasjen over/under og synkronisere posisjonen mellom etasjene.

![2. etasje med Kalkerpapir fra 1. etasje og samkjørt hul stigepil S1](images/07-etasjer-og-kalkerpapir.png)

---

## 9. Varmekabelberegner (C/C & W/m²) & Bolignorm-kontroll (NEK 400-8-823)

### Varmekabelberegner
Når du plasserer eller klikker på et **Varmekabel**-symbol:
- **Arver areal automatisk** fra romsonen den ligger i (kan også overstyres manuelt).
- Legg inn **Hinderareal (m²)** (f.eks. dusj, badekar, innredning), **Effekt (W)** og **Kabellengde (m)**.
- Appen beregner fortløpende **netto oppvarmet areal (m²)**, **C/C-avstand (cm)** og **effekt per m² (W/m²)**, og viser verdien som et kompakt merke rett på plantegningen (samt påminnelse om å legge inn bilder og følge leverandørens dokumentasjon/sjekkliste).

![Merket varmekabel i Bad med varmekabelberegner, Bytt symbol og faner i høyre inspektørpanel](images/06-symbol-og-varmekabel.png)

### Automatisk Bolignorm-kontroll (NEK 400-8-823)
- I høyre **Prosjektstatus**-panel (når ingenting er valgt) kjenner appen automatisk igjen romtypen ut fra romnavnet (f.eks. *Kjellerstue* → Stue, *Soverom 1* → Soverom, *Bad* → Våtrom, *Kjøkken*, *Gang/Entré*).
- Teller automatisk antall uttak (enkel = 1, dobbel = 2) opp mot minstekravet for arealet/romtypen og viser tydelig grønn **✓ OK** eller varsel hvis det mangler uttak.

---

## 10. Kursfortegnelse, symbolliste & produkt-/bestillingsliste

Åpne via **Eksporter → Kursliste (Fortegnelse)** eller **Produkt- / Bestillingsliste** (også tilgjengelig fra Prosjektstatus-panelet):
- **Kursfortegnelse:** Grupperer automatisk per **Sikringsskap → Kursnummer → Rom og utstyr** (f.eks. *Kurs K1 – Stue: 5 × Dobbel stikkontakt, 1 × Enkel stikkontakt*), inkludert kabeltype og sluttkontrollstatus. Kan eksporteres som PDF eller CSV (Excel).
- **Produkt- / Bestillingsliste:** Summerer alle brukte symboler per type og **El-nr** – klar til å brukes som bestillingsliste hos grossist (eksport til PDF/CSV).
- **Symbolliste på tegningen:** Slå på **Symbolliste på tegning** under *Visning* – plasseres automatisk pent nederst til venstre i utskriftsområdet og lister kun opp symbolene (inkludert generelle firkantsymboler og egne symboler) som faktisk er brukt på tegningen.

![Kursfortegnelse med Inntaksskap, Hovedfordeling, rom, utstyr og eksportknapper](images/08-kursliste.png)

---

## 11. Sjekklister, fremdriftsmodus & hurtigavkryssing

- **Prosjektspesifikke sjekklistepunkter:** Standardpunktene ved nytt prosjekt er *Skjultanlegg*, *Tilførsel*, *Komplettering*, *Sluttkontroll* og *Spenningsatt OK*. Du kan legge til, slette, endre navn og farge under **Prosjektinnstillinger (`⚙`) → Sjekklistepunkter**.
- **Fremdriftsmodus:** Åpne **Visning → Fremdriftsmodus** og velg ett punkt (f.eks. *Tilførsel*). Alle fullførte symboler får **grønn ring** og gjenstående får **rød ring**.
- **Hurtigavkryssing:** Slå på **Hurtigavkryssing** i *Visning* – da kan montøren klikke/tappe rett på symbolene i tegningen for å huke dem av med automatisk tidsstempel.

---

## 12. Sluttkontroll & bildedokumentasjon med plasseringskart

Klikk på et symbol og velg fanene **Kontroll** eller **Bilder** i inspektøren:
- **Sluttkontroll:** Registrer status (*Ikke målt / Godkjent / Avvik*) samt måleverdier for **Kontinuitet (Ω)**, **$I_{k2pmin}$ (A)**, **$I_{k3pmax}$ (A)**, **Isolasjon (MΩ)** og **Jordfeilbryter (ms)**. Statusprikk vises direkte på symbolet.
- **Bilder direkte på hvert punkt:** Ta bilde direkte med kameraet (Android/mobil) eller last opp fra galleri/PC for å dokumentere skjultanlegg før lukking, varmekabel før støp, måleinstrument eller ferdig montasje. Bildene komprimeres automatisk og vises med blå teller på symbolet.
- **Bilderapport med plasseringskart:** Under **Eksporter → Bildedokumentasjonsrapport** genereres en ryddig PDF der hvert bilde vises sammen med en **liten plantegningsskisse med rød markering** som viser nøyaktig hvor i bygget bildet er tatt.

---

## 13. Revisjoner, revisjonsskyer (`Δ`), sammenligning (Diff) & tilleggsrapport

1. **Revisjonsskyer (`S`):** Dra en rød bølgete revisjonssky rundt et endret område (med trekantmerke f.eks. `Δ1` og beskrivelse), eller la appen foreslå skyer automatisk basert på endringene.
2. **Lås som godkjent:** Klikk den grønne **Lås som godkjent**-knappen i toppmenyen og fyll inn **Endringsbeskrivelse** (vises automatisk i tittelfeltets revisjonstabell). Hvis du har gjort endringer uten revisjonssky, får du en påminnelse med 1-klikks automatisk generering av skyer.
3. **Opprett ny revisjon:** Låste revisjoner er skrivebeskyttet. Klikk **Ny revisjon** for å klone tegningen til et nytt utkast (`Rev 1.1`, `Rev 1.2` osv.) med bevarte punkt-ID-er (gamle revisjonsskyer ryddes automatisk bort i det nye utkastet).
4. **Sammenlign (Diff) & Tilleggsrapport:** Klikk **Sammenlign** i toppmenyen og velg hvilke to revisjoner du vil sammenligne:
   - **Visuelt på tegningen:** Grønn markering for tillagte punkter, rød stiplet for fjernede og oransje for flyttede/endrede (avstand oppgis i meter), pluss revisjonsskyer.
   - **Automatisk Tilleggsrapport (høyre panel):** Summerer endringer per symboltype (f.eks. `+1 stk Dobbel stikkontakt`) og gir en klikkbar endringslogg som zoomer rett inn på hvert punkt – klar som fakturagrunnlag (kan eksporteres til PDF/CSV).

![Sammenligning mellom Rev 1.0 og Rev 1.1 med grønt tilleggspunkt, rød revisjonssky og automatisk Tilleggsrapport](images/09-revisjon-diff.png)

---

## 14. Utskriftsramme (A0–A4), PDF-tegninger & Komplett dokumentasjon (FDV)

### Utskriftsramme (A0–A4) & målfast PDF-tegning
- Slå på **Utskriftsramme (A0–A4)** under *Visning* for å se nøyaktig hva som kommer med på arket i valgt arkstørrelse (**A4, A3, A2, A1, A0**), retning (*Liggende/Stående*) og målestokk (`1:50`, `1:100`, `1:200` osv.).
- Dra i den blå rammen for å sentrere bygget. Tittelfeltet (med ustrukket firmalogo og revisjonstabell) og symbollisten holder seg ryddig innenfor arkgrensen.
- Under **Eksporter → Eksporter PDF (Tegning)** kan du velge:
  - **Alle etasjer** i én samlet utskrift.
  - **Alle revisjoner** (nyeste revisjon først, eldre historikk bakerst tydelig stemplet *«ERSTATTET AV …»*).
  - Av/på-valg for **Tittelfelt**, **Symbolliste** og **Bakgrunns-PDF**.

### Komplett dokumentasjon (Samlet FDV-PDF)
Under **Eksporter → Samlet dokumentasjon (PDF)…** bygger appen en komplett, profesjonell kunde- og FDV-rapport i én PDF med valgfritt innhold:
- **Forside** (med prosjektdetaljer, firmalogo og valgfritt forsidebilde)
- **Klikkbar innholdsfortegnelse** på egen side (med direkte sidelenker til alle kapitler – kan også velges bort)
- **Plantegninger per etasje**
- **Kursfortegnelse** (per sikringsskap), **Sluttkontroll-protokoll**, **Varmekabelrapport**, **Fremdriftsrapport**, **Revisjons- og endringslogg**, **Utstyrs-/produktliste** og **Bilderapport med byggskisse**.

![Samlet dokumentasjon (FDV / PDF)-dialog med valg av forside, innholdsfortegnelse og alle delrapporter](images/10-komplett-dokumentasjon.png)

---

## 15. Valgfri KI-arbeidsflyt (Eksporter & Importer per etasje)

Ønsker du å bruke din egen valgte KI-modell (f.eks. ChatGPT, Gemini, Claude eller Copilot) for å lage et raskt førsteutkast av vegger, rom, belysning, stikk og brytere fra en innredningstegning?

1. Last opp PDF/bilde på etasjen og kalibrer målestokken (`M`).
2. Åpne **Eksporter → KI-assistent (Eksporter / Importer)…** (eller snarveien i Prosjektstatus).
3. Legg eventuelt inn egne føringer i **Sekundærprompt** under Prosjektinnstillinger, og last ned de to filene (**koordinatbilde** + **oppdragsfil `.json`**) + kopier den ferdige prompten.
4. Last opp filene i din valgte KI og be den returnere oppdatert JSON.
5. Lim inn svaret (eller last opp JSON-filen) under **Importer KI-svar** – appen validerer, reparerer og forhåndsviser endringene før import, låser bygget pent og viser et eget **«Angre KI-import»**-bånd øverst slik at du med ett klikk kan gå helt tilbake hvis du ikke er fornøyd.

---

## 16. Tastatursnarveier (PC), oppdateringer & tips på byggeplass

### Komplett snarveioversikt (PC) – åpne når som helst med `?`

| Kategori | Snarvei | Funksjon |
| :--- | :--- | :--- |
| **Prosjekt & filer** | `Ctrl + O` | Åpne **Prosjektadministrator** (Mine prosjekter & Lokal mappe) |
| | `Ctrl + S` | Lagre direkte til koblet lokal mappe (eller lagre prosjektfil) |
| | `Ctrl + Z` / `Ctrl + Y` | Angre / Gjør om (opptil 60 steg) |
| **Tegneverktøy** | `V` / `H` | Velg (`V`) / Panorer (`H`) |
| | `A` / `Shift + dra` | Velg flere symboler (justering, symmetri & masseendring) |
| | `W` | **Vegg** (dra, klikk-klikk, eller `← ↑ ↓ →` + lengde + `Enter`) |
| | `D` / `N` / `B` | Dør eller ren veggåpning (`D`), Vindu (`N`), Romsone (`B`) |
| | `K` / `P` / `E` | Kabling (`K`), Kurspeker (`P`), Stigepunkt / Før opp (`E`) |
| | `S` / `T` / `U` / `M` | Revisjonssky (`S`), Tekst (`T`), **Målebånd (`U`)**, Skala (`M`) |
| | `O` / `Esc` | Referansepunkt (`O`), Avbryt aktiv tegning / tilbake til Velg (`Esc`) |
| **Redigering** | `R` / `F` | Roter 90° (`R`) / Snu 180° til motsatt side av vegg (`F`) |
| | `Del` / `Backspace` | Slett valgt objekt (eller rediger lengde under CAD-veggtegning) |
| **Visning & zoom** | `Space + dra` / `Scroll` | Midlertidig panorering / zoom mot peker (opptil 800 %) |
| | `+` / `-` / `0` | Zoom inn / Zoom ut / Tilpass hele bygget til skjerm |
| | `G` / `L` / `?` | Rutenett av/på (`G`), Lås bygning (`L`), Snarveioversikt (`?`) |

### Versjonssjekk & oppdateringer
- Under **Prosjektinnstillinger (`⚙`)** ser du gjeldende versjon og kan klikke **Se etter oppdatering** når som helst (kjører også stille ved oppstart når du er på nett og oppdateringskilden er tilgjengelig).

### 5 raske tips på byggeplass
1. **Lås bygningen (`L`)** straks vegger og rom er på plass – da unngår du å flytte vegger ved et uhell når du plasserer symboler på mobil.
2. **Skru ned symbolstørrelsen** til `75–80 %` under *Visning* hvis du jobber med mange små boder, bad eller tekniske rom.
3. **Bruk `Kun åpning (uten dør)`** under Dør-verktøyet for passasjer mellom stue/kjøkken/gang – da slipper du å dele opp vegger manuelt.
4. **Koble Prosjektadministratoren til en OneDrive- eller Dokument-mappe** så prosjektfilene dine alltid er sikret og enkle å finne igjen.
5. **Ta bilder rett på punktet** før lukking av vegger og før støp av varmekabel – så får du komplett bilderapport med plasseringskart ferdig til overlevering med ett klikk!
