# Flatpak-pakking for Installasjonsplan (`io.github.retinalfog.Installasjonsplan`)

Denne mappen inneholder alt som trengs for å bygge og teste **Installasjonsplan** som en frittstående Linux Flatpak-app (basert på `org.freedesktop.Platform//25.08` + `org.electronjs.Electron2.BaseApp//25.08`, Wayland/X11 og XDG Desktop Portal for fil- og mappevalg uten brede filsystemtillatelser).

## Enkleste måte å installere på Linux

Last ned siste **`Installasjonsplan.flatpak`** direkte fra forsiden av repoet eller [GitHub Releases](https://github.com/RetinalFog/Installasjonsplan/releases/latest/download/Installasjonsplan.flatpak) (bygges automatisk sammen med HTML og Android APK ved hver utgivelse), og dobbeltklikk filen eller kjør:

```bash
flatpak install --user Installasjonsplan.flatpak
flatpak run io.github.retinalfog.Installasjonsplan
```

Avinstallere igjen:

```bash
flatpak uninstall --user io.github.retinalfog.Installasjonsplan
```

## Bygge lokalt på Linux (hvis du har `flatpak-builder`)

```bash
npm ci
npm run build
flatpak remote-add --if-not-exists --user flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak install --user -y flathub \
  org.freedesktop.Platform//25.08 \
  org.freedesktop.Sdk//25.08 \
  org.electronjs.Electron2.BaseApp//25.08

flatpak-builder --user --install --force-clean build-dir \
  flatpak/io.github.retinalfog.Installasjonsplan.yml
```

## Neste steg for publisering på Flathub

Når pakken er testet og fungerer som ønsket på Linux:
1. Generer offline npm-kilder med `flatpak-node-generator` (slik at `npm run build` også kan kjøres helt offline i Flathubs byggeserver) og bytt `dist`-kilden til kildekodebygg fra git-tag.
2. Valider manifest og AppStream-metadata med `flatpak-builder-lint`.
3. Åpne en Pull Request mot `flathub/flathub` (`new-pr`-branchen) og verifiser `io.github.retinalfog.Installasjonsplan` mot GitHub-kontoen din.
