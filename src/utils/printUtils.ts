import {
  DEFAULT_PRINT_SETTINGS,
  FloorPlan,
  PaperOrientation,
  PaperSize,
  PrintSettings,
  ProjectSettings,
} from '../types/project';
import { isCurvedWall, sampleWallPolyline } from './geometryUtils';

export interface PaperDimensionMm {
  shortMm: number;
  longMm: number;
  label: string;
}

export const PAPER_SIZES_MM: Record<PaperSize, PaperDimensionMm> = {
  A4: { shortMm: 210, longMm: 297, label: 'A4 (210 × 297 mm)' },
  A3: { shortMm: 297, longMm: 420, label: 'A3 (297 × 420 mm)' },
  A2: { shortMm: 420, longMm: 594, label: 'A2 (420 × 594 mm)' },
  A1: { shortMm: 594, longMm: 841, label: 'A1 (594 × 841 mm)' },
  A0: { shortMm: 841, longMm: 1189, label: 'A0 (841 × 1189 mm)' },
};

export const PAPER_SIZE_ORDER: PaperSize[] = ['A4', 'A3', 'A2', 'A1', 'A0'];

export const STANDARD_SCALES: number[] = [20, 25, 50, 75, 100, 150, 200, 250, 500];

export const TITLE_BLOCK_WIDTH = 440;

/**
 * Eksakt høyde på tittelfeltet (i piksler) ut fra antall godkjente revisjoner i revisjonstabellen.
 * Brukes som én felles sannhetskilde for rendering, plassering i hjørne og grensekontroll.
 */
export function computeTitleBlockHeight(approvedRevisionCount: number): number {
  const headerHeight = 104;
  const revTableHeaderHeight = 20;
  const revRowHeight = 18;
  const revTableRows = Math.max(1, approvedRevisionCount);
  const revSectionHeight = revTableHeaderHeight + revTableRows * revRowHeight + 6;
  return headerHeight + revSectionHeight;
}

export function resolvePrintSettings(settings: ProjectSettings): PrintSettings {
  return {
    ...DEFAULT_PRINT_SETTINGS,
    ...(settings.printSettings || {}),
  };
}

export function getPaperSizeMm(
  paperSize: PaperSize,
  orientation: PaperOrientation
): { widthMm: number; heightMm: number } {
  const dim = PAPER_SIZES_MM[paperSize] || PAPER_SIZES_MM.A3;
  return orientation === 'landscape'
    ? { widthMm: dim.longMm, heightMm: dim.shortMm }
    : { widthMm: dim.shortMm, heightMm: dim.longMm };
}

export function formatScaleLabel(scaleDenominator: number): string {
  const clean = Math.max(1, Math.round(scaleDenominator));
  return `1:${clean}`;
}

export interface PrintFrameMetrics {
  paperWidthMm: number;
  paperHeightMm: number;
  marginMm: number;
  innerWidthMm: number;
  innerHeightMm: number;
  /** Physical area covered by full paper in meters */
  paperWidthM: number;
  paperHeightM: number;
  /** Physical area covered by printable inner area in meters */
  innerWidthM: number;
  innerHeightM: number;
  /** World pixels for full sheet */
  outerWidthPx: number;
  outerHeightPx: number;
  /** Margin thickness in world pixels */
  marginPx: number;
  /** World pixels for inner printable area */
  innerWidthPx: number;
  innerHeightPx: number;
  /** Top-left world coordinate of outer paper frame */
  x: number;
  y: number;
  /** Top-left world coordinate of inner printable area */
  innerX: number;
  innerY: number;
  pixelsPerMeter: number;
  scaleDenominator: number;
  paperSize: PaperSize;
  orientation: PaperOrientation;
}

export interface ContentBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  hasContent: boolean;
}

/**
 * Beregner yttergrenser for alt tegningsinnhold i en etasje (vegger, åpninger, symboler, pekere, stige, evt. bakgrunn og tittelfelt).
 */
export function getFloorContentBounds(
  floor: FloorPlan,
  options?: {
    includeTitleBlock?: boolean;
    includeBackground?: boolean;
    approvedRevisionCount?: number;
  }
): ContentBounds {
  const includeTitleBlock = options?.includeTitleBlock ?? true;
  const includeBackground = options?.includeBackground ?? true;
  const titleBlockH = computeTitleBlockHeight(options?.approvedRevisionCount ?? 0);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number, pad = 0) => {
    if (x - pad < minX) minX = x - pad;
    if (y - pad < minY) minY = y - pad;
    if (x + pad > maxX) maxX = x + pad;
    if (y + pad > maxY) maxY = y + pad;
  };

  if (includeBackground && floor.background?.dataUrl && floor.background.width > 0) {
    const bx = floor.background.x || 0;
    const by = floor.background.y || 0;
    include(bx, by, 0);
    include(bx + floor.background.width, by + floor.background.height, 0);
  }

  for (const w of floor.walls) {
    if (isCurvedWall(w)) {
      const pts = sampleWallPolyline(w, 16);
      for (let i = 0; i < pts.length; i += 2) {
        include(pts[i], pts[i + 1], w.thickness);
      }
    } else {
      include(w.points[0], w.points[1], w.thickness);
      include(w.points[2], w.points[3], w.thickness);
    }
  }
  for (const o of floor.openings) {
    include(o.x, o.y, o.width / 2);
  }
  for (const s of floor.symbols) {
    include(s.x, s.y, 30);
  }
  for (const p of floor.circuitPointers) {
    include(p.x, p.y, p.length + 20);
  }
  for (const r of floor.risers) {
    include(r.x, r.y, 28);
  }
  for (const c of floor.revisionClouds) {
    include(c.x, c.y, 12);
    include(c.x + c.width, c.y + c.height, 12);
  }
  for (const tn of floor.textNotes || []) {
    const estW = Math.max(40, (tn.text.split('\n')[0]?.length || 6) * tn.fontSize * 0.6);
    const estH = Math.max(20, tn.text.split('\n').length * tn.fontSize * 1.3);
    include(tn.x, tn.y, 6);
    include(tn.x + estW, tn.y + estH, 6);
  }

  if (includeTitleBlock && floor.titleBlockPosition) {
    include(floor.titleBlockPosition.x, floor.titleBlockPosition.y, 0);
    include(
      floor.titleBlockPosition.x + TITLE_BLOCK_WIDTH,
      floor.titleBlockPosition.y + titleBlockH,
      0
    );
  }

  if (!Number.isFinite(minX)) {
    return {
      minX: 120,
      minY: 100,
      maxX: 980,
      maxY: 740,
      width: 860,
      height: 640,
      hasContent: false,
    };
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    hasContent: true,
  };
}

/**
 * Beregner eksakte mål og plassering for utskriftsrammen (A0–A4) i tegningens pikselkoordinater,
 * basert på pixelsPerMeter og målestokk (f.eks. 1:50 eller 1:100).
 */
export function computePrintFrameMetrics(
  floor: FloorPlan,
  printSettings: PrintSettings,
  pixelsPerMeter: number,
  showTitleBlock = true
): PrintFrameMetrics {
  const safePpm = Math.max(5, pixelsPerMeter || 80);
  const scaleDenominator = Math.max(1, printSettings.scaleDenominator || 100);
  const { widthMm: paperWidthMm, heightMm: paperHeightMm } = getPaperSizeMm(
    printSettings.paperSize,
    printSettings.orientation
  );
  const marginMm = Math.max(0, Math.min(35, printSettings.marginMm ?? 10));
  const innerWidthMm = Math.max(20, paperWidthMm - marginMm * 2);
  const innerHeightMm = Math.max(20, paperHeightMm - marginMm * 2);

  // At scale 1:S, 1 mm on paper = S mm = (S / 1000) meters in reality
  const paperWidthM = (paperWidthMm * scaleDenominator) / 1000;
  const paperHeightM = (paperHeightMm * scaleDenominator) / 1000;
  const innerWidthM = (innerWidthMm * scaleDenominator) / 1000;
  const innerHeightM = (innerHeightMm * scaleDenominator) / 1000;

  const outerWidthPx = paperWidthM * safePpm;
  const outerHeightPx = paperHeightM * safePpm;
  const marginPx = ((marginMm * scaleDenominator) / 1000) * safePpm;
  const innerWidthPx = innerWidthM * safePpm;
  const innerHeightPx = innerHeightM * safePpm;

  let x: number;
  let y: number;

  if (floor.printFramePosition) {
    x = floor.printFramePosition.x;
    y = floor.printFramePosition.y;
  } else {
    // Auto-center around the building (walls/background/symbols) so placing title block & legend at left stays rock-steady
    const bounds = getFloorContentBounds(floor, {
      includeTitleBlock: false,
      includeBackground: true,
    });
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    x = Math.round(cx - outerWidthPx / 2);
    y = Math.round(cy - outerHeightPx / 2);
  }
  void showTitleBlock;

  return {
    paperWidthMm,
    paperHeightMm,
    marginMm,
    innerWidthMm,
    innerHeightMm,
    paperWidthM,
    paperHeightM,
    innerWidthM,
    innerHeightM,
    outerWidthPx,
    outerHeightPx,
    marginPx,
    innerWidthPx,
    innerHeightPx,
    x,
    y,
    innerX: x + marginPx,
    innerY: y + marginPx,
    pixelsPerMeter: safePpm,
    scaleDenominator,
    paperSize: printSettings.paperSize,
    orientation: printSettings.orientation,
  };
}

/**
 * Sjekker om tegningsinnholdet ligger helt innenfor den utskrivbare delen av arket.
 */
export function checkContentFitsPrintFrame(
  floor: FloorPlan,
  frame: PrintFrameMetrics,
  showTitleBlock = true,
  approvedRevisionCount = 0
): {
  fits: boolean;
  overflowLeftPx: number;
  overflowRightPx: number;
  overflowTopPx: number;
  overflowBottomPx: number;
  suggestedPaperSize: PaperSize | null;
  suggestedScale: number;
} {
  const bounds = getFloorContentBounds(floor, {
    includeTitleBlock: showTitleBlock,
    includeBackground: true,
    approvedRevisionCount,
  });

  const overflowLeftPx = Math.max(0, frame.innerX - bounds.minX);
  const overflowRightPx = Math.max(0, bounds.maxX - (frame.innerX + frame.innerWidthPx));
  const overflowTopPx = Math.max(0, frame.innerY - bounds.minY);
  const overflowBottomPx = Math.max(0, bounds.maxY - (frame.innerY + frame.innerHeightPx));

  const fits =
    overflowLeftPx <= 2 &&
    overflowRightPx <= 2 &&
    overflowTopPx <= 2 &&
    overflowBottomPx <= 2;

  const contentW_m = bounds.width / frame.pixelsPerMeter;
  const contentH_m = bounds.height / frame.pixelsPerMeter;

  // Suggest smallest paper size that fits content at the current scale
  let suggestedPaperSize: PaperSize | null = null;
  for (const size of PAPER_SIZE_ORDER) {
    const dim = getPaperSizeMm(size, frame.orientation);
    const inW_m = ((dim.widthMm - frame.marginMm * 2) * frame.scaleDenominator) / 1000;
    const inH_m = ((dim.heightMm - frame.marginMm * 2) * frame.scaleDenominator) / 1000;
    if (contentW_m <= inW_m * 0.98 && contentH_m <= inH_m * 0.98) {
      suggestedPaperSize = size;
      break;
    }
  }

  // Suggest finest standard scale (smallest denominator) that fits content on current paper
  let suggestedScale = STANDARD_SCALES[STANDARD_SCALES.length - 1];
  for (const s of STANDARD_SCALES) {
    const inW_m = (frame.innerWidthMm * s) / 1000;
    const inH_m = (frame.innerHeightMm * s) / 1000;
    if (contentW_m <= inW_m * 0.96 && contentH_m <= inH_m * 0.96) {
      suggestedScale = s;
      break;
    }
  }

  return {
    fits,
    overflowLeftPx,
    overflowRightPx,
    overflowTopPx,
    overflowBottomPx,
    suggestedPaperSize,
    suggestedScale,
  };
}

/**
 * Finner en fornuftig referanse-pixelsPerMeter fra prosjektet (brukes når et nytt PDF-underlag
 * skaleres inn på f.eks. 2. etasje så det matcher 1. etasje i eksakt samme skala!).
 */
export function getReferencePixelsPerMeter(
  floors: FloorPlan[],
  activeFloorId: string
): { ppm: number; sourceFloorName?: string } {
  // First check another floor that has calibrated pixelsPerMeter
  const otherCalibrated = floors.find(
    (f) => f.id !== activeFloorId && f.background?.pixelsPerMeter && f.background.pixelsPerMeter > 5
  );
  if (otherCalibrated?.background?.pixelsPerMeter) {
    return {
      ppm: otherCalibrated.background.pixelsPerMeter,
      sourceFloorName: otherCalibrated.name,
    };
  }
  const active = floors.find((f) => f.id === activeFloorId);
  if (active?.background?.pixelsPerMeter && active.background.pixelsPerMeter > 5) {
    return { ppm: active.background.pixelsPerMeter, sourceFloorName: active.name };
  }
  return { ppm: 80 };
}

/**
 * Standardplassering i utskriftsområdet:
 * - Tittelfelt: nede til venstre i utskriftsområdet
 * - Symbolliste: til venstre (øverst til venstre i utskriftsområdet)
 */
export function computeDefaultSheetOverlayPositions(
  frame: PrintFrameMetrics,
  approvedRevisionCount = 0
): {
  titleBlockPosition: { x: number; y: number };
  symbolLegendPosition: { x: number; y: number };
} {
  const titleBlockH = computeTitleBlockHeight(approvedRevisionCount);
  const inset = 12;
  const minX = Math.ceil(frame.innerX + inset);
  const minY = Math.ceil(frame.innerY + inset);
  const maxTitleY = Math.floor(frame.innerY + frame.innerHeightPx - titleBlockH - inset);
  return {
    titleBlockPosition: {
      x: minX,
      y: Math.max(minY, maxTitleY),
    },
    symbolLegendPosition: {
      x: minX,
      y: minY,
    },
  };
}

/**
 * Sørger for at et tittelfelt som vokser i høyden (pga. nye låste revisjoner) flyttes pent
 * oppover innenfor utskriftsområdet i stedet for å stikke ut under bunnmarginen.
 */
export function clampTitleBlockInsidePrintFrame(
  pos: { x: number; y: number },
  frame: PrintFrameMetrics,
  approvedRevisionCount: number
): { x: number; y: number } {
  const titleBlockH = computeTitleBlockHeight(approvedRevisionCount);
  const inset = 10;
  const minX = Math.ceil(frame.innerX + inset);
  const maxX = Math.floor(frame.innerX + frame.innerWidthPx - TITLE_BLOCK_WIDTH - inset);
  const minY = Math.ceil(frame.innerY + inset);
  const maxY = Math.floor(frame.innerY + frame.innerHeightPx - titleBlockH - inset);

  let nextX = pos.x;
  let nextY = pos.y;
  if (maxX >= minX) {
    if (nextX < minX) nextX = minX;
    if (nextX > maxX) nextX = maxX;
  }
  if (maxY >= minY) {
    if (nextY > maxY) nextY = maxY;
    if (nextY < minY) nextY = minY;
  }
  return { x: Math.round(nextX), y: Math.round(nextY) };
}

/**
 * Når brukeren drar tittelfeltet mot hjørnet eller kanten av utskriftsrammen (eller laster en eldre fil),
 * klemmer denne hjelperen tittelfeltet pent innenfor den utskrivbare rammen så lenge tittelfeltet
 * overlapper eller ligger nær arket (innenfor 80 px).
 */
export function snapTitleBlockInsideIfNearFrame(
  pos: { x: number; y: number },
  frame: PrintFrameMetrics,
  approvedRevisionCount: number,
  tolerancePx = 80
): { x: number; y: number } {
  const titleBlockH = computeTitleBlockHeight(approvedRevisionCount);
  const overlapsOrNearSheet =
    pos.x + TITLE_BLOCK_WIDTH >= frame.x - tolerancePx &&
    pos.x <= frame.x + frame.outerWidthPx + tolerancePx &&
    pos.y + titleBlockH >= frame.y - tolerancePx &&
    pos.y <= frame.y + frame.outerHeightPx + tolerancePx;

  if (!overlapsOrNearSheet) {
    return { x: Math.round(pos.x), y: Math.round(pos.y) };
  }
  return clampTitleBlockInsidePrintFrame(pos, frame, approvedRevisionCount);
}
