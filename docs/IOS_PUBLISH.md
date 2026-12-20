# Bygging og publisering av Installasjonsplan for iOS (TestFlight / App Store)

Dette prosjektet er ferdig klargjort for **iOS 15+ (iPhone og iPad)** med **Capacitor 9** og **Swift Package Manager (SPM)** – ingen CocoaPods kreves.

---

## Hva som allerede er ferdig i repoet

- **Xcode-prosjekt (`ios/App/App.xcodeproj`)** med SPM-avhengighet mot `capacitor-swift-pm` (`9.2.0`).
- **App-ikon & oppstartsskjerm:** `AppIcon-512@2x.png` (`1024×1024`, uten alfakanal – klar for App Store Connect) og `Splash.imageset` (`2732×2732`) med den nye `iP`-logoen.
- **Native Swift-bro (`ios/App/App/InstallasjonsplanNativePlugin.swift`)**, registrert via `InstallasjonsplanViewController` i `SceneDelegate.swift`:
  - **Lagre eksporterte filer (`PDF`, `PNG`, `CSV`, `HTML`, `DXF`, `.installasjonsplan.json`)** direkte til valgt mappe via iOS **Filer / iCloud Drive / OneDrive** (`UIDocumentPickerViewController`).
  - **Fast lokal prosjektmappe** via *security-scoped bookmarks* + `NSFileCoordinator` (støtter konfliktvern mot delte mapper i iCloud Drive / OneDrive og atomisk skriving).
- **Tillatelser i `ios/App/App/Info.plist`:**
  - Norske beskrivelser for kamera (`NSCameraUsageDescription`) og bildebibliotek (`NSPhotoLibraryUsageDescription`, `NSPhotoLibraryAddUsageDescription`).
  - Fil-deling (`UIFileSharingEnabled`, `LSSupportsOpeningDocumentsInPlace`).
  - Eksportkryptering (`ITSAppUsesNonExemptEncryption = false`) så TestFlight ikke stopper på krypteringsspørsmål ved opplasting.
- **iOS Safe Area:** `viewport-fit=cover` og `env(safe-area-inset-*)` for Dynamic Island, notch og hjem-indikator i både stående og liggende visning.
- **Personvernerklæring:** Ferdig kortfattet erklæring i [`PRIVACY.md`](../PRIVACY.md) – kan lenkes direkte som *Privacy Policy URL* i App Store Connect / TestFlight: `https://github.com/RetinalFog/Installasjonsplan/blob/main/PRIVACY.md` (ingen datainnsamling / «Data Not Collected»).
- **Versjon:** `MARKETING_VERSION = 1.3.0`, `CURRENT_PROJECT_VERSION = 9`, standard Bundle ID `no.nodia.installasjonsplan` (kan endres ved behov).

---

## Krav på Mac

- **macOS** med **Xcode 15 eller nyere** (anbefalt Xcode 16+)
- **Node.js 20+**
- **Apple Developer-konto** (for TestFlight / App Store-signering)

---

## Steg-for-steg: Bygg og last opp til TestFlight

### 1. Klon repoet og synkroniser webappen inn i iOS-prosjektet

```bash
git clone git@github.com:RetinalFog/Installasjonsplan.git
cd Installasjonsplan
npm install
npm run build
npx cap sync ios
npx cap open ios
```

> **Merk:** `ios/App/App/public` og `capacitor.config.json` er ignorert i Git og opprettes automatisk av `npx cap sync ios`. Kjør derfor alltid `npm run build && npx cap sync ios` etter kodeendringer før du bygger i Xcode.

### 2. Velg Signing Team i Xcode

1. Vent noen sekunder til Xcode er ferdig med å laste ned Swift-pakken (`capacitor-swift-pm`).
2. Klikk på **App** øverst i venstre prosjekttre → velg target **App** → fanen **Signing & Capabilities**.
3. Huk av for **Automatically manage signing** og velg ditt **Team**.
4. Kontroller **Bundle Identifier** (`no.nodia.installasjonsplan`, eller endre til ønsket unik ID i Apple Developer-kontoen).

### 3. Test på iPhone / simulator (valgfritt)

- Velg en tilkoblet iPhone eller iOS Simulator øverst i Xcode og trykk **▶ (Run)**.
- Kontroller raskt:
  - Topplinje, etasjelinje og bunnmeny klarer Dynamic Island / hjem-streken i både portrait og landscape.
  - **Prosjekter → Lokal mappe → Koble til lokal mappe** åpner iOS **Filer**-velgeren og husker mappen etter omstart.
  - **Eksporter → Lagre prosjektfil / PDF / PNG** åpner iOS **Lagre i Filer**-dialogen.
  - **Symbol → Bilder → Ta bilde / Velg bilde** ber om kameratilgang og lagrer bildet på symbolet.

### 4. Lag Archive og last opp til TestFlight

1. Velg destinasjon **Any iOS Device (arm64)** øverst i Xcode.
2. Gå til menyen **Product → Archive**.
3. Når **Organizer**-vinduet åpnes, velg bygget og klikk **Distribute App → App Store Connect → Upload**.
4. Gå til [App Store Connect](https://appstoreconnect.apple.com) → **TestFlight** → legg til interne/eksterne testere når bygget er ferdig prosessert.

---

## Ved senere oppdateringer

1. Hent siste endringer: `git pull`
2. Bygg og synk: `npm install && npm run build && npx cap sync ios`
3. Øk **Build** (`CURRENT_PROJECT_VERSION`) i Xcode dersom versjonsnummeret ikke allerede er økt i repoet, og kjør **Product → Archive** på nytt.
