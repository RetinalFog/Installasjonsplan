import {
  Connection,
  FloorPlan,
  PlacedSymbol,
  RoomZone,
  SymbolDefinition,
  Wall,
} from '../types/project';

/**
 * Snapper et linjesegment fra (x1, y1) mot (x2, y2) til nærmeste 0° / 45° / 90° vinkel,
 * og snapper også til eksisterende vegg-endepunkter hvis de er nærme nok.
 */
export function snapWallPoint(
  x1: number,
  y1: number,
  rawX2: number,
  rawY2: number,
  existingWalls: Wall[],
  endpointSnapRadius = 14
): { x: number; y: number; angleDeg: number } {
  const dx = rawX2 - x1;
  const dy = rawY2 - y1;
  const length = Math.hypot(dx, dy);

  if (length < 2) {
    return { x: rawX2, y: rawY2, angleDeg: 0 };
  }

  const rawAngle = Math.atan2(dy, dx);
  const snapStep = Math.PI / 4; // 45 degrees
  const snappedAngle = Math.round(rawAngle / snapStep) * snapStep;

  let sx = x1 + Math.cos(snappedAngle) * length;
  let sy = y1 + Math.sin(snappedAngle) * length;

  for (const wall of existingWalls) {
    const [wx1, wy1, wx2, wy2] = wall.points;
    if (Math.hypot(sx - wx1, sy - wy1) <= endpointSnapRadius) {
      sx = wx1;
      sy = wy1;
      break;
    }
    if (Math.hypot(sx - wx2, sy - wy2) <= endpointSnapRadius) {
      sx = wx2;
      sy = wy2;
      break;
    }
  }

  const angleDeg = ((Math.round((snappedAngle * 180) / Math.PI) % 360) + 360) % 360;
  return { x: Math.round(sx), y: Math.round(sy), angleDeg };
}

/**
 * Snapper startpunkt til nærmeste eksisterende vegg-endepunkt eller 10px-rutenett.
 */
export function snapStartPoint(
  rawX: number,
  rawY: number,
  existingWalls: Wall[],
  gridSize = 10,
  endpointSnapRadius = 14
): { x: number; y: number } {
  for (const wall of existingWalls) {
    const [wx1, wy1, wx2, wy2] = wall.points;
    if (Math.hypot(rawX - wx1, rawY - wy1) <= endpointSnapRadius) {
      return { x: wx1, y: wy1 };
    }
    if (Math.hypot(rawX - wx2, rawY - wy2) <= endpointSnapRadius) {
      return { x: wx2, y: wy2 };
    }
  }
  return {
    x: Math.round(rawX / gridSize) * gridSize,
    y: Math.round(rawY / gridSize) * gridSize,
  };
}

export interface WallProjectionResult {
  wall: Wall;
  projX: number;
  projY: number;
  dist: number;
  wallAngleDeg: number;
  /** Unit normal pointing from wall toward the cursor side */
  normalX: number;
  normalY: number;
  normalAngleDeg: number;
}

/**
 * Sjekker om en vegg er buet (har pilhøyde / utbuling curveOffset ≠ 0).
 */
export function isCurvedWall(wall: Pick<Wall, 'curveOffset'>): boolean {
  return Math.abs(wall.curveOffset || 0) >= 1;
}

/**
 * Returnerer nøyaktig midtpunkt på buen (t = 0.5) for en vegg – der bue-håndtaket sitter.
 */
export function getWallCurveMidpoint(
  wall: Pick<Wall, 'points' | 'curveOffset'>
): { x: number; y: number } {
  const [x1, y1, x2, y2] = wall.points;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const offset = wall.curveOffset || 0;
  if (Math.abs(offset) < 0.5) return { x: mx, y: my };
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return { x: mx, y: my };
  return {
    x: mx + (-dy / len) * offset,
    y: my + (dx / len) * offset,
  };
}

/**
 * Returnerer kvadratisk Bézier-kontrollpunkt C slik at kurven passerer eksakt gjennom
 * midtpunktet med pilhøyde `curveOffset` ved t = 0.5.
 */
export function getWallBezierControlPoint(
  wall: Pick<Wall, 'points' | 'curveOffset'>
): { x: number; y: number } {
  const [x1, y1, x2, y2] = wall.points;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const offset = wall.curveOffset || 0;
  if (Math.abs(offset) < 0.5) return { x: mx, y: my };
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return { x: mx, y: my };
  return {
    x: mx + (-dy / len) * (offset * 2),
    y: my + (dx / len) * (offset * 2),
  };
}

/**
 * Beregner ny pilhøyde (`curveOffset` i px) fra en dratt håndtaksposisjon (px, py).
 * Snapper rent til 0 når brukeren drar nær rett linje.
 */
export function computeWallCurveOffsetFromPoint(
  points: [number, number, number, number],
  px: number,
  py: number,
  snapZeroPx = 6
): number {
  const [x1, y1, x2, y2] = points;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return 0;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const nx = -dy / len;
  const ny = dx / len;
  const raw = (px - mx) * nx + (py - my) * ny;
  if (Math.abs(raw) < snapZeroPx) return 0;
  const maxAllowed = Math.max(120, len * 0.85);
  return Math.round(Math.max(-maxAllowed, Math.min(maxAllowed, raw)));
}

/**
 * Returnerer polylinje-punkter for en vegg:
 * - For rette vegger returneres `wall.points` direkte uten ekstra allokering.
 * - For buede vegger samples den kvadratiske Bézier-kurven glatt med `segments` delsteg.
 */
export function sampleWallPolyline(
  wall: Pick<Wall, 'points' | 'curveOffset'>,
  segments = 24
): number[] {
  if (!isCurvedWall(wall)) return wall.points;
  const [x1, y1, x2, y2] = wall.points;
  const cp = getWallBezierControlPoint(wall);
  const out: number[] = [];
  const n = Math.max(8, segments);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const x = u * u * x1 + 2 * u * t * cp.x + t * t * x2;
    const y = u * u * y1 + 2 * u * t * cp.y + t * t * y2;
    out.push(x, y);
  }
  return out;
}

/**
 * Beregner faktisk buelengde i piksler for en vegg (rett linje hvis ikke buet).
 */
export function computeWallArcLengthPx(
  wall: Pick<Wall, 'points' | 'curveOffset'>
): number {
  const [x1, y1, x2, y2] = wall.points;
  if (!isCurvedWall(wall)) {
    return Math.hypot(x2 - x1, y2 - y1);
  }
  const pts = sampleWallPolyline(wall, 24);
  let total = 0;
  for (let i = 2; i < pts.length; i += 2) {
    total += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  }
  return total;
}

/**
 * Sjekker om en vegg er skrå (verken vannrett eller loddrett innenfor en liten toleranse).
 */
export function isWallAngled(wall: Wall, tolerancePx = 1.5): boolean {
  if (isCurvedWall(wall)) return true;
  const dx = Math.abs(wall.points[2] - wall.points[0]);
  const dy = Math.abs(wall.points[3] - wall.points[1]);
  return dx > tolerancePx && dy > tolerancePx;
}

/**
 * Returnerer optimal lineCap for en vegg:
 * - 'round' hvis veggen selv er skrå (f.eks. 45° karnapp) ELLER møter en skrå vegg i et av endepunktene,
 *   slik at skrå veggskjøter blir helt glatte uten skarpe utstikk/hakk.
 * - 'square' for rene 90°-vegger, slik at rette ytterhjørner forblir sylskarpe.
 */
export function getWallLineCap(wall: Wall, allWalls: Wall[]): 'round' | 'square' {
  if (isWallAngled(wall)) return 'round';
  const [x1, y1, x2, y2] = wall.points;
  const tol = Math.max(12, wall.thickness + 2);
  for (const other of allWalls) {
    if (other.id === wall.id || !isWallAngled(other)) continue;
    const [ox1, oy1, ox2, oy2] = other.points;
    if (
      Math.hypot(x1 - ox1, y1 - oy1) <= tol ||
      Math.hypot(x1 - ox2, y1 - oy2) <= tol ||
      Math.hypot(x2 - ox1, y2 - oy1) <= tol ||
      Math.hypot(x2 - ox2, y2 - oy2) <= tol
    ) {
      return 'round';
    }
  }
  return 'square';
}

/**
 * Finner tykkelsen på veggen en dør eller et vindu sitter på, slik at utsparing
 * og vinduskarm alltid matcher veggtykkelsen (f.eks. 100 mm innervegg vs. 250 mm yttervegg).
 */
export function resolveOpeningWallThickness(
  opening: { x: number; y: number },
  walls: Wall[],
  fallback = 10
): number {
  if (!walls || walls.length === 0) return fallback;
  const proj = projectPointOntoNearestWall(opening.x, opening.y, walls, 26, 0);
  if (!proj) return fallback;
  return Math.max(8, proj.wall.thickness);
}

/**
 * Projiserer et punkt (x, y) på nærmeste vegg innenfor maxDist, og beregner normalvektor mot markørens side.
 */
export function projectPointOntoNearestWall(
  x: number,
  y: number,
  walls: Wall[],
  maxDist = 42,
  clampEdgeMargin = 0.03
): WallProjectionResult | null {
  let best: WallProjectionResult | null = null;

  for (const wall of walls) {
    if (isCurvedWall(wall)) {
      const poly = sampleWallPolyline(wall, 24);
      const segCount = poly.length / 2 - 1;
      for (let i = 0; i < segCount; i++) {
        const ax = poly[i * 2];
        const ay = poly[i * 2 + 1];
        const bx = poly[(i + 1) * 2];
        const by = poly[(i + 1) * 2 + 1];
        const sdx = bx - ax;
        const sdy = by - ay;
        const slen = Math.hypot(sdx, sdy);
        if (slen < 0.5) continue;

        let st = ((x - ax) * sdx + (y - ay) * sdy) / (slen * slen);
        const minT = i === 0 ? Math.min(0.45, clampEdgeMargin * segCount) : 0;
        const maxT =
          i === segCount - 1 ? Math.max(0.55, 1 - clampEdgeMargin * segCount) : 1;
        st = Math.max(minT, Math.min(maxT, st));
        const projX = ax + st * sdx;
        const projY = ay + st * sdy;
        const centerDist = Math.hypot(x - projX, y - projY);
        const surfaceDist = Math.max(0, centerDist - wall.thickness / 2);

        if (surfaceDist <= maxDist && (!best || surfaceDist < best.dist)) {
          let nx = -sdy / slen;
          let ny = sdx / slen;
          const dot = (x - projX) * nx + (y - projY) * ny;
          if (dot < 0) {
            nx = -nx;
            ny = -ny;
          }
          const wallAngleDeg =
            ((Math.round((Math.atan2(sdy, sdx) * 180) / Math.PI) % 360) + 360) % 360;
          const normalAngleDeg =
            ((Math.round((Math.atan2(ny, nx) * 180) / Math.PI) % 360) + 360) % 360;

          best = {
            wall,
            projX: Math.round(projX),
            projY: Math.round(projY),
            dist: surfaceDist,
            wallAngleDeg,
            normalX: nx,
            normalY: ny,
            normalAngleDeg,
          };
        }
      }
      continue;
    }

    const [x1, y1, x2, y2] = wall.points;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;

    let t = ((x - x1) * dx + (y - y1) * dy) / (len * len);
    t = Math.max(clampEdgeMargin, Math.min(1 - clampEdgeMargin, t));
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    const centerDist = Math.hypot(x - projX, y - projY);
    // Mål snap-avstand fra veggens ytterkant (overflate), ikke senterlinjen, slik at tykke vegger (20–40 cm) snapper like fint som 10 cm vegger
    const surfaceDist = Math.max(0, centerDist - wall.thickness / 2);

    if (surfaceDist <= maxDist && (!best || surfaceDist < best.dist)) {
      // Perpendicular unit normals to wall
      let nx = -dy / len;
      let ny = dx / len;

      // Orient normal toward the side where (x, y) lies
      const dot = (x - projX) * nx + (y - projY) * ny;
      if (dot < 0) {
        nx = -nx;
        ny = -ny;
      }

      const wallAngleDeg = ((Math.round((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360;
      const normalAngleDeg = ((Math.round((Math.atan2(ny, nx) * 180) / Math.PI) % 360) + 360) % 360;

      best = {
        wall,
        projX: Math.round(projX),
        projY: Math.round(projY),
        dist: surfaceDist,
        wallAngleDeg,
        normalX: nx,
        normalY: ny,
        normalAngleDeg,
      };
    }
  }

  return best;
}

export interface WallSnapLock {
  wallId: string;
  normalX: number;
  normalY: number;
  rotation: number;
}

export interface SnapSymbolOptions {
  maxDist?: number;
  lock?: WallSnapLock | null;
  existingSymbols?: PlacedSymbol[];
  excludeSymbolId?: string;
}

export interface SnapSymbolResult {
  x: number;
  y: number;
  rotation: number;
  snapped: boolean;
  wallId?: string;
  normalX?: number;
  normalY?: number;
  stackIndex?: number;
}

export function getSymbolStackStepPx(definition?: SymbolDefinition): number {
  if (!definition) return 22;
  if (
    definition.id.includes('socket') ||
    definition.id === 'data-rj45'
  ) {
    return 28;
  }
  return 20;
}

/**
 * Beregner symbolets utover-normalvektor ut fra lagret rotasjon og symbolets normalAngleDeg.
 */
export function getSymbolOutwardNormal(
  rotationDeg: number,
  definition?: SymbolDefinition
): { nx: number; ny: number } {
  const totalDeg = (rotationDeg + (definition?.normalAngleDeg ?? 0)) % 360;
  const rad = (totalDeg * Math.PI) / 180;
  return {
    nx: Math.cos(rad),
    ny: Math.sin(rad),
  };
}

/**
 * Snapper veggmonterte symboler (stikkontakter, brytere, tele, termostat, sikringsskap)
 * korrekt til veggen, med:
 * - Retningslås (lock): beholder retning/side når symbolet først har snappet til en vegg, slik at det ikke snur seg tilfeldig mens man drar.
 * - Automatisk stabling utover: hvis det allerede står et symbol på samme veggpunkt, stables det nye symbolet pent utover fra veggen (som bryterpanel i høyden).
 */
export function snapSymbolToWall(
  x: number,
  y: number,
  walls: Wall[],
  definition?: SymbolDefinition,
  options: SnapSymbolOptions = {}
): SnapSymbolResult {
  const maxDist = options.maxDist ?? 24;
  const mountType = definition?.mountType;

  if (!mountType || mountType === 'ceiling' || maxDist <= 0) {
    return {
      x: Math.round(x),
      y: Math.round(y),
      rotation: options.lock?.rotation ?? 0,
      snapped: false,
    };
  }

  // If we have a locked wall and pointer is still reasonably close to that wall, project onto it without flipping side
  let proj: WallProjectionResult | null = null;
  if (options.lock) {
    const lockedWall = walls.find((w) => w.id === options.lock?.wallId);
    if (lockedWall) {
      proj = projectPointOntoNearestWall(x, y, [lockedWall], maxDist, 0.02);
    }
  }

  // Otherwise check all walls
  if (!proj) {
    proj = projectPointOntoNearestWall(x, y, walls, maxDist, 0.02);
  }

  if (!proj) {
    return {
      x: Math.round(x),
      y: Math.round(y),
      rotation: options.lock?.rotation ?? 0,
      snapped: false,
    };
  }

  const baseNormal = definition?.normalAngleDeg ?? 0;

  // Keep locked direction if still on the same wall (never flip 180° while sliding along wall!)
  let normalX = proj.normalX;
  let normalY = proj.normalY;
  let rotation = ((proj.normalAngleDeg - baseNormal) % 360 + 360) % 360;

  if (options.lock && options.lock.wallId === proj.wall.id) {
    normalX = options.lock.normalX;
    normalY = options.lock.normalY;
    rotation = options.lock.rotation;
  }

  const halfWall = proj.wall.thickness / 2;
  let baseX: number;
  let baseY: number;

  if (mountType === 'wall-recessed') {
    // Skjult-symbol: kun selve veggboks-ringen (radius ~3.3 px) skal ligge rett innenfor veggens ytterkant mot rommet.
    // På en 10 cm vegg (~8 px) havner ringen midt i veggen, mens på tykke vegger (20–40 cm) flyttes den ut mot ytterkanten
    // slik at hele resten av symbolet stikker helt fritt og godt synlig ut i rommet.
    const boxInsetPx = Math.min(halfWall, 3.6);
    const offset = halfWall - boxInsetPx;
    baseX = proj.projX + normalX * offset;
    baseY = proj.projY + normalY * offset;
  } else {
    // 'wall-flush' og 'board': ligger helt inntil veggens ytterkant mot rommet (uten overlapp inn i veggen)
    baseX = proj.projX + normalX * halfWall;
    baseY = proj.projY + normalY * halfWall;
  }

  // Automatic outward stacking if another symbol already occupies this wall point
  let stackIndex = 0;
  let finalX = Math.round(baseX);
  let finalY = Math.round(baseY);

  if (options.existingSymbols && options.existingSymbols.length > 0 && mountType !== 'board') {
    const stepPx = getSymbolStackStepPx(definition);
    const collideRadius = Math.max(14, stepPx * 0.72);
    for (let level = 0; level < 6; level++) {
      const candX = Math.round(baseX + normalX * (level * stepPx));
      const candY = Math.round(baseY + normalY * (level * stepPx));
      const occupied = options.existingSymbols.some(
        (s) =>
          s.id !== options.excludeSymbolId &&
          Math.hypot(s.x - candX, s.y - candY) < collideRadius
      );
      if (!occupied) {
        stackIndex = level;
        finalX = candX;
        finalY = candY;
        break;
      }
    }
  }

  return {
    x: finalX,
    y: finalY,
    rotation,
    snapped: true,
    wallId: proj.wall.id,
    normalX,
    normalY,
    stackIndex,
  };
}

/**
 * Endrer lengden på en eksisterende vegg ved å flytte sluttpunktet langs samme vinkel.
 */
export function resizeWallLength(
  points: [number, number, number, number],
  newLengthPx: number
): [number, number, number, number] {
  const [x1, y1, x2, y2] = points;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const curLen = Math.hypot(dx, dy);
  const clamped = Math.max(10, newLengthPx);
  if (curLen < 1) {
    return [x1, y1, Math.round(x1 + clamped), y1];
  }
  const ux = dx / curLen;
  const uy = dy / curLen;
  return [x1, y1, Math.round(x1 + ux * clamped), Math.round(y1 + uy * clamped)];
}

export interface ComputedConnectionGeometry {
  svgPath?: string;
  orthoPoints?: number[];
  labelX: number;
  labelY: number;
}

/**
 * Beregner kurve (skjult/bøyd) eller 90°-knekkede ortogonale linjer (åpent/rett) mellom to punkter.
 */
export function computeConnectionGeometry(
  from: { x: number; y: number },
  to: { x: number; y: number },
  connection: Pick<Connection, 'routingStyle' | 'curveOffset' | 'orthogonalMode' | 'elbowRatio'>
): ComputedConnectionGeometry {
  if (connection.routingStyle === 'curved') {
    const mx = (from.x + to.x) / 2;
    const my = (from.y + to.y) / 2;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const offset = connection.curveOffset ?? Math.min(55, Math.max(24, dist * 0.22));
    const cx = mx + nx * offset;
    const cy = my + ny * offset;

    // Exact midpoint on quadratic Bezier (t = 0.5)
    const labelX = 0.25 * from.x + 0.5 * cx + 0.25 * to.x;
    const labelY = 0.25 * from.y + 0.5 * cy + 0.25 * to.y;

    return {
      svgPath: `M ${from.x} ${from.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`,
      labelX,
      labelY,
    };
  }

  // Orthogonal (vertical/horizontal with crisp 90-degree bends)
  const mode = connection.orthogonalMode || 'hv';
  const ratio = Math.max(0.1, Math.min(0.9, connection.elbowRatio ?? 0.5));
  let pts: number[];
  let labelX: number;
  let labelY: number;

  if (mode === 'vh') {
    pts = [from.x, from.y, from.x, to.y, to.x, to.y];
    labelX = from.x;
    labelY = (from.y + to.y) / 2;
  } else if (mode === 'hvh') {
    const midX = Math.round(from.x + (to.x - from.x) * ratio);
    pts = [from.x, from.y, midX, from.y, midX, to.y, to.x, to.y];
    labelX = midX;
    labelY = (from.y + to.y) / 2;
  } else if (mode === 'vhv') {
    const midY = Math.round(from.y + (to.y - from.y) * ratio);
    pts = [from.x, from.y, from.x, midY, to.x, midY, to.x, to.y];
    labelX = (from.x + to.x) / 2;
    labelY = midY;
  } else {
    // 'hv': horizontal then vertical
    pts = [from.x, from.y, to.x, from.y, to.x, to.y];
    labelX = (from.x + to.x) / 2;
    labelY = from.y;
  }

  return {
    orthoPoints: pts,
    labelX,
    labelY,
  };
}

/**
 * Genererer en SVG-sti for en bølgete rød revisjonssky rundt et rektangel (0,0) -> (w, h).
 */
export function buildRevisionCloudSvgPath(width: number, height: number): string {
  const w = Math.max(30, Math.abs(width));
  const h = Math.max(30, Math.abs(height));
  const targetArc = 24;

  const topSteps = Math.max(2, Math.round(w / targetArc));
  const sideSteps = Math.max(2, Math.round(h / targetArc));

  const dx = w / topSteps;
  const dy = h / sideSteps;
  const rxTop = dx * 0.55;
  const ryTop = dx * 0.45;
  const rxSide = dy * 0.45;
  const rySide = dy * 0.55;

  const parts: string[] = [`M 0 0`];

  for (let i = 0; i < topSteps; i++) {
    const nx = (i + 1) * dx;
    parts.push(`A ${rxTop.toFixed(1)} ${ryTop.toFixed(1)} 0 0 1 ${nx.toFixed(1)} 0`);
  }

  for (let i = 0; i < sideSteps; i++) {
    const ny = (i + 1) * dy;
    parts.push(`A ${rxSide.toFixed(1)} ${rySide.toFixed(1)} 0 0 1 ${w.toFixed(1)} ${ny.toFixed(1)}`);
  }

  for (let i = 0; i < topSteps; i++) {
    const nx = w - (i + 1) * dx;
    parts.push(`A ${rxTop.toFixed(1)} ${ryTop.toFixed(1)} 0 0 1 ${nx.toFixed(1)} ${h.toFixed(1)}`);
  }

  for (let i = 0; i < sideSteps; i++) {
    const ny = h - (i + 1) * dy;
    parts.push(`A ${rxSide.toFixed(1)} ${rySide.toFixed(1)} 0 0 1 0 ${ny.toFixed(1)}`);
  }

  parts.push('Z');
  return parts.join(' ');
}

/**
 * Mapper et punkt (x, y) fra én etasje til en annen ved å bruke hver etasjes
 * referansepunkt (originPoint) og målestokk (pixelsPerMeter).
 */
export function mapPointBetweenFloors(
  point: { x: number; y: number },
  fromFloor: FloorPlan,
  toFloor: FloorPlan
): { x: number; y: number } {
  const scaleFrom = fromFloor.background?.pixelsPerMeter || 80;
  const scaleTo = toFloor.background?.pixelsPerMeter || 80;
  const metersX = (point.x - fromFloor.originPoint.x) / scaleFrom;
  const metersY = (point.y - fromFloor.originPoint.y) / scaleFrom;
  return {
    x: Math.round(toFloor.originPoint.x + metersX * scaleTo),
    y: Math.round(toFloor.originPoint.y + metersY * scaleTo),
  };
}

/**
 * Beregner transformasjon (x, y, scale) for å vise en underlagsetasje (kalkerpapir)
 * nøyaktig innrettet under aktiv etasje via referansepunktet og målestokk.
 */
export function computeOverlayTransform(
  activeFloor: FloorPlan,
  overlayFloor: FloorPlan
): { x: number; y: number; scale: number } {
  const scaleActive = activeFloor.background?.pixelsPerMeter || 80;
  const scaleOverlay = overlayFloor.background?.pixelsPerMeter || 80;
  const ratio = scaleActive / scaleOverlay;
  return {
    x: activeFloor.originPoint.x - overlayFloor.originPoint.x * ratio,
    y: activeFloor.originPoint.y - overlayFloor.originPoint.y * ratio,
    scale: ratio,
  };
}

export function formatNorwegianDate(isoString?: string): string {
  if (!isoString) return '–';
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat('nb-NO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);
  } catch {
    return isoString.slice(0, 10);
  }
}

export function formatNorwegianDateTime(isoString?: string): string {
  if (!isoString) return '–';
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat('nb-NO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return isoString;
  }
}

/**
 * Returnerer rommets hjørnepunkter som flat [x1, y1, x2, y2, ...]-liste i verdenskoordinater.
 * Hvis rommet er et vanlig rektangel (uten points), konverteres det automatisk til 4 hjørner.
 */
export function getRoomPolygonPoints(room: RoomZone): number[] {
  if (room.points && room.points.length >= 6) {
    return room.points;
  }
  return [
    room.x,
    room.y,
    room.x + room.width,
    room.y,
    room.x + room.width,
    room.y + room.height,
    room.x,
    room.y + room.height,
  ];
}

export function computePointsBounds(points: number[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    const px = points[i];
    const py = points[i + 1];
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  return {
    x: Math.round(minX),
    y: Math.round(minY),
    width: Math.max(1, Math.round(maxX - minX)),
    height: Math.max(1, Math.round(maxY - minY)),
  };
}

/**
 * Beregner eksakt flateareal i px² for en hvilken som helst polygon (Shoelace-formelen).
 */
export function computePolygonAreaPx2(points: number[]): number {
  const n = Math.floor(points.length / 2);
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x1 = points[i * 2];
    const y1 = points[i * 2 + 1];
    const j = (i + 1) % n;
    const x2 = points[j * 2];
    const y2 = points[j * 2 + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

export function computeRoomAreaPx2(room: RoomZone): number {
  return computePolygonAreaPx2(getRoomPolygonPoints(room));
}

export function computeRoomPerimeterPx(room: RoomZone): number {
  const pts = getRoomPolygonPoints(room);
  const n = Math.floor(pts.length / 2);
  if (n < 2) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    total += Math.hypot(pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]);
  }
  return total;
}

/**
 * Ray-casting punkt-i-polygon test (fungerer for både konvekse og konkave L-/U-rom).
 */
export function isPointInPolygon(x: number, y: number, points: number[]): boolean {
  const n = Math.floor(points.length / 2);
  if (n < 3) return false;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = points[i * 2];
    const yi = points[i * 2 + 1];
    const xj = points[j * 2];
    const yj = points[j * 2 + 1];

    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function distancePointToPolygonEdges(
  x: number,
  y: number,
  points: number[]
): number {
  const n = Math.floor(points.length / 2);
  if (n < 2) return Infinity;
  let minDist = Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const d = distPointToSegment(
      x,
      y,
      points[i * 2],
      points[i * 2 + 1],
      points[j * 2],
      points[j * 2 + 1]
    );
    if (d < minDist) minDist = d;
  }
  return minDist;
}

/**
 * Finner et ryddig ankerpunkt garantert INNE i rommet (også for konkave L- og U-formede rom)
 * slik at rometiketten alltid plasseres tydelig innenfor romsonen.
 */
export function getRoomLabelAnchor(room: RoomZone): { x: number; y: number } {
  const pts = getRoomPolygonPoints(room);
  const bounds = computePointsBounds(pts);

  // For plain rectangles, top-left + (8, 8) is super clean
  if (!room.points || room.points.length <= 8) {
    const tlX = bounds.x + 10;
    const tlY = bounds.y + 10;
    if (isPointInPolygon(tlX + 20, tlY + 10, pts)) {
      return { x: tlX, y: tlY };
    }
  }

  // Scan a small grid inside bounds to find the interior point with largest clearance from walls
  // biased gently toward upper-left so labels read naturally
  let bestPoint = { x: bounds.x + 12, y: bounds.y + 12 };
  let bestScore = -Infinity;
  const cols = 7;
  const rows = 7;
  for (let r = 1; r <= rows; r++) {
    const gy = bounds.y + (bounds.height * r) / (rows + 1);
    for (let c = 1; c <= cols; c++) {
      const gx = bounds.x + (bounds.width * c) / (cols + 1);
      if (!isPointInPolygon(gx, gy, pts)) continue;
      const clearance = distancePointToPolygonEdges(gx, gy, pts);
      // Slight top-left preference when clearances are similar
      const score = clearance - r * 1.2 - c * 0.6;
      if (score > bestScore) {
        bestScore = score;
        bestPoint = { x: Math.round(gx - 42), y: Math.round(gy - 12) };
      }
    }
  }

  return bestPoint;
}

/**
 * Finner hvilket definert rom (RoomZone) et punkt (x, y) ligger i (støtter både rektangler og L-form/polygoner).
 * Ved overlapp velges det minste rommet. Støtter en liten toleranse på romkanten for veggmontert utstyr.
 */
export function findRoomForPoint(
  rooms: RoomZone[],
  x: number,
  y: number,
  edgeTolerancePx = 10
): RoomZone | undefined {
  if (!rooms || rooms.length === 0) return undefined;

  const strict = rooms.filter((r) => isPointInPolygon(x, y, getRoomPolygonPoints(r)));
  if (strict.length > 0) {
    strict.sort((a, b) => computeRoomAreaPx2(a) - computeRoomAreaPx2(b));
    return strict[0];
  }

  if (edgeTolerancePx > 0) {
    const near = rooms
      .map((r) => ({
        room: r,
        dist: distancePointToPolygonEdges(x, y, getRoomPolygonPoints(r)),
      }))
      .filter((item) => item.dist <= edgeTolerancePx);

    if (near.length > 0) {
      near.sort(
        (a, b) =>
          a.dist - b.dist || computeRoomAreaPx2(a.room) - computeRoomAreaPx2(b.room)
      );
      return near[0].room;
    }
  }

  return undefined;
}

/**
 * Finner rommet et elektrosymbol tilhører. For veggmonterte symboler sjekkes et punkt
 * litt ut i rommet langs symbolets normalvektor slik at stikk/bryter på delevegg
 * automatisk kobles til riktig side av veggen!
 */
export function findRoomForSymbol(
  rooms: RoomZone[],
  symbol: Pick<PlacedSymbol, 'x' | 'y' | 'rotation'>,
  definition?: SymbolDefinition
): RoomZone | undefined {
  if (!rooms || rooms.length === 0) return undefined;
  if (definition?.mountType && definition.mountType !== 'ceiling') {
    const { nx, ny } = getSymbolOutwardNormal(symbol.rotation, definition);
    const probeX = symbol.x + nx * 16;
    const probeY = symbol.y + ny * 16;
    const foundByProbe = findRoomForPoint(rooms, probeX, probeY, 6);
    if (foundByProbe) return foundByProbe;
  }
  return findRoomForPoint(rooms, symbol.x, symbol.y, 12);
}

export interface ConnectedCircuitGroup {
  symbolIds: string[];
  pointerIds: string[];
  riserIds: string[];
  connectionIds: string[];
  /** Number of OTHER connected elements (symbols, pointers, risers, cables) excluding the source node */
  otherElementCount: number;
  /** Number of OTHER connected elements whose circuit currently differs from targetCircuit */
  differingElementCount: number;
}

/**
 * Finner alle komponenter (symboler, kurspekere, stigepunkt og kabler) som er sammenkoblet med
 * startNodeId (eller en spesifikk kabel) i aktiv etasje.
 * Stopper ALLTID ved sikringsskap (distribution-board) slik at andre kurser på samme skap aldri berøres!
 */
export function findConnectedCircuitGroup(
  floor: FloorPlan,
  startNodeIds: string[],
  options?: { excludeNodeId?: string; excludeConnectionId?: string; targetCircuit?: string }
): ConnectedCircuitGroup {
  const boardIds = new Set(
    floor.symbols
      .filter((s) => s.symbolTypeId === 'distribution-board')
      .map((s) => s.id)
  );

  // Build adjacency list of connections (ignoring traversal THROUGH distribution boards)
  const adj = new Map<string, Array<{ neighbor: string; connId: string }>>();
  const addEdge = (a: string, b: string, connId: string) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ neighbor: b, connId });
    adj.get(b)!.push({ neighbor: a, connId });
  };

  for (const conn of floor.connections) {
    addEdge(conn.fromSymbolId, conn.toSymbolId, conn.id);
  }

  const visitedNodes = new Set<string>();
  const visitedConns = new Set<string>();
  const queue: string[] = [];

  for (const id of startNodeIds) {
    if (!id || boardIds.has(id)) continue;
    if (!visitedNodes.has(id)) {
      visitedNodes.add(id);
      queue.push(id);
    }
  }

  if (options?.excludeConnectionId) {
    visitedConns.add(options.excludeConnectionId);
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const edges = adj.get(cur) || [];
    for (const edge of edges) {
      // Include the feeder cable going into a distribution board, but NEVER traverse into/past the board!
      visitedConns.add(edge.connId);
      if (boardIds.has(edge.neighbor)) continue;
      if (!visitedNodes.has(edge.neighbor)) {
        visitedNodes.add(edge.neighbor);
        queue.push(edge.neighbor);
      }
    }
  }

  const symbolMap = new Map(floor.symbols.map((s) => [s.id, s]));
  const pointerMap = new Map(floor.circuitPointers.map((p) => [p.id, p]));
  const riserMap = new Map(floor.risers.map((r) => [r.id, r]));
  const connMap = new Map(floor.connections.map((c) => [c.id, c]));

  const symbolIds: string[] = [];
  const pointerIds: string[] = [];
  const riserIds: string[] = [];
  const connectionIds: string[] = [];

  const normTarget = (options?.targetCircuit ?? '').trim();
  let differingElementCount = 0;

  for (const nodeId of visitedNodes) {
    if (nodeId === options?.excludeNodeId || boardIds.has(nodeId)) continue;
    const sym = symbolMap.get(nodeId);
    if (sym) {
      symbolIds.push(nodeId);
      if ((sym.metadata.circuit || '').trim() !== normTarget) differingElementCount += 1;
      continue;
    }
    const ptr = pointerMap.get(nodeId);
    if (ptr) {
      pointerIds.push(nodeId);
      if ((ptr.circuit || '').trim() !== normTarget) differingElementCount += 1;
      continue;
    }
    const ris = riserMap.get(nodeId);
    if (ris) {
      riserIds.push(nodeId);
      if ((ris.circuit || '').trim() !== normTarget) differingElementCount += 1;
    }
  }

  for (const connId of visitedConns) {
    if (connId === options?.excludeConnectionId) continue;
    const conn = connMap.get(connId);
    if (conn) {
      connectionIds.push(connId);
      if ((conn.circuit || '').trim() !== normTarget) differingElementCount += 1;
    }
  }

  const otherElementCount =
    symbolIds.length + pointerIds.length + riserIds.length + connectionIds.length;

  return {
    symbolIds,
    pointerIds,
    riserIds,
    connectionIds,
    otherElementCount,
    differingElementCount,
  };
}

let cachedMeasureCtx: CanvasRenderingContext2D | null = null;

function getTextMeasureContext(): CanvasRenderingContext2D | null {
  if (cachedMeasureCtx) return cachedMeasureCtx;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  cachedMeasureCtx = c.getContext('2d');
  return cachedMeasureCtx;
}

export interface TextNoteLayout {
  lines: string[];
  width: number;
  height: number;
  padX: number;
  padY: number;
  lineHeight: number;
}

/**
 * Beregner eksakt ordbryting, bredde og høyde for et tekstnotat ved hjelp av Canvas2D measureText,
 * slik at bakgrunnsboksen alltid omslutter alle linjer uten overflyt på både lerret og PDF.
 */
export function measureTextNoteLayout(
  text: string,
  fontSize: number,
  options?: {
    bold?: boolean;
    background?: 'none' | 'white' | 'yellow';
    maxBoxWidth?: number;
  }
): TextNoteLayout {
  const safeSize = Math.max(8, fontSize || 14);
  const bg = options?.background ?? 'none';
  const padX = bg === 'none' ? 2 : 10;
  const padY = bg === 'none' ? 2 : 7;
  const maxBoxWidth = options?.maxBoxWidth ?? 420;
  const maxTextWidth = Math.max(48, maxBoxWidth - padX * 2);
  const lineHeight = Math.ceil(safeSize * 1.32);

  const ctx = getTextMeasureContext();
  if (ctx) {
    ctx.font = `${options?.bold ? 'bold ' : ''}${safeSize}px sans-serif`;
  }
  const measureWidth = (s: string): number =>
    ctx ? ctx.measureText(s).width : s.length * safeSize * 0.58;

  const rawParagraphs = (text || 'Skriv tekst...').split('\n');
  const wrappedLines: string[] = [];
  let maxObservedWidth = 0;

  for (const para of rawParagraphs) {
    if (!para) {
      wrappedLines.push('');
      continue;
    }
    const words = para.split(/(\s+)/).filter((part) => part.length > 0);
    let currentLine = '';

    for (const token of words) {
      const candidate = currentLine ? currentLine + token : token.trimStart();
      if (!currentLine) {
        if (measureWidth(candidate) <= maxTextWidth) {
          currentLine = candidate;
        } else {
          // Hard-wrap a single word longer than maxTextWidth
          let chunk = '';
          for (const ch of candidate) {
            if (chunk && measureWidth(chunk + ch) > maxTextWidth) {
              wrappedLines.push(chunk);
              maxObservedWidth = Math.max(maxObservedWidth, measureWidth(chunk));
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          currentLine = chunk;
        }
      } else if (measureWidth(candidate) <= maxTextWidth) {
        currentLine = candidate;
      } else {
        const trimmed = currentLine.trimEnd();
        wrappedLines.push(trimmed);
        maxObservedWidth = Math.max(maxObservedWidth, measureWidth(trimmed));
        const nextStart = token.trimStart();
        if (measureWidth(nextStart) <= maxTextWidth) {
          currentLine = nextStart;
        } else {
          let chunk = '';
          for (const ch of nextStart) {
            if (chunk && measureWidth(chunk + ch) > maxTextWidth) {
              wrappedLines.push(chunk);
              maxObservedWidth = Math.max(maxObservedWidth, measureWidth(chunk));
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          currentLine = chunk;
        }
      }
    }

    if (currentLine.length > 0) {
      const trimmed = currentLine.trimEnd();
      wrappedLines.push(trimmed);
      maxObservedWidth = Math.max(maxObservedWidth, measureWidth(trimmed));
    }
  }

  if (wrappedLines.length === 0) {
    wrappedLines.push('');
  }

  // Slight +4px breathing room so Konva's internal font renderer never wraps an extra line unexpectedly
  const width = Math.max(
    64,
    Math.min(maxBoxWidth, Math.ceil(maxObservedWidth) + padX * 2 + 6)
  );
  const height = Math.max(
    safeSize + padY * 2,
    wrappedLines.length * lineHeight + padY * 2
  );

  return {
    lines: wrappedLines,
    width,
    height,
    padX,
    padY,
    lineHeight,
  };
}
