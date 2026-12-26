#!/bin/bash
set -euo pipefail

export TMPDIR="${XDG_RUNTIME_DIR}/app/${FLATPAK_ID}"

FLAGS=(
  --ozone-platform-hint=auto
  --ignore-gpu-blocklist
  --enable-gpu-rasterization
  --enable-zero-copy
  --enable-accelerated-2d-canvas
  --enable-features=WaylandWindowDecorations,CanvasOopRasterization,VaapiVideoDecoder
)

exec zypak-wrapper /app/installasjonsplan/electron /app/installasjonsplan/app "${FLAGS[@]}" "$@"
