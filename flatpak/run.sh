#!/bin/bash
set -euo pipefail

export TMPDIR="${XDG_RUNTIME_DIR}/app/${FLATPAK_ID}"

FLAGS=(
  --ozone-platform-hint=auto
  --enable-features=WaylandWindowDecorations,UseOzonePlatform
)

exec zypak-wrapper /app/installasjonsplan/electron /app/installasjonsplan/app "${FLAGS[@]}" "$@"
