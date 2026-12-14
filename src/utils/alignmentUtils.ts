import { PlacedSymbol, RoomZone } from '../types/project';
import { getRoomPolygonPoints, isPointInPolygon } from './geometryUtils';

export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

export interface SmartGuideLine {
  orientation: 'vertical' | 'horizontal';
  coord: number;
  start: number;
  end: number;
  kind: 'symbol' | 'room-center';
  label?: string;
}

export interface SpacingGuideSegment {
  axis: 'horizontal' | 'vertical';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  distancePx: number;
  label: string;
}

export interface SmartGuideResult {
  x: number;
  y: number;
  snappedX: boolean;
  snappedY: boolean;
  lines: SmartGuideLine[];
  spacings: SpacingGuideSegment[];
}

export function formatMetersShort(px: number, pixelsPerMeter: number): string {
  const ppm = Math.max(5, pixelsPerMeter || 80);
  const m = px / ppm;
  return `${m.toFixed(2).replace('.', ',')} m`;
}

function isPointInsideRoomZone(x: number, y: number, room: RoomZone): boolean {
  if (room.points && room.points.length >= 6) {
    return isPointInPolygon(x, y, room.points);
  }
  return (
    x >= room.x &&
    x <= room.x + room.width &&
    y >= room.y &&
    y <= room.y + room.height
  );
}

function getRoomAxisSpanAtCoord(
  room: RoomZone,
  axis: 'horizontal' | 'vertical',
  fixedCoord: number
): { min: number; max: number } {
  // For simple rectangles, exact room bounds apply
  if (!room.points || room.points.length < 6) {
    return axis === 'horizontal'
      ? { min: room.x, max: room.x + room.width }
      : { min: room.y, max: room.y + room.height };
  }

  // For polygon / L-shaped rooms, intersect horizontal or vertical scanline with polygon edges
  const pts = getRoomPolygonPoints(room);
  const n = Math.floor(pts.length / 2);
  const hits: number[] = [];

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x1 = pts[i * 2];
    const y1 = pts[i * 2 + 1];
    const x2 = pts[j * 2];
    const y2 = pts[j * 2 + 1];

    if (axis === 'horizontal') {
      if ((y1 <= fixedCoord && y2 > fixedCoord) || (y2 <= fixedCoord && y1 > fixedCoord)) {
        const t = (fixedCoord - y1) / (y2 - y1);
        hits.push(x1 + t * (x2 - x1));
      }
    } else {
      if ((x1 <= fixedCoord && x2 > fixedCoord) || (x2 <= fixedCoord && x1 > fixedCoord)) {
        const t = (fixedCoord - x1) / (x2 - x1);
        hits.push(y1 + t * (y2 - y1));
      }
    }
  }

  if (hits.length >= 2) {
    hits.sort((a, b) => a - b);
    // Use outermost span (or the segment containing room center if multi-segment)
    return { min: hits[0], max: hits[hits.length - 1] };
  }

  return axis === 'horizontal'
    ? { min: room.x, max: room.x + room.width }
    : { min: room.y, max: room.y + room.height };
}

/**
 * Beregner smarte hjelpelinjer (symbol-mot-symbol, romsenter og lik innbyrdes avstand)
 * når brukeren plasserer eller drar et symbol.
 */
export function computeSmartGuides(
  targetX: number,
  targetY: number,
  options: {
    symbols: PlacedSymbol[];
    rooms: RoomZone[];
    excludeIds?: string[];
    tolerancePx: number;
    pixelsPerMeter: number;
    lockX?: boolean;
    lockY?: boolean;
  }
): SmartGuideResult {
  const {
    symbols,
    rooms,
    excludeIds = [],
    tolerancePx,
    pixelsPerMeter,
    lockX = false,
    lockY = false,
  } = options;

  const excludeSet = new Set(excludeIds);
  const others = symbols.filter((s) => !excludeSet.has(s.id));

  let outX = Math.round(targetX);
  let outY = Math.round(targetY);
  let snappedX = false;
  let snappedY = false;

  const lines: SmartGuideLine[] = [];
  const spacings: SpacingGuideSegment[] = [];

  if (tolerancePx <= 0) {
    return { x: outX, y: outY, snappedX: false, snappedY: false, lines, spacings };
  }

  // Find containing room (if any) for room-centerline snapping
  const containingRoom =
    rooms.find((r) => isPointInsideRoomZone(targetX, targetY, r)) || null;

  // --- 1. X-axis alignment (vertical guide line) ---
  let bestXDist = tolerancePx + 0.01;
  let bestXVal: number | null = null;
  let bestXKind: 'symbol' | 'room-center' = 'symbol';

  if (!lockX) {
    for (const s of others) {
      const d = Math.abs(s.x - targetX);
      if (d < bestXDist) {
        bestXDist = d;
        bestXVal = Math.round(s.x);
        bestXKind = 'symbol';
      }
    }

    if (containingRoom) {
      const span = getRoomAxisSpanAtCoord(containingRoom, 'horizontal', targetY);
      const roomCenterX = Math.round((span.min + span.max) / 2);
      const d = Math.abs(roomCenterX - targetX);
      if (d < bestXDist) {
        bestXDist = d;
        bestXVal = roomCenterX;
        bestXKind = 'room-center';
      }
    }

    if (bestXVal !== null) {
      outX = bestXVal;
      snappedX = true;
    }
  }

  // --- 2. Y-axis alignment (horizontal guide line) ---
  let bestYDist = tolerancePx + 0.01;
  let bestYVal: number | null = null;
  let bestYKind: 'symbol' | 'room-center' = 'symbol';

  if (!lockY) {
    for (const s of others) {
      const d = Math.abs(s.y - targetY);
      if (d < bestYDist) {
        bestYDist = d;
        bestYVal = Math.round(s.y);
        bestYKind = 'symbol';
      }
    }

    if (containingRoom) {
      const span = getRoomAxisSpanAtCoord(containingRoom, 'vertical', outX);
      const roomCenterY = Math.round((span.min + span.max) / 2);
      const d = Math.abs(roomCenterY - targetY);
      if (d < bestYDist) {
        bestYDist = d;
        bestYVal = roomCenterY;
        bestYKind = 'room-center';
      }
    }

    if (bestYVal !== null) {
      outY = bestYVal;
      snappedY = true;
    }
  }

  // --- 3. Equal-spacing (Symmetry) along horizontal row ---
  const rowTolerance = Math.max(8, tolerancePx);
  const rowPeers = others
    .filter((s) => Math.abs(s.y - outY) <= rowTolerance)
    .sort((a, b) => a.x - b.x);

  if (rowPeers.length >= 2) {
    let bestSpacingX: {
      x: number;
      dist: number;
      seg1: [number, number];
      seg2: [number, number];
      spanPx: number;
    } | null = null;

    for (let i = 0; i < rowPeers.length - 1; i++) {
      const a = rowPeers[i];
      const b = rowPeers[i + 1];
      const d = b.x - a.x;
      if (d < 22) continue;

      // Candidate 1: right continuation (b.x + d)
      const rightX = Math.round(b.x + d);
      const dr = Math.abs(rightX - targetX);
      if (!lockX && dr <= tolerancePx && (!bestSpacingX || dr < bestSpacingX.dist)) {
        bestSpacingX = {
          x: rightX,
          dist: dr,
          seg1: [a.x, b.x],
          seg2: [b.x, rightX],
          spanPx: d,
        };
      }

      // Candidate 2: left continuation (a.x - d)
      const leftX = Math.round(a.x - d);
      const dl = Math.abs(leftX - targetX);
      if (!lockX && dl <= tolerancePx && (!bestSpacingX || dl < bestSpacingX.dist)) {
        bestSpacingX = {
          x: leftX,
          dist: dl,
          seg1: [leftX, a.x],
          seg2: [a.x, b.x],
          spanPx: d,
        };
      }

      // Candidate 3: exact midpoint between a and b
      if (d >= 44) {
        const midX = Math.round((a.x + b.x) / 2);
        const dm = Math.abs(midX - targetX);
        if (!lockX && dm <= tolerancePx && (!bestSpacingX || dm < bestSpacingX.dist)) {
          bestSpacingX = {
            x: midX,
            dist: dm,
            seg1: [a.x, midX],
            seg2: [midX, b.x],
            spanPx: d / 2,
          };
        }
      }
    }

    if (bestSpacingX) {
      if (!snappedX || bestSpacingX.dist < bestXDist) {
        outX = bestSpacingX.x;
        snappedX = true;
        bestXKind = 'symbol';
      }
      if (Math.abs(outX - bestSpacingX.x) <= 2) {
        const lbl = formatMetersShort(bestSpacingX.spanPx, pixelsPerMeter);
        spacings.push(
          {
            axis: 'horizontal',
            x1: bestSpacingX.seg1[0],
            y1: outY,
            x2: bestSpacingX.seg1[1],
            y2: outY,
            distancePx: bestSpacingX.spanPx,
            label: lbl,
          },
          {
            axis: 'horizontal',
            x1: bestSpacingX.seg2[0],
            y1: outY,
            x2: bestSpacingX.seg2[1],
            y2: outY,
            distancePx: bestSpacingX.spanPx,
            label: lbl,
          }
        );
      }
    }
  }

  // --- 4. Equal-spacing (Symmetry) along vertical column ---
  const colPeers = others
    .filter((s) => Math.abs(s.x - outX) <= rowTolerance)
    .sort((a, b) => a.y - b.y);

  if (colPeers.length >= 2) {
    let bestSpacingY: {
      y: number;
      dist: number;
      seg1: [number, number];
      seg2: [number, number];
      spanPx: number;
    } | null = null;

    for (let i = 0; i < colPeers.length - 1; i++) {
      const a = colPeers[i];
      const b = colPeers[i + 1];
      const d = b.y - a.y;
      if (d < 22) continue;

      const downY = Math.round(b.y + d);
      const dd = Math.abs(downY - targetY);
      if (!lockY && dd <= tolerancePx && (!bestSpacingY || dd < bestSpacingY.dist)) {
        bestSpacingY = {
          y: downY,
          dist: dd,
          seg1: [a.y, b.y],
          seg2: [b.y, downY],
          spanPx: d,
        };
      }

      const upY = Math.round(a.y - d);
      const du = Math.abs(upY - targetY);
      if (!lockY && du <= tolerancePx && (!bestSpacingY || du < bestSpacingY.dist)) {
        bestSpacingY = {
          y: upY,
          dist: du,
          seg1: [upY, a.y],
          seg2: [a.y, b.y],
          spanPx: d,
        };
      }

      if (d >= 44) {
        const midY = Math.round((a.y + b.y) / 2);
        const dm = Math.abs(midY - targetY);
        if (!lockY && dm <= tolerancePx && (!bestSpacingY || dm < bestSpacingY.dist)) {
          bestSpacingY = {
            y: midY,
            dist: dm,
            seg1: [a.y, midY],
            seg2: [midY, b.y],
            spanPx: d / 2,
          };
        }
      }
    }

    if (bestSpacingY) {
      if (!snappedY || bestSpacingY.dist < bestYDist) {
        outY = bestSpacingY.y;
        snappedY = true;
        bestYKind = 'symbol';
      }
      if (Math.abs(outY - bestSpacingY.y) <= 2) {
        const lbl = formatMetersShort(bestSpacingY.spanPx, pixelsPerMeter);
        spacings.push(
          {
            axis: 'vertical',
            x1: outX,
            y1: bestSpacingY.seg1[0],
            x2: outX,
            y2: bestSpacingY.seg1[1],
            distancePx: bestSpacingY.spanPx,
            label: lbl,
          },
          {
            axis: 'vertical',
            x1: outX,
            y1: bestSpacingY.seg2[0],
            x2: outX,
            y2: bestSpacingY.seg2[1],
            distancePx: bestSpacingY.spanPx,
            label: lbl,
          }
        );
      }
    }
  }

  // --- 5. Emit visual guide lines for final snapped X and Y ---
  if (snappedX) {
    const matchedXSymbols = others.filter((s) => Math.abs(s.x - outX) <= 1.5);
    if (bestXKind === 'room-center' && containingRoom) {
      const vSpan = getRoomAxisSpanAtCoord(containingRoom, 'vertical', outX);
      lines.push({
        orientation: 'vertical',
        coord: outX,
        start: Math.min(vSpan.min, outY - 20),
        end: Math.max(vSpan.max, outY + 20),
        kind: 'room-center',
        label: 'Midt rom',
      });
    } else if (matchedXSymbols.length > 0) {
      const allYs = [outY, ...matchedXSymbols.map((s) => s.y)];
      lines.push({
        orientation: 'vertical',
        coord: outX,
        start: Math.min(...allYs) - 24,
        end: Math.max(...allYs) + 24,
        kind: 'symbol',
      });
    }
  }

  if (snappedY) {
    const matchedYSymbols = others.filter((s) => Math.abs(s.y - outY) <= 1.5);
    if (bestYKind === 'room-center' && containingRoom) {
      const hSpan = getRoomAxisSpanAtCoord(containingRoom, 'horizontal', outY);
      lines.push({
        orientation: 'horizontal',
        coord: outY,
        start: Math.min(hSpan.min, outX - 20),
        end: Math.max(hSpan.max, outX + 20),
        kind: 'room-center',
        label: 'Midt rom',
      });
    } else if (matchedYSymbols.length > 0) {
      const allXs = [outX, ...matchedYSymbols.map((s) => s.x)];
      lines.push({
        orientation: 'horizontal',
        coord: outY,
        start: Math.min(...allXs) - 24,
        end: Math.max(...allXs) + 24,
        kind: 'symbol',
      });
    }
  }

  return {
    x: outX,
    y: outY,
    snappedX,
    snappedY,
    lines,
    spacings,
  };
}

/**
 * Justerer valgte symboler på felles vertikal eller horisontal linje.
 */
export function computeAlignedSymbolPositions(
  symbols: PlacedSymbol[],
  mode: AlignMode
): Record<string, { x: number; y: number }> {
  if (symbols.length < 2) return {};
  const xs = symbols.map((s) => s.x);
  const ys = symbols.map((s) => s.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const result: Record<string, { x: number; y: number }> = {};
  for (const s of symbols) {
    let nx = s.x;
    let ny = s.y;
    switch (mode) {
      case 'left':
        nx = Math.round(minX);
        break;
      case 'centerX':
        nx = Math.round((minX + maxX) / 2);
        break;
      case 'right':
        nx = Math.round(maxX);
        break;
      case 'top':
        ny = Math.round(minY);
        break;
      case 'centerY':
        ny = Math.round((minY + maxY) / 2);
        break;
      case 'bottom':
        ny = Math.round(maxY);
        break;
    }
    result[s.id] = { x: nx, y: ny };
  }
  return result;
}

/**
 * Fordeler 3+ symboler med eksakt lik senter-til-senter (c/c) avstand mellom ytterpunktene.
 */
export function computeDistributedSymbolPositions(
  symbols: PlacedSymbol[],
  axis: 'horizontal' | 'vertical'
): { positions: Record<string, { x: number; y: number }>; spacingPx: number } | null {
  if (symbols.length < 3) return null;
  const sorted = [...symbols].sort((a, b) =>
    axis === 'horizontal' ? a.x - b.x : a.y - b.y
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const totalSpan =
    axis === 'horizontal' ? last.x - first.x : last.y - first.y;
  const step = totalSpan / (sorted.length - 1);

  const positions: Record<string, { x: number; y: number }> = {};
  sorted.forEach((sym, idx) => {
    if (axis === 'horizontal') {
      positions[sym.id] = {
        x: Math.round(first.x + idx * step),
        y: sym.y,
      };
    } else {
      positions[sym.id] = {
        x: sym.x,
        y: Math.round(first.y + idx * step),
      };
    }
  });

  return { positions, spacingPx: Math.abs(step) };
}

/**
 * Sjekker om samtlige valgte symboler ligger innenfor samme definerte romsone.
 */
export function findCommonRoomForSymbols(
  symbols: PlacedSymbol[],
  rooms: RoomZone[]
): RoomZone | null {
  if (symbols.length === 0 || rooms.length === 0) return null;
  for (const room of rooms) {
    if (symbols.every((s) => isPointInsideRoomZone(s.x, s.y, room))) {
      return room;
    }
  }
  return null;
}

/**
 * Elektriker-symmetri i rom: fordeler N symboler med ½ c/c fra vegg og 1 c/c mellom hvert punkt
 * (bruker eksakt rombredde/høyde ved radens/kolonnens koordinat – støtter også L-formede rom!).
 */
export function computeRoomSymmetricPositions(
  symbols: PlacedSymbol[],
  room: RoomZone,
  axis: 'horizontal' | 'vertical'
): {
  positions: Record<string, { x: number; y: number }>;
  spacingPx: number;
  edgePx: number;
} | null {
  if (symbols.length < 1) return null;

  const sorted = [...symbols].sort((a, b) =>
    axis === 'horizontal' ? a.x - b.x : a.y - b.y
  );

  // Average coordinate on the perpendicular axis so all points sit cleanly on one straight line
  const avgOther = Math.round(
    sorted.reduce(
      (sum, s) => sum + (axis === 'horizontal' ? s.y : s.x),
      0
    ) / sorted.length
  );

  const span = getRoomAxisSpanAtCoord(room, axis, avgOther);
  const totalLen = Math.max(20, span.max - span.min);
  const cc = totalLen / sorted.length;
  const edge = cc / 2;

  const positions: Record<string, { x: number; y: number }> = {};
  sorted.forEach((sym, idx) => {
    const coord = Math.round(span.min + edge + idx * cc);
    if (axis === 'horizontal') {
      positions[sym.id] = { x: coord, y: avgOther };
    } else {
      positions[sym.id] = { x: avgOther, y: coord };
    }
  });

  return { positions, spacingPx: cc, edgePx: edge };
}
