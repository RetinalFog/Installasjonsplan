#!/bin/bash
set -euo pipefail

export TMPDIR="${XDG_RUNTIME_DIR}/app/${FLATPAK_ID}"

# Prefer X11/XWayland when DISPLAY is available for smooth hardware-accelerated 2D Canvas on Linux.
# Falls back to native Wayland on Wayland-only sessions, or respects an explicit ELECTRON_OZONE_PLATFORM_HINT.
OZONE_CHOICE="${ELECTRON_OZONE_PLATFORM_HINT:-}"
if [ -z "$OZONE_CHOICE" ]; then
  if [ -n "${DISPLAY:-}" ]; then
    OZONE_CHOICE="x11"
  else
    OZONE_CHOICE="wayland"
  fi
fi

if [ "$OZONE_CHOICE" = "x11" ] || [ "$OZONE_CHOICE" = "wayland" ]; then
  OZONE_FLAG="--ozone-platform=${OZONE_CHOICE}"
else
  OZONE_FLAG="--ozone-platform-hint=${OZONE_CHOICE}"
fi

FEATURES="CanvasOopRasterization,VaapiVideoDecoder"
if [ "$OZONE_CHOICE" = "wayland" ] || [ "$OZONE_CHOICE" = "auto" ]; then
  FEATURES="WaylandWindowDecorations,${FEATURES}"
fi

FLAGS=(
  "${OZONE_FLAG}"
  --ignore-gpu-blocklist
  --enable-gpu-rasterization
  --enable-zero-copy
  --enable-accelerated-2d-canvas
  "--enable-features=${FEATURES}"
)

exec zypak-wrapper /app/installasjonsplan/electron /app/installasjonsplan/app "${FLAGS[@]}" "$@"
