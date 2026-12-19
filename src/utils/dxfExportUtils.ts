import {
  findSymbolDefinition,
  getGenericBoxDisplayInfo,
  isGenericBoxSymbol,
} from '../data/symbols';
import { FloorPlan } from '../types/project';
import {
  computeConnectionGeometry,
  computeRoomAreaPx2,
  getRoomLabelAnchor,
  getRoomPolygonPoints,
  getSymbolOutwardNormal,
  getWallLineCap,
  isCurvedWall,
  resolveOpeningWallThickness,
  sampleWallPolyline,
} from './geometryUtils';
import type { VectorExportPayload } from './exportUtils';

/**
 * Ren, selvstendig ASCII DXF R12 (AC1009)-skriver i millimeter.
 * Kompatibel med AutoCAD, DDS-CAD, MagiCAD, Revit, ArchiCAD, LibreCAD og QCAD
 * uten server eller eksterne binærfiler – fungerer 100 % offline på PC, Android og iOS.
 */

interface DxfBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function fmt(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = Math.round(val * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Konverterer norsk tekst og spesialtegn til AutoCAD-trygge \U+XXXX-sekvenser
 * slik at æøåÆØÅ, ² og ° vises riktig på tvers av alle CAD-programmer og Windows-kodesider.
 */
function encodeDxfText(raw: string): string {
  const clean = (raw || '').replace(/[\r\n\t]+/g, ' ').trim();
  let out = '';
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (code >= 32 && code <= 126) {
      out += clean[i];
    } else if (code === 0x2013 || code === 0x2014) {
      out += '-';
    } else if (code === 0x00b7) {
      out += ' - ';
    } else if (code <= 0xffff) {
      out += `\\U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
    }
  }
  return out;
}

function sanitizeBlockName(symbolTypeId: string): string {
  const safe = symbolTypeId
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `EL_${safe}`.slice(0, 31);
}

class DxfWriter {
  private lines: string[] = [];
  public bounds: DxfBounds = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };

  pair(code: number, value: string | number): void {
    this.lines.push(String(code), String(value));
  }

  track(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < this.bounds.minX) this.bounds.minX = x;
    if (y < this.bounds.minY) this.bounds.minY = y;
    if (x > this.bounds.maxX) this.bounds.maxX = x;
    if (y > this.bounds.maxY) this.bounds.maxY = y;
  }

  addLine(
    layer: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    ltype?: string,
    trackBounds = true
  ): void {
    if (trackBounds) {
      this.track(x1, y1);
      this.track(x2, y2);
    }
    this.pair(0, 'LINE');
    this.pair(8, layer);
    if (ltype) this.pair(6, ltype);
    this.pair(10, fmt(x1));
    this.pair(20, fmt(y1));
    this.pair(30, 0);
    this.pair(11, fmt(x2));
    this.pair(21, fmt(y2));
    this.pair(31, 0);
  }

  addCircle(
    layer: string,
    cx: number,
    cy: number,
    radius: number,
    ltype?: string,
    trackBounds = true
  ): void {
    if (trackBounds) {
      this.track(cx - radius, cy - radius);
      this.track(cx + radius, cy + radius);
    }
    this.pair(0, 'CIRCLE');
    this.pair(8, layer);
    if (ltype) this.pair(6, ltype);
    this.pair(10, fmt(cx));
    this.pair(20, fmt(cy));
    this.pair(30, 0);
    this.pair(40, fmt(radius));
  }

  addArc(
    layer: string,
    cx: number,
    cy: number,
    radius: number,
    startDeg: number,
    endDeg: number,
    ltype?: string,
    trackBounds = true
  ): void {
    if (trackBounds) {
      this.track(cx - radius, cy - radius);
      this.track(cx + radius, cy + radius);
    }
    const normStart = ((startDeg % 360) + 360) % 360;
    const normEnd = ((endDeg % 360) + 360) % 360;
    this.pair(0, 'ARC');
    this.pair(8, layer);
    if (ltype) this.pair(6, ltype);
    this.pair(10, fmt(cx));
    this.pair(20, fmt(cy));
    this.pair(30, 0);
    this.pair(40, fmt(radius));
    this.pair(50, fmt(normStart));
    this.pair(51, fmt(normEnd));
  }

  addPolyline(
    layer: string,
    points: Array<{ x: number; y: number; bulge?: number }>,
    options?: {
      closed?: boolean;
      width?: number;
      ltype?: string;
      trackBounds?: boolean;
    }
  ): void {
    if (points.length < 2) return;
    const closed = Boolean(options?.closed);
    const width = options?.width ?? 0;
    const trackBounds = options?.trackBounds ?? true;

    this.pair(0, 'POLYLINE');
    this.pair(8, layer);
    if (options?.ltype) this.pair(6, options.ltype);
    this.pair(66, 1);
    this.pair(10, 0);
    this.pair(20, 0);
    this.pair(30, 0);
    this.pair(70, closed ? 1 : 0);
    if (width > 0) {
      this.pair(40, fmt(width));
      this.pair(41, fmt(width));
    }

    for (const pt of points) {
      if (trackBounds) this.track(pt.x, pt.y);
      this.pair(0, 'VERTEX');
      this.pair(8, layer);
      this.pair(10, fmt(pt.x));
      this.pair(20, fmt(pt.y));
      this.pair(30, 0);
      if (width > 0) {
        this.pair(40, fmt(width));
        this.pair(41, fmt(width));
      }
      if (pt.bulge && Math.abs(pt.bulge) > 1e-6) {
        this.pair(42, fmt(pt.bulge));
      }
    }

    this.pair(0, 'SEQEND');
    this.pair(8, layer);
  }

  /**
   * Tegner en fylt sirkel (AutoCAD DONUT med innerdiameter = 0) som glatt avrundet
   * endekappe for skrå/buede vegger slik at hjørner alltid lukkes helt uten hakk.
   */
  addFilledDot(layer: string, cx: number, cy: number, diameter: number): void {
    if (diameter <= 1) return;
    const r = diameter / 4;
    const w = diameter / 2;
    this.track(cx - diameter / 2, cy - diameter / 2);
    this.track(cx + diameter / 2, cy + diameter / 2);
    this.addPolyline(
      layer,
      [
        { x: cx - r, y: cy, bulge: 1 },
        { x: cx + r, y: cy, bulge: 1 },
      ],
      { closed: true, width: w, trackBounds: false }
    );
  }

  addText(
    layer: string,
    x: number,
    y: number,
    height: number,
    text: string,
    options?: {
      rotationDeg?: number;
      centered?: boolean;
      trackBounds?: boolean;
    }
  ): void {
    const encoded = encodeDxfText(text);
    if (!encoded) return;
    const trackBounds = options?.trackBounds ?? true;
    if (trackBounds) {
      this.track(x, y);
      this.track(x + encoded.length * height * 0.6, y + height);
    }
    this.pair(0, 'TEXT');
    this.pair(8, layer);
    this.pair(7, 'STANDARD');
    this.pair(10, fmt(x));
    this.pair(20, fmt(y));
    this.pair(30, 0);
    this.pair(40, fmt(Math.max(20, height)));
    this.pair(1, encoded);
    if (options?.rotationDeg) {
      const rot = ((options.rotationDeg % 360) + 360) % 360;
      this.pair(50, fmt(rot));
    }
    if (options?.centered) {
      this.pair(72, 1); // center horizontal
      this.pair(73, 2); // middle vertical
      this.pair(11, fmt(x));
      this.pair(21, fmt(y));
      this.pair(31, 0);
    }
  }

  addInsert(
    layer: string,
    blockName: string,
    x: number,
    y: number,
    scale: number,
    rotationDeg: number
  ): void {
    this.track(x - 160 * scale, y - 160 * scale);
    this.track(x + 160 * scale, y + 160 * scale);
    const rot = ((rotationDeg % 360) + 360) % 360;
    this.pair(0, 'INSERT');
    this.pair(8, layer);
    this.pair(2, blockName);
    this.pair(10, fmt(x));
    this.pair(20, fmt(y));
    this.pair(30, 0);
    this.pair(41, fmt(scale));
    this.pair(42, fmt(scale));
    this.pair(43, fmt(scale));
    this.pair(50, fmt(rot));
  }

  build(): string {
    return this.lines.join('\r\n') + '\r\n';
  }
}

/**
 * Tegner gjenkjennelig norsk CAD-vektorgeometri for én symboltype i BLOCK-koordinater (mm).
 * (0, 0) er eksakt ankerpunkt (samme som snapSymbolToWall / anchorRatio på lerretet):
 * - 'wall-flush' (åpent): (0, 0) ligger på veggens ytterkant; hele symbolet stikker UT i rommet (+X eller +Y).
 * - 'wall-recessed' (skjult): (0, 0) er senter i veggboks-ringen (~45 mm innenfor veggkant);
 *   KUN selve boks-ringen (r=42 mm) ligger i veggen, mens resten av symbolet stikker helt fritt UT i rommet.
 * - 'ceiling': (0, 0) er senter av symbolet.
 */
function writeSymbolBlockGeometry(w: DxfWriter, symbolTypeId: string, fallbackShortLabel: string): void {
  const L = '0'; // Block-geometri på lag 0 arver farge/lag fra INSERT-entiteten (EL_SYMBOLER)

  switch (symbolTypeId) {
    // --- STIKKONTAKTER (normalAngleDeg = 0 -> stikker ut mot +X) ---
    case 'single-socket':
    case 'double-socket': {
      // Åpent stikk: (0,0) er veggflaten -> hele symbolet i +X (0 .. +210 mm)
      w.addLine(L, 0, 0, 105, 0, undefined, false);
      // Jordingsstrek
      w.addLine(L, 105, -85, 105, 85, undefined, false);
      // Halvsirkel-gaffel mot +X
      w.addArc(L, 180, 0, 75, 90, 270, undefined, false);
      if (symbolTypeId === 'double-socket') {
        w.addText(L, 195, 95, 70, '2', { centered: true, trackBounds: false });
      }
      return;
    }

    case 'single-socket-concealed':
    case 'double-socket-concealed':
    case 'three-phase-socket': {
      // Skjult stikk: kun veggboks-ringen (0,0, r=42) ligger i veggen; jordingsstrek og gaffel helt fritt i rommet (+X)
      w.addCircle(L, 0, 0, 42, undefined, false);
      w.addLine(L, 42, 0, 130, 0, undefined, false);
      w.addLine(L, 130, -85, 130, 85, undefined, false);
      w.addArc(L, 205, 0, 75, 90, 270, undefined, false);
      if (symbolTypeId === 'double-socket-concealed') {
        w.addText(L, 215, 95, 70, '2', { centered: true, trackBounds: false });
      } else if (symbolTypeId === 'three-phase-socket') {
        w.addText(L, 225, 95, 68, '3~', { centered: true, trackBounds: false });
      }
      return;
    }

    // --- DATA / RJ45 (skjult, normalAngleDeg = 0 -> stikker ut mot +X) ---
    case 'data-rj45': {
      w.addCircle(L, 0, 0, 42, undefined, false);
      w.addLine(L, 42, 0, 95, 0, undefined, false);
      w.addPolyline(
        L,
        [
          { x: 95, y: -75 },
          { x: 255, y: 0 },
          { x: 95, y: 75 },
        ],
        { closed: true, trackBounds: false }
      );
      w.addText(L, 150, 0, 52, 'D', { centered: true, trackBounds: false });
      return;
    }

    // --- ÅPEN BRYTER (wall-flush, normalAngleDeg = 270 -> stikker ut mot +Y) ---
    case 'single-switch': {
      w.addCircle(L, 0, 55, 55, undefined, false);
      w.addLine(L, 35, 98, 125, 220, undefined, false);
      w.addLine(L, 125, 220, 165, 185, undefined, false);
      return;
    }

    // --- SKJULTE BRYTERE & DIMMER (wall-recessed, normalAngleDeg = 270 -> boks i vegg ved (0,0), bryter stikker ut mot +Y) ---
    case 'single-switch-concealed':
    case 'double-pole-switch':
    case 'series-switch':
    case 'two-way-switch':
    case 'dimmer':
    case 'push-switch': {
      // Veggboks-ring i veggen ved (0,0)
      w.addCircle(L, 0, 0, 42, undefined, false);
      // Kort hals ut fra vegg til brytersirkel helt fritt i rommet (+Y)
      w.addLine(L, 0, 42, 0, 75, undefined, false);
      w.addCircle(L, 0, 125, 50, undefined, false);

      if (symbolTypeId === 'push-switch') {
        w.addCircle(L, 0, 125, 20, undefined, false);
      } else {
        // Hovedarm opp mot høyre (+X, +Y)
        w.addLine(L, 32, 164, 118, 275, undefined, false);
        w.addLine(L, 118, 275, 158, 240, undefined, false);
        if (symbolTypeId === 'double-pole-switch') {
          w.addLine(L, 88, 236, 128, 202, undefined, false);
        } else if (symbolTypeId === 'series-switch') {
          w.addLine(L, -32, 164, -118, 275, undefined, false);
          w.addLine(L, -118, 275, -158, 240, undefined, false);
        } else if (symbolTypeId === 'two-way-switch') {
          w.addLine(L, -32, 164, -108, 260, undefined, false);
          w.addLine(L, -108, 260, -70, 290, undefined, false);
        } else if (symbolTypeId === 'dimmer') {
          w.addText(L, 0, 290, 58, 'DIM', { centered: true, trackBounds: false });
        }
      }
      return;
    }

    // --- TAKLAMPE / LAMPEPUNKT (sentrert i tak) ---
    case 'ceiling-light': {
      w.addCircle(L, 0, 0, 110, undefined, false);
      w.addLine(L, -78, -78, 78, 78, undefined, false);
      w.addLine(L, -78, 78, 78, -78, undefined, false);
      return;
    }

    // --- DOWNLIGHT (sentrert i tak) ---
    case 'downlight': {
      w.addCircle(L, 0, 0, 105, undefined, false);
      w.addCircle(L, 0, 0, 65, undefined, false);
      w.addLine(L, -46, -46, 46, 46, undefined, false);
      w.addLine(L, -46, 46, 46, -46, undefined, false);
      return;
    }

    // --- RØYKDETEKTOR (sentrert i tak) ---
    case 'smoke-detector': {
      w.addCircle(L, 0, 0, 110, undefined, false);
      w.addLine(L, -110, 0, -145, 0, undefined, false);
      w.addLine(L, 110, 0, 145, 0, undefined, false);
      w.addLine(L, 0, -110, 0, -145, undefined, false);
      w.addLine(L, 0, 110, 0, 145, undefined, false);
      w.addText(L, 0, 0, 85, 'S', { centered: true, trackBounds: false });
      return;
    }

    // --- BEVEGELSESDETEKTOR (TAK / VEGG) ---
    case 'motion-detector': {
      w.addCircle(L, 0, 0, 110, undefined, false);
      w.addText(L, 0, 0, 62, 'PIR', { centered: true, trackBounds: false });
      return;
    }

    case 'motion-detector-wall': {
      // Åpen veggmontert (wall-flush): base på y = 0, kuppel helt i +Y
      w.addLine(L, -105, 0, 105, 0, undefined, false);
      w.addArc(L, 0, 0, 105, 0, 180, undefined, false);
      w.addText(L, 0, 48, 50, 'PIR', { centered: true, trackBounds: false });
      return;
    }

    // --- TERMOSTAT (ÅPEN / SKJULT, normalAngleDeg = 270 -> +Y) ---
    case 'thermostat': {
      // wall-flush: helt utenfor veggen (y = 0 .. +185)
      w.addPolyline(
        L,
        [
          { x: -92, y: 0 },
          { x: 92, y: 0 },
          { x: 92, y: 184 },
          { x: -92, y: 184 },
        ],
        { closed: true, trackBounds: false }
      );
      w.addCircle(L, 0, 92, 56, undefined, false);
      w.addLine(L, -56, 92, 56, 92, undefined, false);
      return;
    }

    case 'thermostat-concealed': {
      // wall-recessed: boks-ring i vegg ved (0,0), firkant helt utenfor veggen (y = +60 .. +244)
      w.addCircle(L, 0, 0, 42, undefined, false);
      w.addLine(L, 0, 42, 0, 60, undefined, false);
      w.addPolyline(
        L,
        [
          { x: -92, y: 60 },
          { x: 92, y: 60 },
          { x: 92, y: 244 },
          { x: -92, y: 244 },
        ],
        { closed: true, trackBounds: false }
      );
      w.addCircle(L, 0, 152, 56, undefined, false);
      w.addLine(L, -56, 152, 56, 152, undefined, false);
      return;
    }

    // --- PANELOVN (wall-flush, normalAngleDeg = 270 -> helt i +Y) ---
    case 'panel-heater': {
      w.addLine(L, -140, 0, -140, 22, undefined, false);
      w.addLine(L, 140, 0, 140, 22, undefined, false);
      w.addPolyline(
        L,
        [
          { x: -210, y: 22 },
          { x: 210, y: 22 },
          { x: 210, y: 128 },
          { x: -210, y: 128 },
        ],
        { closed: true, trackBounds: false }
      );
      w.addLine(L, -170, 75, 170, 75, undefined, false);
      w.addLine(L, -120, 22, -120, 128, undefined, false);
      w.addLine(L, 0, 22, 0, 128, undefined, false);
      w.addLine(L, 120, 22, 120, 128, undefined, false);
      return;
    }

    // --- VARMEKABEL (sentrert på gulv) ---
    case 'heating-cable': {
      w.addPolyline(
        L,
        [
          { x: -130, y: -110 },
          { x: -130, y: 110 },
          { x: -45, y: 110 },
          { x: -45, y: -110 },
          { x: 45, y: -110 },
          { x: 45, y: 110 },
          { x: 130, y: 110 },
          { x: 130, y: -110 },
        ],
        { closed: false, trackBounds: false }
      );
      return;
    }

    // --- GENERELT FIRKANTSYMBOL (ÅPEN sentrert / SKJULT wall-recessed) ---
    case 'generic-box': {
      w.addPolyline(
        L,
        [
          { x: -92, y: -92 },
          { x: 92, y: -92 },
          { x: 92, y: 92 },
          { x: -92, y: 92 },
        ],
        { closed: true, trackBounds: false }
      );
      return;
    }

    case 'generic-box-concealed': {
      w.addCircle(L, 0, 0, 42, undefined, false);
      w.addLine(L, 0, 42, 0, 60, undefined, false);
      w.addPolyline(
        L,
        [
          { x: -92, y: 60 },
          { x: 92, y: 60 },
          { x: 92, y: 244 },
          { x: -92, y: 244 },
        ],
        { closed: true, trackBounds: false }
      );
      return;
    }

    // --- SIKRINGSSKAP (fallback-blokk: bakkant på y = 0, skap helt i +Y) ---
    case 'distribution-board': {
      w.addPolyline(
        L,
        [
          { x: -250, y: 0 },
          { x: 250, y: 0 },
          { x: 250, y: 200 },
          { x: -250, y: 200 },
        ],
        { closed: true, trackBounds: false }
      );
      w.addLine(L, -250, 0, 250, 200, undefined, false);
      return;
    }

    // --- EGNE OPPLASTEDE / UKJENTE SYMBOLER ---
    default: {
      w.addPolyline(
        L,
        [
          { x: -95, y: -95 },
          { x: 95, y: -95 },
          { x: 95, y: 95 },
          { x: -95, y: 95 },
        ],
        { closed: true, trackBounds: false }
      );
      if (fallbackShortLabel) {
        w.addText(L, 0, 0, 55, fallbackShortLabel.slice(0, 6), {
          centered: true,
          trackBounds: false,
        });
      }
      return;
    }
  }
}

function writeEntitiesSection(
  w: DxfWriter,
  payload: VectorExportPayload,
  usedBlockIds: Set<string>
): { entityCount: number } {
  const floor: FloorPlan = payload.floor;
  const ppm = payload.pixelsPerMeter || 80;
  const mmPerPx = 1000 / ppm;
  const originX = floor.originPoint?.x || 0;
  const originY = floor.originPoint?.y || 0;
  const symbolScale = payload.settings.symbolScale ?? 1;

  // Konverterer fra lerret (px, Y nedover) til CAD (mm, Y oppover) relativt til etasjens referansepunkt
  const toX = (px: number) => (px - originX) * mmPerPx;
  const toY = (py: number) => -(py - originY) * mmPerPx;

  let entityCount = 0;

  // 1. ROMSONER (0_ROM + romnavn/m² på EL_TEKST)
  for (const room of floor.rooms || []) {
    const rawPts = getRoomPolygonPoints(room);
    if (rawPts.length >= 6) {
      const cadPts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < rawPts.length; i += 2) {
        cadPts.push({ x: toX(rawPts[i]), y: toY(rawPts[i + 1]) });
      }
      w.addPolyline('0_ROM', cadPts, { closed: true, ltype: 'DASHED' });
      entityCount += 1;
    }
    const anchor = getRoomLabelAnchor(room);
    const areaM2 = (computeRoomAreaPx2(room) / (ppm * ppm)).toFixed(1).replace('.', ',');
    w.addText('EL_TEKST', toX(anchor.x), toY(anchor.y), 140, `${room.name} (${areaM2} m²)`, {
      centered: true,
    });
    entityCount += 1;
  }

  // 2. VEGGER (0_VEGGER – eksakt veggtykkelse i mm + lukkede hjørner med square/round endekapper)
  for (const wall of floor.walls) {
    const thickMm = Math.max(40, wall.thickness * mmPerPx);
    const halfT = thickMm / 2;
    const cap = getWallLineCap(wall, floor.walls);

    if (isCurvedWall(wall)) {
      const sampled = sampleWallPolyline(wall, 28);
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < sampled.length; i += 2) {
        pts.push({ x: toX(sampled[i]), y: toY(sampled[i + 1]) });
      }
      w.addPolyline('0_VEGGER', pts, { closed: false, width: thickMm });
      if (pts.length >= 2) {
        w.addFilledDot('0_VEGGER', pts[0].x, pts[0].y, thickMm);
        w.addFilledDot('0_VEGGER', pts[pts.length - 1].x, pts[pts.length - 1].y, thickMm);
      }
    } else {
      let x1 = toX(wall.points[0]);
      let y1 = toY(wall.points[1]);
      let x2 = toX(wall.points[2]);
      let y2 = toY(wall.points[3]);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);

      if (cap === 'square' && len > 1) {
        // Forleng begge ender med halve veggtykkelsen (tilsvarende lineCap='square') så 90°-hjørner lukkes skarpt uten hakk
        const ux = dx / len;
        const uy = dy / len;
        x1 -= ux * halfT;
        y1 -= uy * halfT;
        x2 += ux * halfT;
        y2 += uy * halfT;
        w.addPolyline(
          '0_VEGGER',
          [
            { x: x1, y: y1 },
            { x: x2, y: y2 },
          ],
          { closed: false, width: thickMm }
        );
      } else {
        w.addPolyline(
          '0_VEGGER',
          [
            { x: x1, y: y1 },
            { x: x2, y: y2 },
          ],
          { closed: false, width: thickMm }
        );
        w.addFilledDot('0_VEGGER', x1, y1, thickMm);
        w.addFilledDot('0_VEGGER', x2, y2, thickMm);
      }
    }
    entityCount += 1;
  }

  // 3. DØRER OG VINDUER (0_APNINGER)
  for (const op of floor.openings) {
    const cx = toX(op.x);
    const cy = toY(op.y);
    const wMm = op.width * mmPerPx;
    const halfW = wMm / 2;
    const wallT = resolveOpeningWallThickness(op, floor.walls, 10) * mmPerPx;
    const halfT = wallT / 2;
    const cadRotDeg = -op.rotation;
    const rad = (cadRotDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const local = (lx: number, ly: number) => ({
      x: cx + lx * cos - ly * sin,
      y: cy + lx * sin + ly * cos,
    });

    if (op.type === 'door') {
      // Dørkarmer på begge sider
      const j1a = local(-halfW, -halfT);
      const j1b = local(-halfW, halfT);
      const j2a = local(halfW, -halfT);
      const j2b = local(halfW, halfT);
      w.addLine('0_APNINGER', j1a.x, j1a.y, j1b.x, j1b.y);
      w.addLine('0_APNINGER', j2a.x, j2a.y, j2b.x, j2b.y);
      if (!op.noDoor) {
        // Dørblad + 90° svingbue (i lerretet peker dørblad mot -Y = +Y i CAD)
        const hinge = local(-halfW, 0);
        const leafEnd = local(-halfW, wMm);
        w.addLine('0_APNINGER', hinge.x, hinge.y, leafEnd.x, leafEnd.y);
        w.addArc('0_APNINGER', hinge.x, hinge.y, wMm, cadRotDeg, cadRotDeg + 90, 'DASHED');
      }
      entityCount += 1;
    } else {
      // Vindu: karmrektangel + glasslinje
      const p1 = local(-halfW, -halfT);
      const p2 = local(halfW, -halfT);
      const p3 = local(halfW, halfT);
      const p4 = local(-halfW, halfT);
      w.addPolyline('0_APNINGER', [p1, p2, p3, p4], { closed: true });
      const g1 = local(-halfW, 0);
      const g2 = local(halfW, 0);
      w.addLine('0_APNINGER', g1.x, g1.y, g2.x, g2.y);
      entityCount += 1;
    }
  }

  // 4. KABLER / FORBINDELSER (EL_KABLER)
  const nodePos = new Map<string, { x: number; y: number }>();
  for (const s of floor.symbols) nodePos.set(s.id, { x: s.x, y: s.y });
  for (const p of floor.circuitPointers) nodePos.set(p.id, { x: p.x, y: p.y });
  for (const r of floor.risers) nodePos.set(r.id, { x: r.x, y: r.y });

  for (const conn of floor.connections) {
    const a = nodePos.get(conn.fromSymbolId);
    const b = nodePos.get(conn.toSymbolId);
    if (!a || !b) continue;
    const geom = computeConnectionGeometry(a, b, conn);
    const pts: Array<{ x: number; y: number }> = [];
    if (geom.orthoPoints && geom.orthoPoints.length >= 4) {
      for (let i = 0; i < geom.orthoPoints.length; i += 2) {
        pts.push({ x: toX(geom.orthoPoints[i]), y: toY(geom.orthoPoints[i + 1]) });
      }
    } else {
      // Kvadratisk Bézier-bue (samme matematikk som computeConnectionGeometry)
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const offset = conn.curveOffset ?? Math.min(55, Math.max(24, dist * 0.22));
      const cx = mx + (-dy / dist) * offset;
      const cy = my + (dx / dist) * offset;
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        const px = u * u * a.x + 2 * u * t * cx + t * t * b.x;
        const py = u * u * a.y + 2 * u * t * cy + t * t * b.y;
        pts.push({ x: toX(px), y: toY(py) });
      }
    }
    const ltype = conn.installationType === 'concealed' ? 'DASHED' : 'CONTINUOUS';
    w.addPolyline('EL_KABLER', pts, { closed: false, ltype });
    if (conn.circuit?.trim()) {
      w.addText('EL_TEKST', toX(geom.labelX), toY(geom.labelY) + 70, 95, conn.circuit.trim(), {
        centered: true,
      });
    }
    entityCount += 1;
  }

  // 5. KURSPEKERE (EL_KABLER + EL_TEKST)
  for (const ptr of floor.circuitPointers) {
    const sx = toX(ptr.x);
    const sy = toY(ptr.y);
    const lenMm = Math.max(200, (ptr.length || 26) * mmPerPx);
    const cadAngleRad = (-ptr.angleDeg * Math.PI) / 180;
    const ex = sx + Math.cos(cadAngleRad) * lenMm;
    const ey = sy + Math.sin(cadAngleRad) * lenMm;
    w.addLine('EL_KABLER', sx, sy, ex, ey);

    // Pilspiss
    const headLen = 110;
    const headAngle = (26 * Math.PI) / 180;
    const h1x = ex - Math.cos(cadAngleRad - headAngle) * headLen;
    const h1y = ey - Math.sin(cadAngleRad - headAngle) * headLen;
    const h2x = ex - Math.cos(cadAngleRad + headAngle) * headLen;
    const h2y = ey - Math.sin(cadAngleRad + headAngle) * headLen;
    w.addPolyline(
      'EL_KABLER',
      [
        { x: ex, y: ey },
        { x: h1x, y: h1y },
        { x: h2x, y: h2y },
      ],
      { closed: true }
    );
    if (ptr.circuit?.trim()) {
      w.addText(
        'EL_TEKST',
        ex + Math.cos(cadAngleRad) * 120,
        ey + Math.sin(cadAngleRad) * 120,
        110,
        ptr.circuit.trim(),
        { centered: true }
      );
    }
    entityCount += 1;
  }

  // 6. STIGEPUNKTER / ETASJEFØRING (EL_SYMBOLER + EL_TEKST)
  for (const riser of floor.risers) {
    const rx = toX(riser.x);
    const ry = toY(riser.y);
    const dir = riser.direction === 'down' ? -1 : 1;
    if (riser.direction === 'both') {
      w.addPolyline(
        'EL_SYMBOLER',
        [
          { x: rx, y: ry + 150 },
          { x: rx + 70, y: ry + 60 },
          { x: rx + 30, y: ry + 60 },
          { x: rx + 30, y: ry - 60 },
          { x: rx + 70, y: ry - 60 },
          { x: rx, y: ry - 150 },
          { x: rx - 70, y: ry - 60 },
          { x: rx - 30, y: ry - 60 },
          { x: rx - 30, y: ry + 60 },
          { x: rx - 70, y: ry + 60 },
        ],
        { closed: true }
      );
    } else {
      w.addPolyline(
        'EL_SYMBOLER',
        [
          { x: rx, y: ry + 140 * dir },
          { x: rx + 80, y: ry + 30 * dir },
          { x: rx + 32, y: ry + 30 * dir },
          { x: rx + 32, y: ry - 125 * dir },
          { x: rx - 32, y: ry - 125 * dir },
          { x: rx - 32, y: ry + 30 * dir },
          { x: rx - 80, y: ry + 30 * dir },
        ],
        { closed: true }
      );
    }
    const rLabel = (riser.label || '').trim();
    if (rLabel) {
      w.addText('EL_TEKST', rx + 115, ry - 40, 105, rLabel);
    }
    entityCount += 1;
  }

  // 7. ELEKTROSYMBOLER (EL_SYMBOLER + merking på EL_TEKST)
  for (const sym of floor.symbols) {
    const sx = toX(sym.x);
    const sy = toY(sym.y);
    const cadRot = -sym.rotation;
    const def = findSymbolDefinition(sym.symbolTypeId, payload.customSymbols);
    const mountType = def?.mountType || 'ceiling';
    // Symbolets utover-normal inn i rommet i CAD-koordinater (Y-flippet!)
    const { nx: canvasNx, ny: canvasNy } = getSymbolOutwardNormal(sym.rotation, def);
    const cadNx = canvasNx;
    const cadNy = -canvasNy;

    if (sym.symbolTypeId === 'distribution-board') {
      const dims = sym.metadata.dimensionsMm ||
        def?.defaultDimensionsMm || { widthMm: 600, depthMm: 220, heightMm: 1000 };
      const halfW = (dims.widthMm || 600) / 2;
      const depth = dims.depthMm || 220;
      const rad = (cadRot * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const local = (lx: number, ly: number) => ({
        x: sx + lx * cos - ly * sin,
        y: sy + lx * sin + ly * cos,
      });
      // Bakkant av skapet ligger på vegglinjen (y = 0) og hele skapet stikker UT i rommet (+Y = 0..depth)
      const p1 = local(-halfW, 0);
      const p2 = local(halfW, 0);
      const p3 = local(halfW, depth);
      const p4 = local(-halfW, depth);
      w.addPolyline('EL_SYMBOLER', [p1, p2, p3, p4], { closed: true });
      w.addLine('EL_SYMBOLER', p1.x, p1.y, p3.x, p3.y);
      const boardLabel = sym.metadata.boardName?.trim() || 'Sikringsskap';
      // Plasser skapnavnet på romsiden (ut langs normalen) så det aldri havner inne i veggen
      w.addText(
        'EL_TEKST',
        sx + cadNx * (depth + 110),
        sy + cadNy * (depth + 110),
        115,
        boardLabel,
        { centered: true }
      );
      entityCount += 1;
      continue;
    }

    const blockName = sanitizeBlockName(sym.symbolTypeId);
    usedBlockIds.add(sym.symbolTypeId);
    const finalScale = Math.max(0.4, (sym.scale || 1) * symbolScale);
    w.addInsert('EL_SYMBOLER', blockName, sx, sy, finalScale, cadRot);

    // Generelt firkantsymbol: tegn bokstaven (f.eks. P1) sentrert inne i selve firkanten
    if (isGenericBoxSymbol(sym.symbolTypeId)) {
      const info = getGenericBoxDisplayInfo(sym.metadata);
      const boxCenterOffset =
        sym.symbolTypeId === 'generic-box-concealed' ? 152 * finalScale : 0;
      w.addText(
        'EL_TEKST',
        sx + cadNx * boxCenterOffset,
        sy + cadNy * boxCenterOffset,
        85 * finalScale,
        info.letter,
        { centered: true }
      );
    }

    // Kurs- og tilleggsmerking – alltid plassert fritt ut på romsiden (langs normalen) for veggsymboler
    const badgeParts: string[] = [];
    if (sym.metadata.circuit?.trim()) badgeParts.push(sym.metadata.circuit.trim());
    if (sym.metadata.changeTag?.trim()) badgeParts.push(sym.metadata.changeTag.trim());
    if (badgeParts.length > 0) {
      const badgeText = badgeParts.join(' · ');
      let labelX = sx;
      let labelY = sy - 175 * finalScale;
      if (mountType === 'wall-recessed' || mountType === 'wall-flush') {
        const baseReach =
          sym.symbolTypeId === 'panel-heater'
            ? 200
            : sym.symbolTypeId.includes('switch') || sym.symbolTypeId === 'dimmer'
            ? 340
            : 315;
        // Gi litt ekstra luft ut i rommet når merkingen er bred (f.eks. "K1 - Tillegg 1") og peker sidelengs
        const extraHorizClearance =
          Math.abs(cadNx) > 0.5 && badgeText.length > 4
            ? Math.min(360, (badgeText.length - 3) * 32)
            : 0;
        const reachMm = baseReach * finalScale + extraHorizClearance;
        labelX = sx + cadNx * reachMm;
        labelY = sy + cadNy * reachMm;
      }
      w.addText('EL_TEKST', labelX, labelY, 95, badgeText, {
        centered: true,
      });
    }
    entityCount += 1;
  }

  // 8. TEKSTNOTATER (EL_TEKST)
  for (const note of floor.textNotes || []) {
    const nx = toX(note.x);
    const ny = toY(note.y);
    const hMm = Math.max(80, (note.fontSize || 13) * mmPerPx * 0.9);
    const lines = (note.text || '').split('\n');
    lines.forEach((line, idx) => {
      if (!line.trim()) return;
      w.addText('EL_TEKST', nx, ny - idx * hMm * 1.45, hMm, line, {
        rotationDeg: -(note.rotation || 0),
      });
    });
    entityCount += 1;
  }

  // 9. REVISJONSSKYER (EL_REVISJON – ekte bølget AutoCAD REVCLOUD med utovervendte buer + revisjonstrekant)
  for (const cloud of floor.revisionClouds || []) {
    const left = Math.min(toX(cloud.x), toX(cloud.x + cloud.width));
    const right = Math.max(toX(cloud.x), toX(cloud.x + cloud.width));
    const bottom = Math.min(toY(cloud.y), toY(cloud.y + cloud.height));
    const top = Math.max(toY(cloud.y), toY(cloud.y + cloud.height));
    const wMm = Math.max(120, right - left);
    const hMm = Math.max(120, top - bottom);

    // Velg naturlig bue-steglengde (~220–420 mm) tilpasset skyens størrelse
    const targetChord = Math.max(180, Math.min(380, Math.min(wMm, hMm) / 3));
    const nx = Math.max(2, Math.round(wMm / targetChord));
    const ny = Math.max(2, Math.round(hMm / targetChord));
    // Med klokka i CAD (Y-oppover): venstre side av hvert segment er UTOVER -> negativ bulge (-0.52 ≈ 110° bue)
    const bulge = -0.52;
    const cloudPts: Array<{ x: number; y: number; bulge: number }> = [];

    // Toppkant: venstre -> høyre
    for (let i = 0; i < nx; i++) {
      cloudPts.push({ x: left + (wMm * i) / nx, y: top, bulge });
    }
    // Høyrekant: topp -> bunn
    for (let i = 0; i < ny; i++) {
      cloudPts.push({ x: right, y: top - (hMm * i) / ny, bulge });
    }
    // Bunnkant: høyre -> venstre
    for (let i = 0; i < nx; i++) {
      cloudPts.push({ x: right - (wMm * i) / nx, y: bottom, bulge });
    }
    // Venstrekant: bunn -> topp
    for (let i = 0; i < ny; i++) {
      cloudPts.push({ x: left, y: bottom + (hMm * i) / ny, bulge });
    }

    w.addPolyline('EL_REVISJON', cloudPts, {
      closed: true,
      width: 24,
      ltype: 'CONTINUOUS',
    });

    if (cloud.label?.trim()) {
      // Tegn klassisk rød revisjonstrekant med revisjonsnummer inni (unngår manglende Δ-tegn i CAD txt.shx)
      const cleanLabel = cloud.label.trim().replace(/^Δ\s*/i, '');
      const triCx = left + 160;
      const triBaseY = top + 115;
      const triH = 210;
      const triHalfW = 135;
      w.addPolyline(
        'EL_REVISJON',
        [
          { x: triCx, y: triBaseY + triH },
          { x: triCx + triHalfW, y: triBaseY },
          { x: triCx - triHalfW, y: triBaseY },
        ],
        { closed: true, width: 18, ltype: 'CONTINUOUS' }
      );
      w.addText('EL_REVISJON', triCx, triBaseY + 72, 90, cleanLabel || cloud.label.trim(), {
        centered: true,
      });
    }
    entityCount += 1;
  }

  return { entityCount };
}

/**
 * Genererer en komplett, gyldig ASCII DXF R12 (AC1009)-fil i millimeter med
 * HEADER, TABLES (LTYPE, LAYER, STYLE), BLOCKS (elektrosymboler) og ENTITIES.
 */
export function buildDxfDocument(payload: VectorExportPayload): {
  dxfContent: string;
  entityCount: number;
  blockCount: number;
  layerCount: number;
} {
  // Pass 1: bygg ENTITIES for å samle brukte symbolblokker og eksakte EXTMIN/EXTMAX
  const entitiesWriter = new DxfWriter();
  const usedBlockIds = new Set<string>();
  const { entityCount } = writeEntitiesSection(entitiesWriter, payload, usedBlockIds);

  const hasBounds = Number.isFinite(entitiesWriter.bounds.minX);
  const extMinX = hasBounds ? entitiesWriter.bounds.minX - 500 : 0;
  const extMinY = hasBounds ? entitiesWriter.bounds.minY - 500 : 0;
  const extMaxX = hasBounds ? entitiesWriter.bounds.maxX + 500 : 10000;
  const extMaxY = hasBounds ? entitiesWriter.bounds.maxY + 500 : 10000;

  const doc = new DxfWriter();

  // --- HEADER ---
  doc.pair(0, 'SECTION');
  doc.pair(2, 'HEADER');
  doc.pair(9, '$ACADVER');
  doc.pair(1, 'AC1009');
  doc.pair(9, '$MEASUREMENT');
  doc.pair(70, 1); // 1 = Metrisk
  doc.pair(9, '$INSUNITS');
  doc.pair(70, 4); // 4 = Millimeter
  doc.pair(9, '$LTSCALE');
  doc.pair(40, '1');
  doc.pair(9, '$EXTMIN');
  doc.pair(10, fmt(extMinX));
  doc.pair(20, fmt(extMinY));
  doc.pair(30, 0);
  doc.pair(9, '$EXTMAX');
  doc.pair(10, fmt(extMaxX));
  doc.pair(20, fmt(extMaxY));
  doc.pair(30, 0);
  doc.pair(0, 'ENDSEC');

  // --- TABLES (LTYPE, LAYER, STYLE) ---
  const layers: Array<{ name: string; color: number; ltype: string }> = [
    { name: '0', color: 7, ltype: 'CONTINUOUS' },
    { name: '0_VEGGER', color: 7, ltype: 'CONTINUOUS' },
    { name: '0_APNINGER', color: 4, ltype: 'CONTINUOUS' },
    { name: '0_ROM', color: 8, ltype: 'DASHED' },
    { name: 'EL_SYMBOLER', color: 5, ltype: 'CONTINUOUS' },
    { name: 'EL_KABLER', color: 5, ltype: 'CONTINUOUS' },
    { name: 'EL_TEKST', color: 7, ltype: 'CONTINUOUS' },
    { name: 'EL_REVISJON', color: 1, ltype: 'CONTINUOUS' },
  ];

  doc.pair(0, 'SECTION');
  doc.pair(2, 'TABLES');

  // LTYPE table
  doc.pair(0, 'TABLE');
  doc.pair(2, 'LTYPE');
  doc.pair(70, 2);

  doc.pair(0, 'LTYPE');
  doc.pair(2, 'CONTINUOUS');
  doc.pair(70, 0);
  doc.pair(3, 'Solid line');
  doc.pair(72, 65);
  doc.pair(73, 0);
  doc.pair(40, '0');

  doc.pair(0, 'LTYPE');
  doc.pair(2, 'DASHED');
  doc.pair(70, 0);
  doc.pair(3, 'Dashed __ __ __');
  doc.pair(72, 65);
  doc.pair(73, 2);
  doc.pair(40, '200');
  doc.pair(49, '120');
  doc.pair(49, '-80');

  doc.pair(0, 'ENDTAB');

  // LAYER table
  doc.pair(0, 'TABLE');
  doc.pair(2, 'LAYER');
  doc.pair(70, layers.length);
  for (const lay of layers) {
    doc.pair(0, 'LAYER');
    doc.pair(2, lay.name);
    doc.pair(70, 0);
    doc.pair(62, lay.color);
    doc.pair(6, lay.ltype);
  }
  doc.pair(0, 'ENDTAB');

  // STYLE table
  doc.pair(0, 'TABLE');
  doc.pair(2, 'STYLE');
  doc.pair(70, 1);
  doc.pair(0, 'STYLE');
  doc.pair(2, 'STANDARD');
  doc.pair(70, 0);
  doc.pair(40, '0');
  doc.pair(41, '1');
  doc.pair(50, '0');
  doc.pair(71, 0);
  doc.pair(42, '100');
  doc.pair(3, 'txt');
  doc.pair(4, '');
  doc.pair(0, 'ENDTAB');

  doc.pair(0, 'ENDSEC');

  // --- BLOCKS ---
  doc.pair(0, 'SECTION');
  doc.pair(2, 'BLOCKS');
  for (const symId of usedBlockIds) {
    const def = findSymbolDefinition(symId, payload.customSymbols);
    const blockName = sanitizeBlockName(symId);
    doc.pair(0, 'BLOCK');
    doc.pair(8, '0');
    doc.pair(2, blockName);
    doc.pair(70, 0);
    doc.pair(10, 0);
    doc.pair(20, 0);
    doc.pair(30, 0);
    doc.pair(3, blockName);
    doc.pair(1, '');
    writeSymbolBlockGeometry(doc, symId, def?.shortLabel || symId);
    doc.pair(0, 'ENDBLK');
    doc.pair(8, '0');
  }
  doc.pair(0, 'ENDSEC');

  // --- ENTITIES ---
  doc.pair(0, 'SECTION');
  doc.pair(2, 'ENTITIES');
  const dxfContent =
    doc.build() +
    entitiesWriter.build() +
    ['0', 'ENDSEC', '0', 'EOF', ''].join('\r\n');

  return {
    dxfContent,
    entityCount,
    blockCount: usedBlockIds.size,
    layerCount: layers.length,
  };
}
