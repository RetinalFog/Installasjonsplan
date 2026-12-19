import { CustomSymbol, SymbolDefinition } from '../types/project';

function svgToDataUrl(svgBody: string): string {
  const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64">${svgBody}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fullSvg)}`;
}

// Standard Norwegian installation symbols based on IEC 60617 / haBit ElCad Installasjon
const STROKE = '#0f172a';

export const STANDARD_SYMBOLS: SymbolDefinition[] = [
  // --- STIKKONTAKTER (ÅPENT & SKJULT) ---
  {
    id: 'single-socket',
    name: 'Stikkontakt m/jord (åpen, enkel)',
    shortLabel: 'S44017A',
    category: 'Stikkontakter · S44017A',
    defaultHeightCm: 20,
    mountType: 'wall-flush',
    // Left end of stem touches wall at (6, 32); curved opening sticks OUT to the right (+X)
    anchorRatio: { x: 6 / 64, y: 32 / 64 },
    normalAngleDeg: 0,
    dataUrl: svgToDataUrl(`
      <line x1="6" y1="32" x2="29" y2="32" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round"/>
      <line x1="29" y1="17" x2="29" y2="47" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round"/>
      <path d="M 46 19 L 42 19 A 13 13 0 0 0 42 45 L 46 45" fill="none" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round" stroke-linejoin="round"/>
    `),
  },
  {
    id: 'double-socket',
    name: 'Stikkontakt m/jord (åpen, dobbel)',
    shortLabel: 'S44017B',
    category: 'Stikkontakter · S44017B',
    defaultHeightCm: 20,
    mountType: 'wall-flush',
    anchorRatio: { x: 6 / 64, y: 38 / 64 },
    normalAngleDeg: 0,
    dataUrl: svgToDataUrl(`
      <line x1="6" y1="38" x2="29" y2="38" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round"/>
      <line x1="29" y1="23" x2="29" y2="53" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round"/>
      <path d="M 46 25 L 42 25 A 13 13 0 0 0 42 51 L 46 51" fill="none" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="37" y1="19" x2="41" y2="28" stroke="${STROKE}" stroke-width="1.77" stroke-linecap="round"/>
      <text x="38" y="15" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="${STROKE}">2</text>
    `),
  },
  {
    id: 'single-socket-concealed',
    name: 'Stikkontakt m/jord (skjult, enkel)',
    shortLabel: 'S44017A',
    category: 'Stikkontakter (Skjult) · S44017A',
    defaultHeightCm: 20,
    mountType: 'wall-recessed',
    // Veggboks circle center at (10, 32) sits RIGHT INSIDE the wall; curved end sticks OUT to the right (+X)
    anchorRatio: { x: 10 / 64, y: 32 / 64 },
    normalAngleDeg: 0,
    dataUrl: svgToDataUrl(`
      <circle cx="10" cy="32" r="5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.9"/>
      <line x1="15" y1="32" x2="32" y2="32" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round"/>
      <line x1="32" y1="17" x2="32" y2="47" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round"/>
      <path d="M 49 19 L 45 19 A 13 13 0 0 0 45 45 L 49 45" fill="none" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round" stroke-linejoin="round"/>
    `),
  },
  {
    id: 'double-socket-concealed',
    name: 'Stikkontakt m/jord (skjult, dobbel)',
    shortLabel: 'S44017B',
    category: 'Stikkontakter (Skjult) · S44017B',
    defaultHeightCm: 20,
    mountType: 'wall-recessed',
    // Veggboks circle center at (10, 38) sits RIGHT INSIDE the wall
    anchorRatio: { x: 10 / 64, y: 38 / 64 },
    normalAngleDeg: 0,
    dataUrl: svgToDataUrl(`
      <circle cx="10" cy="38" r="5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.9"/>
      <line x1="15" y1="38" x2="32" y2="38" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round"/>
      <line x1="32" y1="23" x2="32" y2="53" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round"/>
      <path d="M 49 25 L 45 25 A 13 13 0 0 0 45 51 L 49 51" fill="none" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="40" y1="19" x2="44" y2="28" stroke="${STROKE}" stroke-width="1.77" stroke-linecap="round"/>
      <text x="41" y="15" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="${STROKE}">2</text>
    `),
  },
  {
    id: 'three-phase-socket',
    name: 'Stikkontakt 3-fas m/jord (skjult)',
    shortLabel: 'S44017C',
    category: 'Stikkontakter (Skjult) · S44017C',
    defaultHeightCm: 100,
    mountType: 'wall-recessed',
    anchorRatio: { x: 9 / 64, y: 32 / 64 },
    normalAngleDeg: 0,
    dataUrl: svgToDataUrl(`
      <circle cx="9" cy="32" r="4.5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.77"/>
      <line x1="13.5" y1="32" x2="36" y2="32" stroke="${STROKE}" stroke-width="1.9" stroke-linecap="round"/>
      <line x1="18" y1="38" x2="22" y2="26" stroke="${STROKE}" stroke-width="1.63" stroke-linecap="round"/>
      <line x1="23.5" y1="38" x2="27.5" y2="26" stroke="${STROKE}" stroke-width="1.63" stroke-linecap="round"/>
      <line x1="29" y1="38" x2="33" y2="26" stroke="${STROKE}" stroke-width="1.63" stroke-linecap="round"/>
      <line x1="36" y1="18" x2="36" y2="46" stroke="${STROKE}" stroke-width="1.9" stroke-linecap="round"/>
      <path d="M 52 20 L 48 20 A 12 12 0 0 0 48 44 L 52 44" fill="none" stroke="${STROKE}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
    `),
  },
  {
    id: 'data-rj45',
    name: 'Tele / Datapunkt (skjult)',
    shortLabel: 'S44020',
    category: 'Data / Telekom · S44020',
    defaultHeightCm: 20,
    mountType: 'wall-recessed',
    anchorRatio: { x: 10 / 64, y: 32 / 64 },
    normalAngleDeg: 0,
    dataUrl: svgToDataUrl(`
      <circle cx="10" cy="32" r="5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.9"/>
      <line x1="15" y1="32" x2="33" y2="32" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round"/>
      <polyline points="50,18 33,18 33,46 50,46" fill="none" stroke="${STROKE}" stroke-width="2.18" stroke-linecap="round" stroke-linejoin="round"/>
    `),
  },

  // --- BRYTERE (SKJULT & ÅPEN) ---
  {
    id: 'single-switch-concealed',
    name: 'Bryter, enpolet (skjult)',
    shortLabel: 'S44001',
    category: 'Brytere (Skjult) · S44001',
    defaultHeightCm: 100,
    mountType: 'wall-recessed',
    // Veggboks ring at bottom (26, 54) sits in wall; switch body sticks UP (-Y -> normalAngleDeg: 270)
    anchorRatio: { x: 26 / 64, y: 54 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <circle cx="26" cy="54" r="4.5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.77"/>
      <circle cx="26" cy="40" r="9.5" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <polyline points="31,31.8 42,12 52,17.5" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
    `),
  },
  {
    id: 'single-switch',
    name: 'Bryter, enpolet (åpen)',
    shortLabel: 'S44001',
    category: 'Brytere · S44001',
    defaultHeightCm: 100,
    mountType: 'wall-flush',
    anchorRatio: { x: 24 / 64, y: 53 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <circle cx="24" cy="43" r="10" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <polyline points="29,34.3 41,13 51,18.5" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
    `),
  },
  {
    id: 'double-pole-switch',
    name: 'Bryter, topolet (skjult)',
    shortLabel: 'S44002',
    category: 'Brytere (Skjult) · S44002',
    defaultHeightCm: 100,
    mountType: 'wall-recessed',
    anchorRatio: { x: 26 / 64, y: 54 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <circle cx="26" cy="54" r="4.5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.77"/>
      <circle cx="26" cy="40" r="9.5" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <polyline points="31,31.8 42,12 52,17.5" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="38.5" y1="18.2" x2="48.5" y2="23.7" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round"/>
    `),
  },
  {
    id: 'series-switch',
    name: 'Serievender / vender 5 (skjult)',
    shortLabel: 'S44005',
    category: 'Brytere (Skjult) · S44005',
    defaultHeightCm: 100,
    mountType: 'wall-recessed',
    anchorRatio: { x: 32 / 64, y: 54 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <circle cx="32" cy="54" r="4.5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.77"/>
      <circle cx="32" cy="40" r="9.5" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <polyline points="27,31.8 18,14 9,19" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="37,31.8 46,14 55,19" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
    `),
  },
  {
    id: 'two-way-switch',
    name: 'Vekselvender / vender 6 (skjult)',
    shortLabel: 'S44006',
    category: 'Brytere (Skjult) · S44006',
    defaultHeightCm: 100,
    mountType: 'wall-recessed',
    anchorRatio: { x: 32 / 64, y: 45 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <circle cx="32" cy="45" r="4.2" fill="#ffffff" stroke="${STROKE}" stroke-width="1.7"/>
      <circle cx="32" cy="31.5" r="9" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <polyline points="36.5,23.5 45,10 53.5,14.8" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="27.5,39.5 19,53 10.5,48.2" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
    `),
  },
  {
    id: 'dimmer',
    name: 'Belysningsregulator / Dimmer (skjult)',
    shortLabel: 'S44011',
    category: 'Brytere (Skjult) · S44011',
    defaultHeightCm: 100,
    mountType: 'wall-recessed',
    anchorRatio: { x: 26 / 64, y: 54 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <circle cx="26" cy="54" r="4.5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.77"/>
      <circle cx="26" cy="40" r="9.5" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <polyline points="31,31.8 42,12 52,17.5" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
      <polygon points="24,20 44,25 24,27" fill="#ffffff" stroke="${STROKE}" stroke-width="1.63" stroke-linejoin="round"/>
    `),
  },
  {
    id: 'push-switch',
    name: 'Trykkknappbryter / Impuls (skjult)',
    shortLabel: 'S44009',
    category: 'Brytere (Skjult) · S44009',
    defaultHeightCm: 100,
    mountType: 'wall-recessed',
    anchorRatio: { x: 26 / 64, y: 54 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <circle cx="26" cy="54" r="4.5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.77"/>
      <circle cx="26" cy="40" r="9.5" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <circle cx="26" cy="40" r="3.8" fill="#ffffff" stroke="${STROKE}" stroke-width="1.56"/>
      <polyline points="31,31.8 42,12 52,17.5" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
    `),
  },

  // --- BELYSNING, FORDELING & SIKKERHET ---
  {
    id: 'ceiling-light',
    name: 'Taklampe / Lampepunkt',
    shortLabel: 'Lampe',
    category: 'Belysning',
    defaultHeightCm: 240,
    mountType: 'ceiling',
    anchorRatio: { x: 0.5, y: 0.5 },
    dataUrl: svgToDataUrl(`
      <circle cx="32" cy="32" r="20" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <line x1="18" y1="18" x2="46" y2="46" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round"/>
      <line x1="46" y1="18" x2="18" y2="46" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round"/>
    `),
  },
  {
    id: 'downlight',
    name: 'Downlight',
    shortLabel: 'DL',
    category: 'Belysning',
    defaultHeightCm: 240,
    mountType: 'ceiling',
    anchorRatio: { x: 0.5, y: 0.5 },
    dataUrl: svgToDataUrl(`
      <circle cx="32" cy="32" r="18" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <circle cx="32" cy="32" r="7" fill="${STROKE}"/>
      <line x1="32" y1="6" x2="32" y2="14" stroke="${STROKE}" stroke-width="1.9" stroke-linecap="round"/>
      <line x1="32" y1="50" x2="32" y2="58" stroke="${STROKE}" stroke-width="1.9" stroke-linecap="round"/>
      <line x1="6" y1="32" x2="14" y2="32" stroke="${STROKE}" stroke-width="1.9" stroke-linecap="round"/>
      <line x1="50" y1="32" x2="58" y2="32" stroke="${STROKE}" stroke-width="1.9" stroke-linecap="round"/>
    `),
  },
  {
    id: 'distribution-board',
    name: 'Sikringsskap / Fordeling',
    shortLabel: 'Fordeling',
    category: 'Fordeling',
    defaultHeightCm: 150,
    mountType: 'board',
    anchorRatio: { x: 0.5, y: 1 },
    normalAngleDeg: 270,
    defaultDimensionsMm: { widthMm: 600, depthMm: 220, heightMm: 1000 },
    dataUrl: svgToDataUrl(`
      <rect x="6" y="15" width="52" height="34" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <polygon points="6,49 58,15 58,49" fill="${STROKE}"/>
    `),
  },
  {
    id: 'smoke-detector',
    name: 'Røykdetektor',
    shortLabel: 'RD',
    category: 'Sikkerhet',
    defaultHeightCm: 240,
    mountType: 'ceiling',
    anchorRatio: { x: 0.5, y: 0.5 },
    dataUrl: svgToDataUrl(`
      <circle cx="32" cy="32" r="20" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <path d="M 22 44 C 19 38, 25 34, 22 28 C 19 23, 24 20, 22 18" fill="none" stroke="${STROKE}" stroke-width="1.77" stroke-linecap="round"/>
      <path d="M 32 45 C 29 39, 35 35, 32 29 C 29 24, 34 21, 32 17" fill="none" stroke="${STROKE}" stroke-width="1.77" stroke-linecap="round"/>
      <path d="M 42 44 C 39 38, 45 34, 42 28 C 39 23, 44 20, 42 18" fill="none" stroke="${STROKE}" stroke-width="1.77" stroke-linecap="round"/>
    `),
  },
  {
    id: 'motion-detector',
    name: 'Bevegelsesdetektor (tak, PIR)',
    shortLabel: 'PIR',
    category: 'Sikkerhet',
    defaultHeightCm: 240,
    mountType: 'ceiling',
    anchorRatio: { x: 0.5, y: 0.5 },
    dataUrl: svgToDataUrl(`
      <circle cx="32" cy="32" r="20" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04"/>
      <path d="M 20 25 A 14 14 0 0 1 44 25" fill="none" stroke="${STROKE}" stroke-width="1.63" stroke-linecap="round"/>
      <path d="M 25 29 A 8 8 0 0 1 39 29" fill="none" stroke="${STROKE}" stroke-width="1.5" stroke-linecap="round"/>
      <text x="32" y="45" text-anchor="middle" font-family="sans-serif" font-size="13.5" font-weight="800" fill="${STROKE}">PIR</text>
    `),
  },
  {
    id: 'motion-detector-wall',
    name: 'Bevegelsesdetektor (vegg, PIR)',
    shortLabel: 'PIR-V',
    category: 'Sikkerhet',
    defaultHeightCm: 220,
    mountType: 'wall-flush',
    anchorRatio: { x: 0.5, y: 52 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <line x1="16" y1="52" x2="48" y2="52" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round"/>
      <path d="M 18 52 A 14 14 0 0 1 46 52 Z" fill="#ffffff" stroke="${STROKE}" stroke-width="1.9" stroke-linejoin="round"/>
      <line x1="32" y1="38" x2="32" y2="14" stroke="${STROKE}" stroke-width="1.63" stroke-linecap="round"/>
      <line x1="25" y1="40" x2="12" y2="20" stroke="${STROKE}" stroke-width="1.63" stroke-linecap="round"/>
      <line x1="39" y1="40" x2="52" y2="20" stroke="${STROKE}" stroke-width="1.63" stroke-linecap="round"/>
      <path d="M 14 23 A 22 22 0 0 1 50 23" fill="none" stroke="${STROKE}" stroke-width="1.5" stroke-dasharray="4 3" stroke-linecap="round"/>
    `),
  },
  {
    id: 'thermostat',
    name: 'Termostat / Varmestyring (åpen)',
    shortLabel: 'Termostat',
    category: 'Varme',
    defaultHeightCm: 140,
    mountType: 'wall-flush',
    anchorRatio: { x: 0.5, y: 52 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <rect x="12" y="12" width="40" height="40" fill="#ffffff" stroke="${STROKE}" stroke-width="2.18"/>
      <ellipse cx="32" cy="32" rx="11.5" ry="16" fill="none" stroke="${STROKE}" stroke-width="2.04"/>
      <line x1="20.5" y1="32" x2="43.5" y2="32" stroke="${STROKE}" stroke-width="2.04"/>
    `),
  },
  {
    id: 'thermostat-concealed',
    name: 'Termostat / Varmestyring (skjult)',
    shortLabel: 'Termostat',
    category: 'Varme (Skjult)',
    defaultHeightCm: 140,
    mountType: 'wall-recessed',
    anchorRatio: { x: 0.5, y: 54 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <circle cx="32" cy="54" r="5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.9"/>
      <line x1="32" y1="49" x2="32" y2="44" stroke="${STROKE}" stroke-width="1.9"/>
      <rect x="13" y="6" width="38" height="38" fill="#ffffff" stroke="${STROKE}" stroke-width="2.18"/>
      <ellipse cx="32" cy="25" rx="10.5" ry="14.5" fill="none" stroke="${STROKE}" stroke-width="1.9"/>
      <line x1="21.5" y1="25" x2="42.5" y2="25" stroke="${STROKE}" stroke-width="1.9"/>
    `),
  },
  {
    id: 'panel-heater',
    name: 'Panelovn / Varmeovn',
    shortLabel: 'Ovn',
    category: 'Varme',
    defaultHeightCm: 20,
    mountType: 'wall-flush',
    anchorRatio: { x: 0.5, y: 56 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <line x1="16" y1="56" x2="16" y2="50" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round"/>
      <line x1="48" y1="56" x2="48" y2="50" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round"/>
      <rect x="6" y="28" width="52" height="22" fill="#ffffff" stroke="${STROKE}" stroke-width="2.04" stroke-linejoin="round"/>
      <line x1="16" y1="28" x2="16" y2="50" stroke="${STROKE}" stroke-width="1.63"/>
      <line x1="26.5" y1="28" x2="26.5" y2="50" stroke="${STROKE}" stroke-width="1.63"/>
      <line x1="37.5" y1="28" x2="37.5" y2="50" stroke="${STROKE}" stroke-width="1.63"/>
      <line x1="48" y1="28" x2="48" y2="50" stroke="${STROKE}" stroke-width="1.63"/>
    `),
  },
  {
    id: 'heating-cable',
    name: 'Varmekabel / Gulvvarme',
    shortLabel: 'VK',
    category: 'Varme',
    defaultHeightCm: 0,
    mountType: 'ceiling',
    anchorRatio: { x: 0.5, y: 0.5 },
    dataUrl: svgToDataUrl(`
      <rect x="8" y="12" width="48" height="40" rx="4" fill="#ffffff" fill-opacity="0.88" stroke="${STROKE}" stroke-width="1.36" stroke-dasharray="4 3"/>
      <path d="M 14 44 L 14 23 A 5 5 0 0 1 24 23 L 24 41 A 5 5 0 0 0 34 41 L 34 23 A 5 5 0 0 1 44 23 L 44 41 A 5 5 0 0 0 50 44" fill="none" stroke="${STROKE}" stroke-width="2.04" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="14" cy="45" r="2.8" fill="${STROKE}"/>
      <circle cx="50" cy="45" r="2.8" fill="${STROKE}"/>
    `),
  },
  {
    id: 'generic-box',
    name: 'Generelt symbol (Firkant, åpen/tak)',
    shortLabel: 'Firkant',
    category: 'Annet / Spesial',
    defaultHeightCm: 150,
    mountType: 'ceiling',
    anchorRatio: { x: 0.5, y: 0.5 },
    dataUrl: svgToDataUrl(`
      <rect x="12" y="12" width="40" height="40" fill="#ffffff" stroke="${STROKE}" stroke-width="2.18"/>
      <text x="32" y="41" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="700" fill="${STROKE}">A</text>
    `),
  },
  {
    id: 'generic-box-concealed',
    name: 'Generelt symbol (Firkant, skjult)',
    shortLabel: 'Firkant',
    category: 'Annet / Spesial',
    defaultHeightCm: 150,
    mountType: 'wall-recessed',
    anchorRatio: { x: 0.5, y: 54 / 64 },
    normalAngleDeg: 270,
    dataUrl: svgToDataUrl(`
      <circle cx="32" cy="54" r="5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.9"/>
      <line x1="32" y1="49" x2="32" y2="44" stroke="${STROKE}" stroke-width="1.9"/>
      <rect x="13" y="6" width="38" height="38" fill="#ffffff" stroke="${STROKE}" stroke-width="2.18"/>
      <text x="32" y="33" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="${STROKE}">A</text>
    `),
  },
];

/**
 * Returnerer true for begge varianter av generelt firkantsymbol (åpen/tak og skjult med veggboks).
 */
export function isGenericBoxSymbol(symbolTypeId?: string | null): boolean {
  return symbolTypeId === 'generic-box' || symbolTypeId === 'generic-box-concealed';
}

/**
 * Bygger dynamisk SVG-dataUrl for generelt firkantsymbol med egendefinert bokstav/kode (1–3 tegn).
 */
export function buildGenericBoxDataUrl(letter?: string, concealed = false): string {
  const clean = (letter || '?').trim().slice(0, 3) || '?';
  const safeText = clean
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  if (concealed) {
    const fontSize = clean.length === 1 ? 23 : clean.length === 2 ? 18 : 14;
    const textY = clean.length === 1 ? 33 : clean.length === 2 ? 31 : 30;
    return svgToDataUrl(`
      <circle cx="32" cy="54" r="5" fill="#ffffff" stroke="${STROKE}" stroke-width="1.9"/>
      <line x1="32" y1="49" x2="32" y2="44" stroke="${STROKE}" stroke-width="1.9"/>
      <rect x="13" y="6" width="38" height="38" fill="#ffffff" stroke="${STROKE}" stroke-width="2.18"/>
      <text x="32" y="${textY}" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" font-weight="700" fill="${STROKE}">${safeText}</text>
    `);
  }
  const fontSize = clean.length === 1 ? 25 : clean.length === 2 ? 20 : 15;
  const textY = clean.length === 1 ? 41 : clean.length === 2 ? 39 : 37;
  return svgToDataUrl(`
    <rect x="12" y="12" width="40" height="40" fill="#ffffff" stroke="${STROKE}" stroke-width="2.18"/>
    <text x="32" y="${textY}" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" font-weight="700" fill="${STROKE}">${safeText}</text>
  `);
}

export function getGenericBoxDisplayInfo(
  metadata?: {
    customLetter?: string;
    customLabel?: string;
  },
  concealed = false
): { letter: string; label: string; groupKey: string } {
  const letter = (metadata?.customLetter || '').trim().slice(0, 3).toUpperCase();
  const customLabel = (metadata?.customLabel || '').trim();
  const displayLetter = letter || '?';
  const baseLabel = customLabel
    ? `${customLabel}`
    : letter
    ? `Generelt symbol (${letter})`
    : 'Generelt symbol (Firkant)';
  const label = concealed ? `${baseLabel} (skjult)` : baseLabel;
  const groupKey = `${concealed ? 'generic-box-concealed' : 'generic-box'}::${displayLetter}::${customLabel.toLowerCase()}`;
  return { letter: displayLetter, label, groupKey };
}

export function getAllSymbols(customSymbols: CustomSymbol[]): SymbolDefinition[] {
  const mappedCustom: SymbolDefinition[] = customSymbols.map((cs) => ({
    id: cs.id,
    name: cs.name,
    shortLabel: cs.name.slice(0, 8),
    category: cs.category || 'Egne symboler',
    dataUrl: cs.dataUrl,
    isCustom: true,
    mountType: 'ceiling',
    anchorRatio: { x: 0.5, y: 0.5 },
  }));
  return [...STANDARD_SYMBOLS, ...mappedCustom];
}

/**
 * Stabile symbol-ID-er over tid:
 * Eksisterende symbol-ID-er i STANDARD_SYMBOLS skal aldri slettes eller omdøpes uten et alias her,
 * slik at eldre prosjektfiler fra tidligere år alltid rendrer 100 % likt i fremtidige versjoner.
 */
export const LEGACY_SYMBOL_TYPE_ALIASES: Record<string, string> = {};

export function findSymbolDefinition(
  symbolTypeId: string,
  customSymbols: CustomSymbol[]
): SymbolDefinition | undefined {
  const canonicalId = LEGACY_SYMBOL_TYPE_ALIASES[symbolTypeId] || symbolTypeId;
  return getAllSymbols(customSymbols).find((s) => s.id === canonicalId);
}
