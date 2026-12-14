# Nodia Installasjonsplan (ElektroPlan) – Komplett Brukermanual

> [!NOTE]
> **Siste versjon av appen:** Du kan laste ned både frittstående HTML-fil (PC/Mac/nettleser offline) og Android-app (`.apk`) direkte fra [**forsiden av repoet**](../README.md) eller under [**Utgivelser (Releases)**](https://github.com/RetinalFog/Nodia-Installasjonsplan/releases).

---

## Innholdsfortegnelse

1. [Kom i gang – Nedlasting, demoprosjekt & hurtigstart](#1-kom-i-gang--nedlasting-demoprosjekt--hurtigstart)
2. [Navigasjon på PC og mobil (Zoom, panorering & Tilpass)](#2-navigasjon-på-pc-og-mobil-zoom-panorering--tilpass)
3. [Bakgrunns-PDF & skalering i meter](#3-bakgrunns-pdf--skalering-i-meter)
4. [Vegger, dører, vinduer, romsoner, tekstnotater & lås bygning](#4-vegger-dører-vinduer-romsoner-tekstnotater--lås-bygning)
5. [Elektrosymboler, snapping, generelle symboler, flervalg & masseendring](#5-elektrosymboler-snapping-generelle-symboler-flervalg--masseendring)
6. [Kabling (halogenfri IX/IFLI), kurspekere & flere sikringsskap](#6-kabling-halogenfri-ixifli-kurspekere--flere-sikringsskap)
7. [Flere etasjer, kalkerpapir & etasjeføringer (`Før opp / Før ned`)](#7-flere-etasjer-kalkerpapir--etasjeføringer-før-opp--før-ned)
8. [Varmekabelberegning & Bolignorm-kontroll (NEK 400-8-823)](#8-varmekabelberegning--bolignorm-kontroll-nek-400-8-823)
9. [Kursfortegnelse, symbolliste & produkt-/bestillingsliste](#9-kursfortegnelse-symbolliste--produkt-bestillingsliste)
10. [Sjekklister, fremdriftsmodus & hurtigavkryssing](#10-sjekklister-fremdriftsmodus--hurtigavkryssing)
11. [Sluttkontroll & bildedokumentasjon med byggskisse](#11-sluttkontroll--bildedokumentasjon-med-byggskisse)
12. [Revisjoner, revisjonsskyer (Δ), sammenligning & tilleggsrapport](#12-revisjoner-revisjonsskyer-δ-sammenligning--tilleggsrapport)
13. [Utskriftsramme (A0–A4), PDF-tegningsutskrift & Komplett dokumentasjon (FDV)](#13-utskriftsramme-a0a4-pdf-tegningsutskrift--komplett-dokumentasjon-fdv)
14. [Valgfri KI-arbeidsflyt (Eksporter & Importer per etasje)](#14-valgfri-ki-arbeidsflyt-eksporter--importer-per-etasje)
15. [Lagring, sikkerhetskopi & prosjektfiler (`.elektroplan.json`)](#15-lagring-sikkerhetskopi--prosjektfiler-elektroplanjson)
16. [Tastatursnarveier (PC) & tips på byggeplass](#16-tastatursnarveier-pc--tips-på-byggeplass)

---

## 1. Kom i gang – Nedlasting, demoprosjekt & hurtigstart

**Nodia Installasjonsplan (ElektroPlan)** fungerer både helt offline i nettleseren og som egen Android-app:
- **PC / Mac / Nettleser:** Last ned `Nodia-Installasjonsplan.html` og dobbeltklikk for å åpne i Chrome, Edge, Safari eller Firefox.
- **Android (mobil / nettbrett):** Last ned og installer `Nodia-Installasjonsplan.apk`. Alle eksporterte PDF-er, bilder og prosjektfiler lagres automatisk rett i telefonens **Nedlastinger**-mappe.

### Innebygd demoprosjekt
Når du åpner appen for første gang uten et pågående prosjekt, lastes **«Demoprosjekt – Enebolig Solbakken»** automatisk. Det viser alle hovedfunksjonene på en enkel og oversiktlig måte:
- 2 etasjer (`1. etasje` og `2. etasje`) koblet sammen med stigepunkt `S1`
- 2 skap (**Inntaksskap** og **Hovedfordeling**) som begge har sin egen `K1`
- Skjult og åpen kabling, kurspekere, varmekabel med beregnet C/C og W/m², romsoner og sluttkontroll
- 2 revisjoner (`Rev 1.0 Godkjent` og `Rev 1.1 Utkast` med revisjonssky `Δ1`) slik at du kan teste **Sammenlign (Diff)** med én gang

Du kan når som helst opprette et blankt prosjekt via **Innstillinger (`⚙`) → Nytt tomt prosjekt**, eller hente frem demoprosjektet igjen med **Last eksempel**.

### Oversikt over arbeidsflaten (PC)
- **Toppmeny (øverst):** Prosjektnavn, Angre/Gjør om, Revisjonsvelger, *Lås som godkjent*, *Sammenlign*, *Visning*, *Eksporter / Lister*, Tastatursnarveier (`?`) og *Prosjektinnstillinger* (`⚙`).
- **Etasjelinje:** Bytt etasje (`1. etasje`, `2. etasje`), opprett `+ Ny etasje`, velg *Kalkerpapir* (underlag fra annen etasje) og sett *Referansepunkt*.
- **Venstre verktøylinje:** Alle tegneverktøy med hurtigtastmerker (`V, A, H, W, D, N, B, K, P, E, S, T, M`), PDF/Bilde-import, *Lås bygning (`L`)* og søkbart symbolbibliotek.
- **Tegneflate (midt):** Interaktiv plantegning med rutenett, vegger, romsoner, symboler, kabler, tittelfelt, symbolliste, valgfri utskriftsramme og zoom-linje nederst til venstre (med **⤢ Tilpass** og **Velg flere**).
- **Høyre panel (Prosjektstatus / Inspektør):** Viser fremdrift, sluttkontroll, Bolignorm-status, kursliste og KI-snarvei når ingenting er valgt – og åpner detaljredigering så snart du klikker på et objekt eller merker flere symboler.

![Hovedvisning i ElektroPlan på PC med aktiv A3-utskriftsramme](images/01-oversikt-og-utskriftsramme.png)

### Anbefalt arbeidsflyt for et nytt prosjekt
1. **Sett opp prosjektinfo:** Klikk `⚙` (Prosjektinnstillinger) og legg inn firmanavn, prosjektnavn, prosjektnr, adresse, kunde, tegnet av, firmalogo og eventuelt forsidebilde til FDV-rapporten.
2. **Last opp PDF-tegning eller tegn bygget:** Importer arkitekttegning via *PDF / Bilde* og kalibrer én kjent vegg i meter (`M`), tegn vegger (`W`), dører (`D`), vinduer (`N`) og romsoner (`B`), og lås bygningen (`L`). *(Alternativt kan du bruke [KI-arbeidsflyten](#14-valgfri-ki-arbeidsflyt-eksporter--importer-per-etasje) for et førsteutkast.)*
3. **Plasser symboler og kabler:** Sett ut elektrosymboler (de snapper automatisk til vegg), juster symmetrisk med flervalg, trekk kabler (`K`) og legg inn kurspekere (`P`).
4. **Før sjekkliste, sluttkontroll og bilder:** Huk av fremdrift underveis på byggeplass, legg inn måleverdier og ta bilder direkte på symbolene.
5. **Lås revisjon og eksporter:** Lås `Rev 1.0`, opprett `Rev 1.1` ved tillegg, og eksporter målfast PDF (A0–A4) eller **Komplett dokumentasjon (FDV)**.

---

## 2. Navigasjon på PC og mobil (Zoom, panorering & Tilpass)

| Enhet | Zoom | Panorering (flytte tegningen) | Finne tilbake til bygget |
| --- | --- | --- | --- |
| **PC** | Scroll-hjul mot peker, eller `+` / `-` | `Space` + dra, mellomklikk, høyreklikk, eller dra på tom flate i *Velg* (`V`) | Klikk **⤢ Tilpass** eller trykk `0` |
| **Mobil / nettbrett** | To-finger *pinch-to-zoom* (låst til begge fingre slipper – ingen sidelengs hopp) | To fingre, eller én finger på tom flate (også under symbolplassering!) | Trykk **⤢ Tilpass** nederst til venstre |

![Mobilvisning av ElektroPlan med kompakt toppmeny, etasjelinje, Tilpass-knapp og bunnmeny](images/02-mobilvisning.png)

### Presis symbolplassering og glasspanel på mobil
1. Velg symbol fra **Symboler**-knappen nederst.
2. Panorer fritt til riktig vegg og **trykk** der du vil ha symbolet. En forhåndsvisning vises (ferdig snappet til veggen).
3. Trykk på nytt hvis du vil justere, trykk **↻ 90°** for å rotere, og bekreft med den grønne **✓ Plasser**-knappen.
4. Inspektørpanelet på mobil åpnes som et halvgjennomsiktig glasspanel som dekker omtrent halve skjermen som utgangspunkt (kan utvides ved behov), slik at du hele tiden ser tegningen bak mens du roterer eller justerer symboler.

> [!TIP]
> Skal du sette ut mange symboler, dører eller kabler etter hverandre på mobil? Huk av **«Ikke vis automatisk ved plassering»** helt øverst i inspektørmenyen, så slipper du at menyen åpner seg for hvert nytt punkt.

---

## 3. Bakgrunns-PDF & skalering i meter

Du kan importere **PDF, PNG eller JPG** som bakgrunnstegning per etasje (rendres lokalt i nettleseren, fungerer helt offline).

1. Klikk **PDF / Bilde** (venstre verktøylinje på PC, eller *PDF* nederst på mobil).
2. Velg riktig **PDF-sidenummer** dersom PDF-en har flere sider.
3. La **«Start 2-punkts skalering etter opplasting»** stå avhuket og velg filen.
4. Dra målelinjen langs én kjent, målsatt lengde på tegningen (f.eks. en yttervegg på `8,40 m`).
5. Oppgi lengden i meter og velg **«Skaler PDF-underlaget til riktig størrelse (Anbefalt)»**.

Da skaleres selve PDF-en slik at rutenett, vegger, romareal (m²), Bolignorm-krav, etasjen over/under og `1:100` / `1:50` PDF-eksport får eksakt riktig størrelse i meter. Nederst til høyre på tegneflaten kan du også slå bakgrunnen helt **av/på** (øye-knappen), justere **gjennomsiktighet**, **PDF-skala (%)**, starte **Skaler (`M`)** eller låse opp (`🔓`) for å dra PDF-en på plass.

---

## 4. Vegger, dører, vinduer, romsoner, tekstnotater & lås bygning

### Vegger, dører og vinduer
- **Vegg (`W`):** Klikk og dra for å tegne med automatisk vinkelsnap (`0° / 45° / 90°`) og hjørnesnap. Lengde i meter og vinkel vises mens du tegner.
- **Husker veggtykkelse:** Programmet husker automatisk tykkelsen på den forrige veggen du tegnet eller redigerte, og viser hurtigvalg (`100 / 150 / 200 / 250 mm`) i veggverktøyet.
- **Glatte skrå veggskjøter:** 90°-hjørner tegnes sylskarpt, mens skrå vegger (f.eks. 45°-karnapp) og tilstøtende skjøter rundes rent sammen uten utstikk/hakk.
- **Justere vegger ved å dra i endepunktene:** Klikk på en vegg i *Velg*-modus (`V`). Veggen blir blå med meteretikett og **to hvite/blå endepunkt-håndtak** som du kan dra direkte for å forlenge, forkorte eller vinkle veggen. Eksakt **Lengde (mm)** og **Veggtykkelse (mm)** kan også skrives inn i høyre inspektør.
- **Dør (`D`) og Vindu (`N`):** Snapper automatisk til nærmeste vegg, følger veggens vinkel og tilpasser utsparing/vinduskarm dynamisk til veggtykkelsen (100–300+ mm). Trykk `R` for å rotere / snu slagretning, og angi bredde i millimeter i inspektøren.

![Merket vegg med drabare endepunkter og lengde i meter](images/03-vegg-endepunkter.png)

### Romsoner (`B`) – Rektangel & kompleks geometri (L-form / flerkant)
- Velg **Romsone (`B`)** for å definere rom med navn og beskrivelse (f.eks. *Stue*, *Kjøkken*, *Bad*, *Vaskerom*, *Soverom 1*).
- Velg mellom **Rektangel** (dra ut) eller **Flerkant / L-form** (klikk hjørne for hjørne for komplekse romformer).
- **Automatisk romoppdatering:** Når du plasserer eller flytter et symbol inn i en romsone, oppdateres symbolets romtilhørighet automatisk.
- Romsonene driver automatisk **Bolignorm-kontroll**, **varmekabelareal (m²)**, **kursfortegnelse** og **Rom-symmetri**.

### Tekstnotater (`T`) & Lås bygning (`L`)
- **Tekstnotat (`T`):** Klikk hvor som helst på tegningen for å legge inn en kommentar eller huskelapp (justerbar skriftstørrelse, farge og bakgrunn). Tekstlaget kan slås av og på under *Visning*.
- **Lås bygning (`L`):** Låser alle vegger, dører, vinduer og romsoner midlertidig slik at du ikke flytter eller endrer bygget ved et uhell mens du jobber med elektro. Kan låses opp igjen når som helst med `L` eller låseknappen i venstre verktøylinje.

---

## 5. Elektrosymboler, snapping, generelle symboler, flervalg & masseendring

Standardbiblioteket dekker vanlige norske installasjonssymboler:
- **Stikkontakter:** Enkel/dobbel åpen og skjult, 3-fas stikkontakt, data/tele (`RJ45`).
- **Brytere & lys:** Enpolet, topolet, serie-, veksel- og kryssvender (åpen og skjult), dimmer, trykknapp, taklampe/lampepunkt og downlight.
- **Fordeling & sikkerhet:** Sikringsskap/fordeling, røykdetektor, bevegelsesdetektor (tak og vegg, PIR).
- **Varme:** Termostat (både **åpen** og **skjult med veggboks**), panelovn og varmekabel/gulvvarme.
- **Generelle firkantsymboler:** Både **åpen/tak** og **skjult med veggboks**.

### Veggsnapping på tynne (10 cm) og tykke (20–40 cm) vegger
- **Skjult-symboler (innfelt):** Kun den hvite **veggboks-ringen (`○`)** ligger inne i veggens ytterkant – resten av symbolet stikker helt fritt og godt synlig ut i rommet, også på 30–40 cm tykke yttervegger.
- **Åpne symboler, vegg-PIR & sikringsskap:** Plasseres helt inntil veggens ytterflate uten overlapp inn i veggen.
- **Retningslås:** Symbolet beholder retningen fra når det først snappet, slik at det ikke snur seg tilfeldig mens du drar det langs veggen. Bruk `R` (90°) eller `F` (180°) for å rotere.
- **Snap-avstand:** Justerbar i meter under *Visning → Snap-avstand til vegg* (standard `0,30 m`, eller `0,00 m` for av).

![Veggsnapping på tykk 300 mm vegg – skjult veggboks mot åpen stikkontakt](images/04-tykk-vegg-snapping.png)

### Generelle firkantsymboler (kode, arving & synkronisering)
Trenger du å improvisere et spesialpunkt (f.eks. `P1` = Varmepumpe, `VVB` = Bereder, `EL` = Elbillader)?
- Velg **Generelt symbol (Firkant, åpen/tak)** eller **Generelt symbol (Firkant, skjult)** og skriv inn 1–3 tegn som kode + en forklaring.
- **Automatisk arving & synkronisering på tvers av åpen og skjult:** Når du oppretter et nytt symbol med en kode som allerede finnes (f.eks. `P1`), arver det automatisk forklaring, El-nr, montasjehøyde og notat – **uavhengig av om det plasseres som åpent eller skjult**. Endrer du senere info på én `P1`, oppdateres alle `P1` på alle etasjer samtidig, og de kommer automatisk med i symbollisten.
- Du kan også bytte et generelt symbol mellom **Åpen / tak** og **Skjult (veggboks)** med 1 klikk inne i inspektøren.

### Stabling, sikringsskap-mål, bytt symboltype & egne symboler
- **Stabling utover (bryterpanel i høyden):** Flere brytere/stikk på samme veggpunkt stables automatisk utover fra veggen, eller manuelt via **«Stable nytt symbol utover»** i *Detaljer*.
- **Sikringsskap (mm):** Klikk på sikringsskapet for å gi det et navn (f.eks. *Hovedfordeling* eller *Inntaksskap*) og angi eksakt **Bredde, Dybde og Høyde (mm)** – symbolet i tegningen skalerer fysisk.
- **Bytt symboltype:** Klikk på et symbol (f.eks. en enpolet bryter) og velg **⇄ Bytt symboltype** øverst i *Detaljer* for å endre til f.eks. *Dimmer*. Kabler, rom, kurs, sjekkliste, sluttkontroll og bilder beholdes, og endringen logges i revisjonsloggen (`-1/+1`).
- **Egne symboler:** Klikk **+ Legg til eget symbol** nederst til venstre for å laste opp egne SVG/PNG-symboler.

![Symbol-inspektør med Bytt symboltype og Fremdriftsmodus på tegningen](images/05-symbol-fremdrift-bytt.png)

### Flervalg, symmetrisk plassering & masseendring (`A`)
- **Velg flere symboler:** Klikk **Velg flere (`A`)** (PC og mobil), hold `Shift` og klikk på flere symboler, eller dra en markeringsboks rundt dem.
- **Smarte hjelpelinjer:** Når du drar et symbol, viser grønne/blå hjelpelinjer når det liner opp med nabosymboler eller har lik avstand i meter.
- **Linjejustering & lik c/c-fordeling:** Juster merkede symboler langs Venstre, Midt ↕, Høyre, Topp, Midt ↔ eller Bunn, eller fordel 3+ symboler med eksakt lik c/c-avstand.
- **Rom-symmetri (½ c/c fra vegg, 1 c/c mellom punkt):** Hvis alle merkede symboler ligger i samme romsone, kan du trykke **Rom ↔** eller **Rom ↕** for klassisk elektriker-symmetri (f.eks. downlights i tak).
- **Merk alle av samme sort:** Så snart du har merket **2 eller flere symboler av samme type** (f.eks. 2 doble stikkontakter), dukker knappen **«Merk alle av samme sort (N stk)»** opp både i topp-linjen og i høyre inspektørpanel.
- **Masseendring av El-nr, kurs, rom, høyde & skap:** I høyre panel kan du oppdatere **Varenummer (El-nr)**, kurs, rom, montasjehøyde, tilleggsmerking eller sikringsskap på alle merkede symboler samtidig – og med én avhuking kan du også oppdatere alle symboler av samme type **på tvers av alle etasjer**.

---

## 6. Kabling (halogenfri IX/IFLI), kurspekere & flere sikringsskap

- **Kabling (`K`) – Halogenfri standard (NEK 400:2026):**
  - **Skjult anlegg** tegnes som bøyd stiplet linje med standard kabel **`IX 3G2,5 i 16mm K-rør`**.
  - **Åpent anlegg** tegnes som rettvinklet 90°-linje med standard kabel **`IFLI 3G2,5`**.
  - Merk kabelen for å justere *Buehøyde (m)*, knekk-retning (`HV/VH/HVH/VHV`), kabeltype eller slå på **Vis kursmerking på kabelen** (skjult som standard).
- **Automatisk kursoppdatering på sammenkoblede komponenter:** Endrer du kursnummeret på én komponent (eller én kabel), får du spørsmål om du vil oppdatere kursen på alle sammenkoblede komponenter langs kursen. Tilkoblinger som går via sikringsskap ignoreres automatisk.
- **Kurspeker (`P`):** Klikk ved første punkt der kursen kommer inn (standard lengde 25 px). Pilen peker automatisk mot **nærmeste sikringsskap** – eller du kan velge hvilket sikringsskap den skal peke mot (eller sette vinkel manuelt). Trekk kabel direkte fra kurspekeren til første punkt på kursen.
- **Flere sikringsskap / fordelinger:** Har prosjektet f.eks. både *Inntaksskap* og *Hovedfordeling*, arver symbolene automatisk hvilket skap de tilhører via kurspeker, kabler eller stigepunkt (kan også overstyres manuelt). Da kan hvert skap trygt ha sin egen `K1`, `K2` osv. uten konflikt i kursfortegnelsen.

---

## 7. Flere etasjer, kalkerpapir & etasjeføringer (`Før opp / Før ned`)

- **+ Ny etasje:** Opprett etasje over eller under, med valg for å kopiere yttervegger fra aktiv etasje.
- **Referansepunkt (`O`):** Sett et felles referansepunkt (`⊕ Ref`, f.eks. et ytterhjørne) på hver etasje slik at etasjene alltid liner opp nøyaktig.
- **Kalkerpapir (Underlag):** Velg en annen etasje som halvgjennomsiktig underlag (f.eks. *Underlag: 1. etasje* mens du jobber i *2. etasje*) for å treffe vegger og sjakter eksakt.
- **Etasjeføring / Stigepunkt (`E`):** Plasser `↑ Før opp`, `↓ Før ned` eller `↕ Opp & ned` (`S1, S2…`) med tilhørende kurs og sikringsskap. Med *«Opprett speilet punkt i neste etasje»* lages motstykket automatisk på nøyaktig samme koordinat, følger med ved flytting, arver skaptilhørighet og gir 1-klikk hopp mellom etasjene.

![2. etasje med Kalkerpapir fra 1. etasje og Stigepunkt S1](images/07-etasjer-kalkerpapir-stige.png)

---

## 8. Varmekabelberegning & Bolignorm-kontroll (NEK 400-8-823)

### Varmekabel / Gulvvarme
Når du klikker på et **Varmekabel**-symbol får du en egen beregningsseksjon i *Detaljer*:
- **Automatisk romareal:** Arver automatisk bruttoareal (m²) fra romsonen den ligger i (kan også overstyres manuelt).
- **Hinderareal:** Trekk fra faste hindringer (dusj, badekar, innredning, kjøkkenøy) for å få **netto oppvarmet areal**.
- **Automatisk beregning:** Oppgi **kabellengde (m)** og **effekt (W)** for å få ut **C/C-avstand (cm)**, **effekt per m² (W/m²)** og **teoretisk motstand ($R$ ved 230 V)**. Verdien vises også som merkelapp rett på tegningen (f.eks. `CC 11,1 cm · 106 W/m²`).
- **Dokumentasjonspåminnelse:** Påminnelse om å legge inn bilder før støp og avhukingsboks for leverandørens sjekkliste/garantiskjema.

### Bolignorm-kontroll (NEK 400-8-823)
- ElektroPlan gjenkjenner romtypen automatisk ut fra navnet på hver romsone (f.eks. *Kjellerstue* → Stue, *Soverom 1* → Soverom, *Vaskerom / bod* → Vaskerom).
- Teller alle stikkontakt-uttak i rommet (dobbel = 2 uttak, enkel = 1 uttak) og viser tydelig om hvert rom er **OK** eller hvor mange uttak som mangler – både i *Prosjektstatus*, i rom-inspektøren, i KI-import og som eget kapittel i **Komplett dokumentasjon**.

---

## 9. Kursfortegnelse, symbolliste & produkt-/bestillingsliste

- **Kursfortegnelse (Kursliste):** Åpnes fra *Lister / Eksporter* eller *Prosjektstatus*. Lister alle kurser **gruppert per sikringsskap/fordeling** med automatisk oppsummering av rom og utstyr (f.eks. `K1 · 1. etasje · Stue (stikk), Gang (stikk)`), med filter på sikringsskap og 1-klikk eksport til utskrift/CSV.
- **Symbolliste på tegningen:** Slå på **Symbolliste** under *Visning* (plasseres automatisk til venstre ved utskriftsrammen og kan dras fritt). Lister automatisk alle brukte symboler på etasjen inkludert egendefinerte firkantsymboler.
- **Utstyrs- og produktliste (Bestillingsliste):** Summerer totalt antall av hvert utstyr gruppert per **El-nr** og symboltype, med romplassering og estimert kabelforbruk i meter per kabeltype – klart som bestillingsgrunnlag.

---

## 10. Sjekklister, fremdriftsmodus & hurtigavkryssing

1. Tilpass sjekklistepunktene for prosjektet under **Prosjektinnstillinger (`⚙`) → Sjekklistepunkter** (standard: *Skjultanlegg, Tilførsel, Komplettering, Sluttkontroll, Spenningsatt OK*).
2. Aktiver **Fremdriftsmodus** ved å klikke på et steg i *Prosjektstatus* eller under *Visning*. Utførte punkter får **grønn ring**, gjenstående får **rød ring** (se bilde i kapittel 5).
3. Slå på **Hurtigavkryssing** for å trykke/klikke direkte på symbolene i tegningen på byggeplassen for å huke dem av med automatisk tidsstempel.

---

## 11. Sluttkontroll & bildedokumentasjon med byggskisse

- **Sluttkontroll (`Kontroll`-fanen):** Sett status (*Ikke målt / Godkjent / Avvik*) og registrer **Kontinuitet ($\Omega$)**, **Isolasjon (M$\Omega$)**, **$I_{k2pmin}$ (A)**, **$I_{k3pmax}$ (A)** og **Jordfeilbryter (ms)**.
- **Bilder på symboler (`Bilder`-fanen):**
  - Trykk **Ta bilde** (mobilkamera) eller **Velg bilde(r)** (galleri/PC). Bildene komprimeres automatisk til skarp, plassbesparende JPEG.
  - Merk hvert bilde med kategori (*Ferdig montert, Skjultanlegg / før lukking, Sluttkontroll / måling, Utstyr / merkeskilt, Avvik / merknad*) og beskrivelse.
  - Symboler med bilder får en liten blå antallsmerking i tegningen.
- **Bildedokumentasjonsrapport (`Eksporter → Bildedokumentasjonsrapport`):**
  - Viser hvert bilde sammen med en **automatisk liten byggskisse (plasseringskart)** for riktig etasje med rødt sikte (`#1, #2…`), rom, kurs, El-nr, tidsstempel og sluttkontrollverdier.
  - Filtrer på etasje/kategori og last ned som flersidig **Bilde-PDF (A4)** eller åpne **Utskriftsvisning (HTML)**.

![Bildedokumentasjonsrapport med foto, liten byggskisse og sluttkontrollverdier](images/06-bildedokumentasjon-minikart.png)

---

## 12. Revisjoner, revisjonsskyer (Δ), sammenligning & tilleggsrapport

1. **Lås som godkjent:** Skriv inn endringsbeskrivelse (vises automatisk i tittelfeltets revisjonstabell). Ved endringer siden forrige godkjente revisjon tilbys automatisk generering av **revisjonsskyer (`Δ`)**.
2. **Opprett ny revisjon:** Kloner låst tegning til nytt utkast med bevarte punkt-ID-er og tømmer gamle revisjonsskyer automatisk.
3. **Revisjonsskyer (`S`):** Dra rundt endret område eller klikk **Foreslå skyer**. Endre størrelse med det blå hjørnehåndtaket.
4. **Sammenlign revisjoner (Diff) & Tilleggsrapport:** Velg valgfri **Fra**- og **Til**-versjon i toppmenyen.
   - Viser grønne (`+`), røde (`-`) og oransje (`~`) markeringer i tegningen.
   - Gir komplett **Fakturagrunnlag** per symboltype (inkl. `-1/+1` ved symbolbytte), detaljert endringslogg med flytteavstander i meter (klikk zoomer rett til punktet og bytter etasje), samt eksport til **PDF / Utskrift**, **Excel (CSV)** og **HTML**.

![Sammenligning mellom Rev 1.0 og Rev 1.1 med fakturagrunnlag og endringslogg](images/08-revisjon-diff-tilleggsrapport.png)

---

## 13. Utskriftsramme (A0–A4), PDF-tegningsutskrift & Komplett dokumentasjon (FDV)

### Utskriftsramme, tittelfelt & målfast PDF-tegningsutskrift
- **Arkformat & målestokk:** Velg **A4, A3, A2, A1 eller A0**, **Liggende/Stående** og målestokk i `1:100`-format (`1:20–1:500` eller egen `1:N`) i **Eksporter → Eksporter PDF (Tegning)** eller **Prosjektinnstillinger → Utskrift & PDF**.
- **Synlig og flyttbar utskriftsramme:** Slå på **Utskriftsramme (A0–A4)**. Dra rammen på plass, og bruk **Auto-skala**, **Sentrer** og **Tittelfelt → hjørne**. Tittelfeltet (tradisjonell CAD-stil med proporsjonal firmalogo som aldri strekkes) og symbollisten holdes automatisk innenfor utskriftsgrensen selv når revisjonstabellen vokser.
- **Valgbart innhold i tegningsutskrift:**
  - **Omfang:** *Kun aktiv etasje* eller *Alle etasjer*.
  - **Revisjonshistorikk:** Huk av **«Legg til alle revisjoner (historikk)»** for å få nyeste revisjon først, etterfulgt av eldre revisjoner tydelig merket med rødt stempel **`ERSTATTET AV REV X`**.
  - **Lag på utskrift:** Av/på for **Tittelfelt** (på som standard), **Symbolliste** (på som standard), **Bakgrunns-PDF** og rutenett.
- **PNG & DXF:** Høyoppløselig PNG-eksport og klargjort millimeter-vektoreksport for DXF (AutoCAD).

### Komplett dokumentasjon (Samlet FDV-PDF)
Velg **Eksporter → Komplett dokumentasjon (PDF)** for å sette sammen en ferdig sluttdokumentasjonspakke med valgfrie kapitler:
- **Forside** (med valgfri firmalogo og eget **forsidebilde** opplastet i Prosjektinnstillinger)
- **Klikkbar innholdsfortegnelse** på egen side etter forsiden (med sidetall, klikkbare lenker og PDF-bokmerker – kan velges bort)
- **Plantegninger per etasje** (med valg for bakgrunns-PDF, romsoner, kursnummer, El-nr og tekstnotater)
- **Kursfortegnelse (Kursliste)** gruppert per sikringsskap
- **Sluttkontroll-protokoll** med sammendrag og signaturfelt
- **Varmekabel-dokumentasjon** (areal, C/C, W/m², teoretisk $R$, bilder og leverandørsjekkliste)
- **Fremdriftsrapport (Sjekklister)** samlet og per etasje
- **Bilderapport med plasseringskart**
- **Bolignorm-kontroll (NEK 400-8-823)**
- **Endrings- og revisjonsoversikt**
- **Utstyrs- og produktliste** inkl. estimert kabelforbruk

---

## 14. Valgfri KI-arbeidsflyt (Eksporter & Importer per etasje)

Med **KI-assistenten** (åpnes fra toppmenyen / *Lister & Dokumentasjon*) kan du bruke hvilken som helst ekstern KI-modell (ChatGPT, Claude, Gemini, Copilot osv.) til å hjelpe med grovtegning av én etasje om gangen – uten at du er låst til én leverandør:

### Steg 1 – Eksporter til KI
1. Last opp bakgrunns-PDF og **kalibrer målestokk (`M`)** først (hvis den ikke er kalibrert, viser KI-vinduet et gult tips med hurtigknapp til skala-verktøyet).
2. Velg hva KI-en skal gjøre på etasjen:
   - **På som standard:** *Tegn bygning & lås rom*, *Stikk iht. Bolignorm & innredning*, og *Lys & brytere / dimmere*.
   - **Valgfritt (av som standard):** *Varme & brannvarsling* og *Kursforslag, kurspekere & kabling* (strenge fagregler: korteste kabelrekkefølge, tyngste last først, ingen bryter → stikk/brannvarsler, og kurspeker ved første punkt på hver kurs).
3. Legg gjerne inn egne ønsker i **Sekundærprompt i prosjektdata** (lagres i prosjektet).
4. Last ned de to filene (**1. Koordinatbilde `.png`** + **2. KI-prosjektfil `.json`**), klikk **3. Kopier ferdig prompt**, og lim alt inn i din ønskede KI.

### Steg 2 – Importer trygt tilbake
1. Last opp JSON-filen eller lim inn hele svaret fra KI under fanen **«2. Importer svar fra KI»** og klikk **Analyser & forhåndsvis**.
2. ElektroPlan rydder automatisk opp vegger, snapper dører, vinduer og symboler til riktige veggsider, kobler romsoner, kjører Bolignorm-sjekk og **advarer** ved eventuelle feil (f.eks. manglende vegger/rom, bryter koblet til stikk/brannvarsler eller klyngete kurspekere) med en 1-klikks **«Kopier korrigeringsprompt til KI»**.
3. Velg om svaret skal oppdatere aktivt utkast eller opprette en **ny utkast-revisjon** (klar for Diff). Bakgrunns-PDF, bilder, logo og låste revisjoner berøres aldri.
4. **1-klikks angring:** Er du ikke fornøyd etter import, klikk **«Angre KI-import»** i det blå banneret øverst (eller `Ctrl+Z`) for å gå rett tilbake dit du var før importen.

---

## 15. Lagring, sikkerhetskopi & prosjektfiler (`.elektroplan.json`)

> [!IMPORTANT]
> Endringer autolagres i nettleserens/appens lokale lagring (`localStorage`, ~5 MB per enhet). For viktige prosjekter – og når du vil flytte et prosjekt mellom PC og mobil eller dele med kolleger – bruk alltid **Eksporter → Lagre prosjektfil (`.elektroplan.json`)**.

- Prosjektfilen lagrer **alt** i én fil: etasjer, revisjoner, bakgrunns-PDF-er, symboler, kabler, sjekklister, sluttkontrollverdier, bilder, forsidebilde, sekundær KI-prompt og firmalogo.
- Bruk **Eksporter → Åpne prosjektfil…** (eller *Meny → Åpne fil* på mobil) for å åpne filen igjen.
- Ved full eller blokkert nettleserlagring vises automatisk et varsel øverst med 1-klikk **«Lagre prosjektfil nå»**.

---

## 16. Tastatursnarveier (PC) & tips på byggeplass

Trykk `?` i programmet for å åpne hurtigoversikten når som helst.

| Tast | Funksjon | Tast | Funksjon |
| --- | --- | --- | --- |
| `V` / `Esc` | Velg-verktøy / avbryt | `R` | Roter merket symbol, dør eller peker 90° |
| `A` | Velg flere symboler (juster & fordel) | `F` | Snu merket symbol / åpning 180° |
| `Shift` + klikk/dra | Legg til i flervalg / boksvalg | `Del` / `Backspace` | Slett merket objekt |
| `H` / `Space` + dra | Panorer tegneflate | `Ctrl+Z` / `Ctrl+Y` | Angre / Gjør om |
| `W` | Tegn vegg (husker veggtykkelse) | `0` | Tilpass zoom (vis hele bygget) |
| `D` / `N` | Plasser dør / vindu | `+` / `-` | Zoom inn / Zoom ut |
| `B` | Tegn romsone (rektangel / L-form) | `G` | Vis / skjul rutenett |
| `K` | Kabling / forbindelse (IX / IFLI) | `L` | Lås / lås opp bygning |
| `P` | Plasser kurspeker | `O` | Sett referansepunkt (`⊕`) |
| `E` | Etasjeføring (Før opp / ned) | `T` | Tekstnotat på tegning |
| `S` | Revisjonssky (`Δ`) | `M` | Målestokk / skaler PDF |
| `?` | Vis alle tastatursnarveier | | |

### Raske tips på byggeplass
- **Borte på tegningen?** Klikk **⤢ Tilpass** nederst til venstre (eller `0` på PC).
- **Bytte El-nr på alle doble stikk:** Klikk **Velg flere (`A`)**, merk 2 doble stikk, trykk **Merk alle av samme sort**, skriv inn nytt El-nr og huk av for alle etasjer.
- **Trygg sletting på mobil:** Sletteknappen ligger trygt nederst i *Detaljer*-fanen (aldri ved siden av lukkeknappen `×`), og du har alltid **Angre** (`↶`) øverst.
- **Lås bygningen når du plasserer elektro:** Trykk `L` så slipper du å flytte vegger eller romsoner ved et uhell.
