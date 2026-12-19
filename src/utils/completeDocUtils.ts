import { jsPDF } from 'jspdf';
import {
  CustomSymbol,
  FloorPlan,
  PlacedSymbol,
  ProjectData,
} from '../types/project';
import {
  findSymbolDefinition,
  getGenericBoxDisplayInfo,
  isGenericBoxSymbol,
} from '../data/symbols';
import {
  computeConnectionGeometry,
  computeRoomAreaPx2,
  formatNorwegianDate,
  getRoomLabelAnchor,
  getRoomPolygonPoints,
  getWallBezierControlPoint,
  getWallLineCap,
  isCurvedWall,
  resolveOpeningWallThickness,
} from './geometryUtils';
import { getFloorContentBounds, formatScaleLabel, resolvePrintSettings } from './printUtils';
import { buildCircuitSchedule, buildProductOrderList } from './scheduleUtils';
import { computeHeatingCableMetrics, formatNoDecimal } from './heatingCableUtils';
import { evaluateFloorSocketNorms } from './bolignormUtils';
import {
  collectRevisionPhotoEntries,
  getPhotoCategoryMeta,
  renderFloorMiniMapPng,
} from './photoReportUtils';
import { computeRevisionDiff } from './diffUtils';

export interface CompleteDocOptions {
  documentTitle: string;
  includeCover: boolean;
  includeToc: boolean;
  includeFloorDrawings: boolean;
  selectedFloorIds: string[];
  includeCircuitSchedule: boolean;
  includeInspectionProtocol: boolean;
  includeHeatingCables: boolean;
  includeProgressReport: boolean;
  includePhotoReport: boolean;
  includeRevisionChanges: boolean;
  includeBolignorm: boolean;
  includeProductList: boolean;
  showBackgroundOnDrawings?: boolean;
  showRoomsOnDrawings: boolean;
  showCircuitLabelsOnDrawings: boolean;
  showElNumbersOnDrawings: boolean;
  showTextNotesOnDrawings: boolean;
}

export interface CompleteDocResult {
  filename: string;
  pageCount: number;
  message: string;
}

/**
 * Konverterer tegn som ikke støttes i standard PDF Helvetica (WinAnsi) til rene, lesbare alternativer,
 * samtidig som norske bokstaver (æøåÆØÅ, ², °, –, ·) beholdes intakte.
 */
function pdfSafe(text: string): string {
  return (text || '')
    .replace(/Ω/g, 'Ohm')
    .replace(/✓|✔/g, 'OK')
    .replace(/→/g, '->')
    .replace(/↔/g, '<->')
    .replace(/↕/g, '/')
    .replace(/Δ/g, 'Rev')
    .replace(/Θ/g, 'T')
    .replace(/≈/g, '~')
    .replace(/−/g, '-')
    .replace(/–/g, '-')
    .replace(/—/g, '-')
    .replace(/«|»/g, '"')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
}

function loadImageAsync(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function getImageFormat(dataUrl: string): 'PNG' | 'JPEG' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return 'JPEG';
  }
  return 'PNG';
}

function getSymbolDisplayTitle(
  sym: PlacedSymbol,
  customSymbols: CustomSymbol[]
): string {
  if (isGenericBoxSymbol(sym.symbolTypeId)) {
    const info = getGenericBoxDisplayInfo(
      sym.metadata,
      sym.symbolTypeId === 'generic-box-concealed'
    );
    return `[${info.letter}] ${info.label}`;
  }
  const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
  return def?.name || sym.symbolTypeId;
}

/**
 * Tegner en komplett, høyoppløselig plantegning for en valgt etasje på et offscreen HTML5-canvas
 * (fungerer for ALLE etasjer i prosjektet uten å endre brukerens aktive etasje eller zoom!).
 */
async function renderFloorDrawingDataUrl(
  floor: FloorPlan,
  customSymbols: CustomSymbol[],
  options: {
    showBackground?: boolean;
    showRooms: boolean;
    showCircuits: boolean;
    showElNumbers: boolean;
    showTextNotes: boolean;
    symbolScale?: number;
    canvasWidth?: number;
    canvasHeight?: number;
  }
): Promise<string> {
  const W = options.canvasWidth ?? 2000;
  const H = options.canvasHeight ?? 1320;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean white sheet background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const ppm = floor.background?.pixelsPerMeter || 80;
  const includeBg = options.showBackground !== false;
  const bounds = getFloorContentBounds(floor, {
    includeTitleBlock: false,
    includeBackground: includeBg,
  });

  const pad = 70;
  const contentW = Math.max(200, bounds.width + 60);
  const contentH = Math.max(200, bounds.height + 60);
  const scale = Math.min((W - pad * 2) / contentW, (H - pad * 2) / contentH);
  const offsetX =
    pad + ((W - pad * 2) - bounds.width * scale) / 2 - bounds.minX * scale;
  const offsetY =
    pad + ((H - pad * 2) - bounds.height * scale) / 2 - bounds.minY * scale;

  // Preload background & unique symbol SVGs in parallel
  const uniqueSymbolUrls = new Set<string>();
  for (const sym of floor.symbols) {
    if (sym.symbolTypeId === 'distribution-board' || isGenericBoxSymbol(sym.symbolTypeId)) {
      continue;
    }
    const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
    if (def?.dataUrl) uniqueSymbolUrls.add(def.dataUrl);
  }

  const [bgImg, ...loadedSymImgs] = await Promise.all([
    includeBg ? loadImageAsync(floor.background?.dataUrl) : Promise.resolve(null),
    ...Array.from(uniqueSymbolUrls).map(async (url) => ({
      url,
      img: await loadImageAsync(url),
    })),
  ]);

  const symImgMap = new Map<string, HTMLImageElement>();
  for (const item of loadedSymImgs) {
    if (item.img) symImgMap.set(item.url, item.img);
  }

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  // 1. Subtle architectural grid
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 1 / scale;
  const gridStep = 40;
  const gxStart = Math.floor((bounds.minX - 60) / gridStep) * gridStep;
  const gxEnd = Math.ceil((bounds.maxX + 60) / gridStep) * gridStep;
  const gyStart = Math.floor((bounds.minY - 60) / gridStep) * gridStep;
  const gyEnd = Math.ceil((bounds.maxY + 60) / gridStep) * gridStep;
  ctx.beginPath();
  for (let gx = gxStart; gx <= gxEnd; gx += gridStep) {
    ctx.moveTo(gx, gyStart);
    ctx.lineTo(gx, gyEnd);
  }
  for (let gy = gyStart; gy <= gyEnd; gy += gridStep) {
    ctx.moveTo(gxStart, gy);
    ctx.lineTo(gxEnd, gy);
  }
  ctx.stroke();

  // 2. Background floor plan image
  if (bgImg && floor.background) {
    ctx.save();
    ctx.globalAlpha = floor.background.opacity ?? 0.7;
    ctx.drawImage(
      bgImg,
      floor.background.x || 0,
      floor.background.y || 0,
      floor.background.width,
      floor.background.height
    );
    ctx.restore();
  }

  // 3. Room zones
  if (options.showRooms && floor.rooms && floor.rooms.length > 0) {
    for (const room of floor.rooms) {
      const pts = getRoomPolygonPoints(room);
      if (pts.length < 6) continue;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) {
        ctx.lineTo(pts[i], pts[i + 1]);
      }
      ctx.closePath();
      ctx.fillStyle = `${room.color}1C`;
      ctx.fill();
      ctx.strokeStyle = room.color;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      const anchor = getRoomLabelAnchor(room);
      const areaM2 = (computeRoomAreaPx2(room) / (ppm * ppm))
        .toFixed(1)
        .replace('.', ',');
      const label = `${room.name} · ${areaM2} m²`;
      ctx.font = 'bold 11.5px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 3.2;
      ctx.strokeText(label, anchor.x, anchor.y);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(label, anchor.x, anchor.y);
      if (room.description && room.description.trim()) {
        ctx.font = '9.5px sans-serif';
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 2.6;
        const desc = room.description.trim();
        ctx.strokeText(desc, anchor.x, anchor.y + 14.5);
        ctx.fillStyle = '#475569';
        ctx.fillText(desc, anchor.x, anchor.y + 14.5);
      }
      ctx.restore();
    }
  }

  // 4. Walls (smooth round caps on angled/curved walls & junctions, crisp square caps on pure 90° corners)
  ctx.save();
  ctx.strokeStyle = '#1e293b';
  ctx.lineJoin = 'round';
  for (const w of floor.walls) {
    ctx.lineCap = getWallLineCap(w, floor.walls);
    ctx.lineWidth = Math.max(3, w.thickness);
    ctx.beginPath();
    ctx.moveTo(w.points[0], w.points[1]);
    if (isCurvedWall(w)) {
      const cp = getWallBezierControlPoint(w);
      ctx.quadraticCurveTo(cp.x, cp.y, w.points[2], w.points[3]);
    } else {
      ctx.lineTo(w.points[2], w.points[3]);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 5. Openings (doors & windows – dynamically sized to the host wall's thickness!)
  for (const op of floor.openings) {
    const halfW = op.width / 2;
    const t = resolveOpeningWallThickness(op, floor.walls, 10);
    const halfT = t / 2;
    const cutHalf = halfT + 1.5;
    ctx.save();
    ctx.translate(op.x, op.y);
    ctx.rotate((op.rotation * Math.PI) / 180);

    // Clean full-wall cutout
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-halfW, -cutHalf, op.width, cutHalf * 2);

    if (op.type === 'door') {
      // Door jambs
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-halfW, -halfT);
      ctx.lineTo(-halfW, halfT);
      ctx.moveTo(halfW, -halfT);
      ctx.lineTo(halfW, halfT);
      ctx.stroke();

      if (!op.noDoor) {
        // Door leaf + swing arc
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-halfW, 0);
        ctx.lineTo(-halfW, -op.width);
        ctx.stroke();
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(-halfW, 0, op.width, -Math.PI / 2, 0);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      ctx.fillStyle = '#f0f9ff';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-halfW, -halfT, op.width, t);
      ctx.strokeRect(-halfW, -halfT, op.width, t);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      if (t >= 11) {
        ctx.moveTo(-halfW, -t * 0.16);
        ctx.lineTo(halfW, -t * 0.16);
        ctx.moveTo(-halfW, t * 0.16);
        ctx.lineTo(halfW, t * 0.16);
      } else {
        ctx.moveTo(-halfW, 0);
        ctx.lineTo(halfW, 0);
      }
      ctx.stroke();

      // Dark outer wall end-caps
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-halfW, -halfT);
      ctx.lineTo(-halfW, halfT);
      ctx.moveTo(halfW, -halfT);
      ctx.lineTo(halfW, halfT);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Connections (cables)
  const nodePos = new Map<string, { x: number; y: number }>();
  for (const s of floor.symbols) nodePos.set(s.id, { x: s.x, y: s.y });
  for (const p of floor.circuitPointers) nodePos.set(p.id, { x: p.x, y: p.y });
  for (const r of floor.risers) nodePos.set(r.id, { x: r.x, y: r.y });

  for (const conn of floor.connections) {
    const a = nodePos.get(conn.fromSymbolId);
    const b = nodePos.get(conn.toSymbolId);
    if (!a || !b) continue;
    const geom = computeConnectionGeometry(a, b, conn);
    const isConcealed = conn.installationType === 'concealed';

    ctx.save();
    ctx.strokeStyle = isConcealed ? '#1d4ed8' : '#0f172a';
    ctx.lineWidth = isConcealed ? 2 : 2.3;
    if (isConcealed) ctx.setLineDash([7, 4]);
    if (geom.orthoPoints && geom.orthoPoints.length >= 4) {
      ctx.beginPath();
      ctx.moveTo(geom.orthoPoints[0], geom.orthoPoints[1]);
      for (let i = 2; i < geom.orthoPoints.length; i += 2) {
        ctx.lineTo(geom.orthoPoints[i], geom.orthoPoints[i + 1]);
      }
      ctx.stroke();
    } else if (geom.svgPath) {
      ctx.stroke(new Path2D(geom.svgPath));
    } else {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 7. Circuit pointers
  for (const ptr of floor.circuitPointers) {
    let angleDeg = ptr.angleDeg;
    if (ptr.targetBoardId && !ptr.manualAngle) {
      const b = floor.symbols.find((s) => s.id === ptr.targetBoardId);
      if (b) {
        angleDeg = (Math.atan2(b.y - ptr.y, b.x - ptr.x) * 180) / Math.PI;
      }
    }
    const rad = (angleDeg * Math.PI) / 180;
    const len = ptr.length || 25;
    const ex = ptr.x + Math.cos(rad) * len;
    const ey = ptr.y + Math.sin(rad) * len;

    ctx.save();
    ctx.strokeStyle = '#1d4ed8';
    ctx.fillStyle = '#1d4ed8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ptr.x, ptr.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Arrowhead
    const headLen = 7;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(
      ex - headLen * Math.cos(rad - Math.PI / 6),
      ey - headLen * Math.sin(rad - Math.PI / 6)
    );
    ctx.lineTo(
      ex - headLen * Math.cos(rad + Math.PI / 6),
      ey - headLen * Math.sin(rad + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();

    // Label pill
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.fillRect(ex - 16, ey + 4, 32, 14);
    ctx.strokeRect(ex - 16, ey + 4, 32, 14);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 9.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ptr.circuit || 'K?', ex, ey + 14);
    ctx.restore();
  }

  // 8. Risers (kompakt hul pil for tydelig skille fra kurspekere)
  for (const riser of floor.risers) {
    ctx.save();
    ctx.translate(riser.x, riser.y);
    const arrowPts =
      riser.direction === 'up'
        ? [0, -10.5, 6.2, -2, 2.3, -2, 2.3, 9, -2.3, 9, -2.3, -2, -6.2, -2]
        : riser.direction === 'down'
        ? [0, 10.5, 6.2, 2, 2.3, 2, 2.3, -9, -2.3, -9, -2.3, 2, -6.2, 2]
        : [
            0, -11, 5.5, -4, 2.1, -4, 2.1, 4, 5.5, 4, 0, 11, -5.5, 4, -2.1, 4,
            -2.1, -4, -5.5, -4,
          ];
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 1.7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(arrowPts[0], arrowPts[1]);
    for (let i = 2; i < arrowPts.length; i += 2) {
      ctx.lineTo(arrowPts[i], arrowPts[i + 1]);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const riserLabel = (riser.label || '').trim();
    if (riserLabel) {
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.strokeText(riserLabel, 9, 0);
      ctx.fillStyle = '#0f766e';
      ctx.fillText(riserLabel, 9, 0);
    }
    ctx.restore();
  }

  // 9. Electrical Symbols
  const BASE_SIZE = 38;
  const projectSymbolScale = options.symbolScale ?? 1;
  for (const sym of floor.symbols) {
    const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
    const sc =
      sym.symbolTypeId === 'distribution-board'
        ? sym.scale || 1
        : (sym.scale || 1) * projectSymbolScale;
    const sz = BASE_SIZE * sc;
    const ax = (def?.anchorRatio?.x ?? 0.5) * sz;
    const ay = (def?.anchorRatio?.y ?? 0.5) * sz;

    ctx.save();
    ctx.translate(sym.x, sym.y);
    ctx.rotate((sym.rotation * Math.PI) / 180);

    if (sym.symbolTypeId === 'distribution-board') {
      const dims = sym.metadata.dimensionsMm ||
        def?.defaultDimensionsMm || { widthMm: 600, depthMm: 220, heightMm: 1000 };
      const bw = Math.max(24, (dims.widthMm / 1000) * ppm * sc);
      const bd = Math.max(12, (dims.depthMm / 1000) * ppm * sc);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-bw / 2, -bd, bw, bd);
      ctx.strokeRect(-bw / 2, -bd, bw, bd);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(-bw / 2, 0);
      ctx.lineTo(bw / 2, -bd);
      ctx.lineTo(bw / 2, 0);
      ctx.closePath();
      ctx.fill();
    } else if (isGenericBoxSymbol(sym.symbolTypeId)) {
      const letter =
        (sym.metadata.customLetter || '').trim().slice(0, 3).toUpperCase() || '?';
      if (sym.symbolTypeId === 'generic-box-concealed') {
        const boxSize = Math.round(sz * (38 / 64));
        const half = boxSize / 2;
        const boxRadius = Math.max(2.6, sz * (5 / 64));
        const stemTop = -sz * (10 / 64);
        const rectTop = stemTop - boxSize;
        const boxCenterY = rectTop + boxSize / 2;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, boxRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -boxRadius);
        ctx.lineTo(0, stemTop);
        ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.fillRect(-half, rectTop, boxSize, boxSize);
        ctx.strokeRect(-half, rectTop, boxSize, boxSize);
        ctx.translate(0, boxCenterY);
        ctx.rotate((-sym.rotation * Math.PI) / 180);
        ctx.fillStyle = '#0f172a';
        const fSize =
          letter.length <= 1
            ? Math.round(boxSize * 0.62)
            : letter.length === 2
            ? Math.round(boxSize * 0.48)
            : Math.round(boxSize * 0.36);
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(letter, 0, 1);
      } else {
        const boxSize = Math.round(sz * 0.68);
        const half = boxSize / 2;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-half, -half, boxSize, boxSize);
        ctx.strokeRect(-half, -half, boxSize, boxSize);
        ctx.rotate((-sym.rotation * Math.PI) / 180);
        ctx.fillStyle = '#0f172a';
        const fSize =
          letter.length <= 1
            ? Math.round(boxSize * 0.62)
            : letter.length === 2
            ? Math.round(boxSize * 0.48)
            : Math.round(boxSize * 0.36);
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(letter, 0, 1);
      }
    } else {
      const img = def?.dataUrl ? symImgMap.get(def.dataUrl) : undefined;
      if (img) {
        ctx.drawImage(img, -ax, -ay, sz, sz);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();

    // Circuit label pill
    if (options.showCircuits && sym.metadata.circuit) {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(sym.x - 18, sym.y + 18, 36, 13);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(sym.metadata.circuit, sym.x, sym.y + 27.5, 34);
      ctx.restore();
    }

    // Heating cable live badge
    if (sym.symbolTypeId === 'heating-cable' && sym.metadata.heatingCable) {
      const hc = computeHeatingCableMetrics(sym, floor, ppm);
      const parts: string[] = [];
      if (hc.ccCm !== null) parts.push(`CC ${formatNoDecimal(hc.ccCm, 1)}cm`);
      if (hc.wattPerM2 !== null) parts.push(`${Math.round(hc.wattPerM2)} W/m²`);
      if (parts.length > 0) {
        const badgeText = parts.join(' · ');
        ctx.save();
        ctx.fillStyle = 'rgba(255, 247, 237, 0.96)';
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 1;
        ctx.fillRect(sym.x - 56, sym.y + 22, 112, 14);
        ctx.strokeRect(sym.x - 56, sym.y + 22, 112, 14);
        ctx.fillStyle = '#9a3412';
        ctx.font = 'bold 8.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, sym.x, sym.y + 32, 108);
        ctx.restore();
      }
    }

    // El-number label
    if (options.showElNumbers && sym.metadata.elNumber) {
      const yOff = options.showCircuits && sym.metadata.circuit ? 33 : 19;
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.9;
      ctx.fillRect(sym.x - 28, sym.y + yOff, 56, 13);
      ctx.strokeRect(sym.x - 28, sym.y + yOff, 56, 13);
      ctx.fillStyle = '#334155';
      ctx.font = '8.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(sym.metadata.elNumber, sym.x, sym.y + yOff + 9.5, 52);
      ctx.restore();
    }
  }

  // 10. Revision clouds
  for (const cloud of floor.revisionClouds) {
    ctx.save();
    ctx.strokeStyle = '#dc2626';
    ctx.fillStyle = 'rgba(220, 38, 38, 0.06)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 4]);
    ctx.fillRect(cloud.x, cloud.y, cloud.width, cloud.height);
    ctx.strokeRect(cloud.x, cloud.y, cloud.width, cloud.height);
    ctx.setLineDash([]);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(cloud.label || 'Δ', cloud.x + 6, cloud.y - 5);
    ctx.restore();
  }

  // 11. Text notes (if enabled)
  if (options.showTextNotes && floor.textNotes) {
    for (const note of floor.textNotes) {
      const lines = (note.text || '').split('\n');
      const maxChars = Math.max(4, ...lines.map((l) => l.length));
      const padX = note.background === 'none' ? 2 : 9;
      const padY = note.background === 'none' ? 2 : 6;
      const bw = Math.max(
        64,
        Math.min(420, Math.round(maxChars * note.fontSize * 0.62) + padX * 2)
      );
      const lh = Math.round(note.fontSize * 1.32);
      const bh = Math.max(note.fontSize + padY * 2, lines.length * lh + padY * 2);

      ctx.save();
      ctx.translate(note.x, note.y);
      ctx.rotate(((note.rotation || 0) * Math.PI) / 180);
      if (note.background && note.background !== 'none') {
        ctx.fillStyle =
          note.background === 'yellow' ? '#fef9c3' : 'rgba(255,255,255,0.95)';
        ctx.strokeStyle = note.background === 'yellow' ? '#eab308' : '#cbd5e1';
        ctx.lineWidth = 1.2;
        ctx.fillRect(0, 0, bw, bh);
        ctx.strokeRect(0, 0, bw, bh);
      }
      ctx.fillStyle = note.color || '#0f172a';
      ctx.font = `${note.bold ? 'bold ' : ''}${note.fontSize}px sans-serif`;
      lines.forEach((line, idx) => {
        ctx.fillText(line, padX, padY + (idx + 0.85) * lh, bw - padX * 2);
      });
      ctx.restore();
    }
  }

  ctx.restore();
  return canvas.toDataURL('image/png');
}

/**
 * Genererer en samlet PDF-dokumentasjonspakke med valgfri
 * forside + forsidebilde, plantegninger per etasje, kursfortegnelse, sluttkontroll, varmekabel,
 * fremdrift, bilderapport med plasseringskart, revisjonsendringer, Bolignorm (NEK 400) og utstyrsliste.
 */
export async function generateCompleteDocumentationPdf(
  project: ProjectData,
  options: CompleteDocOptions
): Promise<CompleteDocResult> {
  const activeRevision =
    project.revisions.find((r) => r.id === project.activeRevisionId) ||
    project.revisions[project.revisions.length - 1];
  const settings = project.settings;
  const printSettings = resolvePrintSettings(settings);
  const sortedFloors = [...activeRevision.floors].sort(
    (a, b) => a.levelIndex - b.levelIndex
  );
  const selectedFloors = sortedFloors.filter((f) =>
    options.selectedFloorIds.includes(f.id)
  );
  const todayStr = formatNorwegianDate(new Date().toISOString());

  interface TocEntry {
    number: string;
    title: string;
    detail?: string;
    pageNumber: number;
    level: 1 | 2;
  }

  const tocEntries: TocEntry[] = [];
  let chapterNum = 0;

  const addTocChapter = (
    title: string,
    detail?: string,
    pageNumber?: number
  ): number => {
    chapterNum += 1;
    tocEntries.push({
      number: String(chapterNum),
      title,
      detail,
      pageNumber: pageNumber ?? pdf.getNumberOfPages(),
      level: 1,
    });
    return chapterNum;
  };

  const addTocSubItem = (
    parentChapter: number,
    subIdx: number,
    title: string,
    detail?: string,
    pageNumber?: number
  ) => {
    tocEntries.push({
      number: `${parentChapter}.${subIdx}`,
      title,
      detail,
      pageNumber: pageNumber ?? pdf.getNumberOfPages(),
      level: 2,
    });
  };

  // Track which page starts the PDF so we don't leave a blank page 1
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  let isFirstPage = true;
  const coverPageIndices = new Set<number>();
  let tocPageNumber: number | null = null;

  const ensurePage = (orientation: 'portrait' | 'landscape' = 'portrait') => {
    if (isFirstPage) {
      isFirstPage = false;
      if (orientation === 'landscape') {
        pdf.deletePage(1);
        pdf.addPage('a4', 'landscape');
      }
      return;
    }
    pdf.addPage('a4', orientation);
  };

  const drawSectionHeader = (title: string, subtitle?: string) => {
    const pw = pdf.internal.pageSize.getWidth();
    pdf.setFillColor(15, 23, 42);
    pdf.rect(14, 12, pw - 28, 12, 'F');
    pdf.setFillColor(37, 99, 235);
    pdf.rect(14, 12, 3, 12, 'F');

    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text(pdfSafe(title), 20, 19.8);

    if (subtitle) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(203, 213, 225);
      pdf.text(pdfSafe(subtitle), pw - 17, 19.6, { align: 'right' });
    }
    pdf.setTextColor(15, 23, 42);
  };

  // =========================================================================
  // 1. FORSIDE (Cover Page)
  // =========================================================================
  if (options.includeCover) {
    ensurePage('portrait');
    coverPageIndices.add(pdf.getNumberOfPages());

    const pw = 210;
    const ph = 297;

    // Top dark banner accent
    pdf.setFillColor(15, 23, 42);
    pdf.rect(0, 0, pw, 22, 'F');
    pdf.setFillColor(37, 99, 235);
    pdf.rect(0, 22, pw, 2.5, 'F');

    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text(pdfSafe(settings.companyName || 'Elektrofirma'), 16, 13.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(191, 219, 254);
    pdf.text(
      pdfSafe(`Prosjektnr: ${settings.projectNumber || '-'}  |  ${activeRevision.versionLabel}`),
      pw - 16,
      13.5,
      { align: 'right' }
    );

    // Company Logo (if uploaded)
    let cursorY = 34;
    if (settings.companyLogoDataUrl) {
      const logoImg = await loadImageAsync(settings.companyLogoDataUrl);
      if (logoImg && logoImg.width > 0 && logoImg.height > 0) {
        const maxW = 54;
        const maxH = 22;
        const ratio = Math.min(maxW / logoImg.width, maxH / logoImg.height);
        const lw = logoImg.width * ratio;
        const lh = logoImg.height * ratio;
        try {
          pdf.addImage(
            settings.companyLogoDataUrl,
            getImageFormat(settings.companyLogoDataUrl),
            16,
            cursorY,
            lw,
            lh
          );
          cursorY += lh + 7;
        } catch {
          // Ignore unsupported SVG logo format in jsPDF cleanly
        }
      }
    }

    // Main Document Title
    pdf.setTextColor(37, 99, 235);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text('ELEKTRODOKUMENTASJON', 16, cursorY);
    cursorY += 9;

    pdf.setTextColor(15, 23, 42);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(22);
    const titleLines = pdf.splitTextToSize(
      pdfSafe(options.documentTitle || 'Sluttdokumentasjon – Elektroanlegg'),
      pw - 32
    );
    pdf.text(titleLines, 16, cursorY);
    cursorY += titleLines.length * 8.5 + 2;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(13);
    pdf.setTextColor(51, 65, 85);
    pdf.text(pdfSafe(settings.projectName || 'Elektroprosjekt'), 16, cursorY);
    cursorY += 6;
    if (settings.address) {
      pdf.setFontSize(10);
      pdf.setTextColor(100, 116, 139);
      pdf.text(pdfSafe(settings.address), 16, cursorY);
      cursorY += 6;
    }

    // Cover Image (Forsidebilde) if uploaded!
    if (settings.coverImageDataUrl) {
      const coverImg = await loadImageAsync(settings.coverImageDataUrl);
      if (coverImg && coverImg.width > 0 && coverImg.height > 0) {
        const boxW = pw - 32;
        const boxH = 82;
        cursorY += 3;
        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(203, 213, 225);
        pdf.roundedRect(16, cursorY, boxW, boxH, 3, 3, 'FD');

        const ratio = Math.min(
          (boxW - 4) / coverImg.width,
          (boxH - 4) / coverImg.height
        );
        const iw = coverImg.width * ratio;
        const ih = coverImg.height * ratio;
        const ix = 16 + (boxW - iw) / 2;
        const iy = cursorY + (boxH - ih) / 2;
        try {
          pdf.addImage(
            settings.coverImageDataUrl,
            getImageFormat(settings.coverImageDataUrl),
            ix,
            iy,
            iw,
            ih
          );
        } catch {
          // Skip cleanly if unsupported
        }
        cursorY += boxH + 8;
      }
    } else {
      cursorY += 6;
    }

    // Project Metadata Box
    const totalPoints = sortedFloors.reduce((acc, f) => acc + f.symbols.length, 0);
    const totalPhotos = collectRevisionPhotoEntries(
      activeRevision,
      project.customSymbols
    ).length;
    const metaRows: Array<[string, string, string, string]> = [
      [
        'Prosjektnavn',
        settings.projectName || '-',
        'Prosjektnummer',
        settings.projectNumber || '-',
      ],
      [
        'Adresse',
        settings.address || '-',
        'Kunde / Oppdragsgiver',
        settings.customerName || '-',
      ],
      [
        'Utførende firma',
        settings.companyName || '-',
        'Tegnet / utført av',
        settings.drawnBy || '-',
      ],
      [
        'Aktiv revisjon',
        `${activeRevision.versionLabel} (${
          activeRevision.status === 'approved' ? 'GODKJENT' : 'UTKAST'
        })`,
        'Dato utstedt',
        todayStr,
      ],
      [
        'Omfang',
        `${sortedFloors.length} etasje(r) · ${totalPoints} punkter`,
        'Dokumentasjon',
        `${totalPhotos} bilde(r) · ${project.revisions.length} revisjon(er)`,
      ],
    ];

    const metaH = metaRows.length * 10 + 10;
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(203, 213, 225);
    pdf.roundedRect(16, cursorY, pw - 32, metaH, 2.5, 2.5, 'FD');

    let my = cursorY + 7;
    for (const [k1, v1, k2, v2] of metaRows) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(pdfSafe(k1.toUpperCase()), 21, my);
      pdf.text(pdfSafe(k2.toUpperCase()), 112, my);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text(pdfSafe(v1), 21, my + 4.3, { maxWidth: 86 });
      pdf.text(pdfSafe(v2), 112, my + 4.3, { maxWidth: 78 });
      my += 10;
    }

    // Bottom cover footer
    pdf.setDrawColor(226, 232, 240);
    pdf.line(16, ph - 16, pw - 16, ph - 16);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      pdfSafe(`Utarbeidet med Installasjonsplan  |  ${settings.companyName || ''}  |  ${todayStr}`),
      pw / 2,
      ph - 10,
      { align: 'center' }
    );
  }

  // =========================================================================
  // 1B. RESERVER EGEN SIDE FOR INNHOLDSFORTEGNELSE (fylles ut til slutt med eksakte sidetall og lenker!)
  // =========================================================================
  if (options.includeToc) {
    ensurePage('portrait');
    tocPageNumber = pdf.getNumberOfPages();
  }

  // =========================================================================
  // 2. PLANTEGNINGER PER ETASJE (A4 Liggende)
  // =========================================================================
  if (options.includeFloorDrawings && selectedFloors.length > 0) {
    let drawingsChapter = 0;
    for (let fIdx = 0; fIdx < selectedFloors.length; fIdx++) {
      const floor = selectedFloors[fIdx];
      ensurePage('landscape');
      const floorPage = pdf.getNumberOfPages();
      if (fIdx === 0) {
        drawingsChapter = addTocChapter(
          'Plantegninger',
          `${selectedFloors.length} etasje${selectedFloors.length > 1 ? 'r' : ''}`,
          floorPage
        );
      }
      addTocSubItem(
        drawingsChapter,
        fIdx + 1,
        `Plantegning - ${floor.name}`,
        `${floor.symbols.length} punkter`,
        floorPage
      );
      const pw = 297;
      const ph = 210;

      drawSectionHeader(
        `Plantegning - ${floor.name}`,
        `${activeRevision.versionLabel} (${
          activeRevision.status === 'approved' ? 'GODKJENT' : 'UTKAST'
        }) | ${formatScaleLabel(printSettings.scaleDenominator)} | ${
          floor.symbols.length
        } punkter`
      );

      const drawingUrl = await renderFloorDrawingDataUrl(
        floor,
        project.customSymbols,
        {
          showBackground: options.showBackgroundOnDrawings !== false,
          showRooms: options.showRoomsOnDrawings,
          showCircuits: options.showCircuitLabelsOnDrawings,
          showElNumbers: options.showElNumbersOnDrawings,
          showTextNotes: options.showTextNotesOnDrawings,
          symbolScale: settings.symbolScale ?? 1,
        }
      );

      const frameX = 14;
      const frameY = 27;
      const frameW = pw - 28;
      const frameH = ph - 44;

      pdf.setDrawColor(148, 163, 184);
      pdf.setLineWidth(0.4);
      pdf.rect(frameX, frameY, frameW, frameH);

      if (drawingUrl) {
        pdf.addImage(
          drawingUrl,
          'PNG',
          frameX + 1,
          frameY + 1,
          frameW - 2,
          frameH - 2
        );
      }

      // Compact title strip below drawing
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(71, 85, 105);
      pdf.text(
        pdfSafe(
          `${settings.projectName} | ${floor.name} | ${floor.symbols.length} symboler | ${floor.connections.length} kabler | Tegnet av: ${settings.drawnBy || '-'}`
        ),
        14,
        ph - 12
      );
    }
  }

  // =========================================================================
  // 3. KURSFORTEGNELSE (Kursliste)
  // =========================================================================
  if (options.includeCircuitSchedule) {
    ensurePage('portrait');
    const pw = 210;
    const ph = 297;
    const rows = buildCircuitSchedule(activeRevision, project.customSymbols);
    addTocChapter(
      'Kursfortegnelse (Kursliste)',
      `${rows.length} kurs(er)`
    );

    drawSectionHeader(
      'Kursfortegnelse (Kursliste)',
      `${rows.length} kurs(er) | ${activeRevision.versionLabel}`
    );

    let y = 31;
    const drawCircuitHeader = () => {
      pdf.setFillColor(241, 245, 249);
      pdf.rect(14, y - 4, pw - 28, 7, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text('Kurs', 16, y);
      pdf.text('Etasje', 32, y);
      pdf.text('Beskrivelse (Rom & utstyr)', 56, y);
      pdf.text('Pkt', 158, y, { align: 'right' });
      pdf.text('Kontroll', 194, y, { align: 'right' });
      y += 6;
    };
    drawCircuitHeader();

    if (rows.length === 0) {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(9.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text('Ingen registrerte punkter eller kurser i denne revisjonen.', 16, y + 4);
    } else {
      const showBoardGroups =
        new Set(rows.map((r) => r.boardId || '__NONE__')).size > 1;
      let lastBoardKey: string | null = null;

      for (const row of rows) {
        const bKey = row.boardId || '__NONE__';
        if (showBoardGroups && bKey !== lastBoardKey) {
          if (y + 15 > ph - 18) {
            ensurePage('portrait');
            drawSectionHeader('Kursfortegnelse (forts.)', activeRevision.versionLabel);
            y = 31;
            drawCircuitHeader();
          }
          pdf.setFillColor(239, 246, 255);
          pdf.rect(14, y - 3.5, pw - 28, 6.5, 'F');
          pdf.setDrawColor(191, 219, 254);
          pdf.line(14, y + 3, pw - 14, y + 3);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(8.2);
          pdf.setTextColor(30, 58, 138);
          pdf.text(pdfSafe(`FORDELING / SKAP: ${row.boardName}`), 16, y + 1);
          y += 6.5;
          lastBoardKey = bKey;
        }

        const desc = pdfSafe(
          row.autoDescription ||
            row.equipmentCounts.map((e) => `${e.count}x ${e.name}`).join(', ') ||
            '-'
        );
        const descLines = pdf.splitTextToSize(desc, 94);
        const rowH = Math.max(7.5, descLines.length * 4.2 + 3);
        if (y + rowH > ph - 18) {
          ensurePage('portrait');
          drawSectionHeader('Kursfortegnelse (forts.)', activeRevision.versionLabel);
          y = 31;
          drawCircuitHeader();
        }

        pdf.setDrawColor(226, 232, 240);
        pdf.line(14, y + rowH - 2, pw - 14, y + rowH - 2);

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.5);
        pdf.setTextColor(row.isUnassigned ? 180 : 15, row.isUnassigned ? 83 : 23, row.isUnassigned ? 9 : 42);
        pdf.text(pdfSafe(row.isUnassigned ? 'Uten' : row.circuit), 16, y + 2);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(71, 85, 105);
        pdf.text(pdfSafe(row.floors.join(', ')), 32, y + 2, { maxWidth: 22 });

        pdf.setTextColor(15, 23, 42);
        pdf.text(descLines, 56, y + 2);

        pdf.text(String(row.totalPoints), 158, y + 2, { align: 'right' });

        const inspStr =
          row.inspectionSummary.fail > 0
            ? `${row.inspectionSummary.fail} avvik`
            : row.inspectionSummary.pass === row.totalPoints
            ? 'OK'
            : `${row.inspectionSummary.pass}/${row.totalPoints} OK`;
        pdf.setTextColor(
          row.inspectionSummary.fail > 0
            ? 220
            : row.inspectionSummary.pass === row.totalPoints
            ? 22
            : 100,
          row.inspectionSummary.fail > 0
            ? 38
            : row.inspectionSummary.pass === row.totalPoints
            ? 163
            : 116,
          row.inspectionSummary.fail > 0
            ? 38
            : row.inspectionSummary.pass === row.totalPoints
            ? 74
            : 139
        );
        pdf.setFont('helvetica', 'bold');
        pdf.text(pdfSafe(inspStr), 194, y + 2, { align: 'right' });
        y += rowH;
      }
    }
  }

  // =========================================================================
  // 4. SLUTTKONTROLL-PROTOKOLL (A4 Liggende – god plass til alle målekolonner!)
  // =========================================================================
  if (options.includeInspectionProtocol) {
    ensurePage('landscape');
    const pw = 297;
    const ph = 210;

    const allPoints = sortedFloors.flatMap((fl) =>
      fl.symbols.map((sym) => ({ floor: fl, sym }))
    );
    const passN = allPoints.filter((p) => p.sym.inspection.status === 'pass').length;
    const failN = allPoints.filter((p) => p.sym.inspection.status === 'fail').length;
    const pendN = allPoints.length - passN - failN;
    addTocChapter(
      'Sluttkontroll-protokoll (Måleverdier)',
      `${allPoints.length} punkter (${passN} OK)`
    );

    drawSectionHeader(
      'Sluttkontroll-protokoll (Måleverdier)',
      `${passN} godkjent | ${failN} avvik | ${pendN} ikke målt`
    );

    // KPI boxes
    const kpis = [
      { label: 'Totalt antall punkter', val: String(allPoints.length), rgb: [15, 23, 42] },
      { label: 'Godkjent', val: String(passN), rgb: [22, 163, 74] },
      { label: 'Avvik', val: String(failN), rgb: [220, 38, 38] },
      { label: 'Ikke målt', val: String(pendN), rgb: [100, 116, 139] },
    ];
    kpis.forEach((k, idx) => {
      const bx = 14 + idx * 68;
      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(203, 213, 225);
      pdf.roundedRect(bx, 28, 64, 15, 2, 2, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(pdfSafe(k.label), bx + 4, 33.5);
      pdf.setFontSize(13);
      pdf.setTextColor(k.rgb[0], k.rgb[1], k.rgb[2]);
      pdf.text(k.val, bx + 4, 40.5);
    });

    let y = 51;
    const drawInspHeader = () => {
      pdf.setFillColor(241, 245, 249);
      pdf.rect(14, y - 4, pw - 28, 7, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      pdf.setTextColor(15, 23, 42);
      pdf.text('Etasje', 16, y);
      pdf.text('Rom', 38, y);
      pdf.text('Kurs', 68, y);
      pdf.text('Utstyr / Symbol', 83, y);
      pdf.text('Status', 138, y);
      pdf.text('Kont. (Ohm)', 160, y);
      pdf.text('Ik2pmin (A)', 184, y);
      pdf.text('Ik3pmax (A)', 208, y);
      pdf.text('Isol. (MOhm)', 232, y);
      pdf.text('JFB (ms)', 258, y);
      y += 6;
    };
    drawInspHeader();

    for (const { floor, sym } of allPoints) {
      if (y > ph - 26) {
        ensurePage('landscape');
        drawSectionHeader('Sluttkontroll-protokoll (forts.)', activeRevision.versionLabel);
        y = 31;
        drawInspHeader();
      }
      const insp = sym.inspection;
      const statusLabel =
        insp.status === 'pass'
          ? 'Godkjent'
          : insp.status === 'fail'
          ? 'Avvik'
          : 'Ikke målt';

      pdf.setDrawColor(226, 232, 240);
      pdf.line(14, y + 3.5, pw - 14, y + 3.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.8);
      pdf.setTextColor(51, 65, 85);
      pdf.text(pdfSafe(floor.name), 16, y + 1.2, { maxWidth: 20 });
      pdf.text(pdfSafe(sym.metadata.room || '-'), 38, y + 1.2, { maxWidth: 28 });
      pdf.setFont('helvetica', 'bold');
      const inspCircuitText =
        sym.symbolTypeId === 'distribution-board'
          ? 'Fordeling'
          : sym.metadata.circuit || '-';
      pdf.text(pdfSafe(inspCircuitText), 68, y + 1.2, { maxWidth: 14 });
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
      pdf.text(
        pdfSafe(getSymbolDisplayTitle(sym, project.customSymbols)),
        83,
        y + 1.2,
        { maxWidth: 53 }
      );

      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(
        insp.status === 'pass' ? 22 : insp.status === 'fail' ? 220 : 100,
        insp.status === 'pass' ? 163 : insp.status === 'fail' ? 38 : 116,
        insp.status === 'pass' ? 74 : insp.status === 'fail' ? 38 : 139
      );
      pdf.text(pdfSafe(statusLabel), 138, y + 1.2);

      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
      pdf.text(pdfSafe(insp.continuityOhm || '-'), 160, y + 1.2);
      pdf.text(pdfSafe(insp.ikMinAmp || '-'), 184, y + 1.2);
      pdf.text(pdfSafe(insp.ikMaxAmp || '-'), 208, y + 1.2);
      pdf.text(pdfSafe(insp.insulationMOhm || '-'), 232, y + 1.2);
      pdf.text(pdfSafe(insp.rcdMs || '-'), 258, y + 1.2);
      y += 6.2;
    }

    // Signature block at bottom of last inspection page
    if (y > ph - 32) {
      ensurePage('landscape');
      drawSectionHeader('Sluttkontroll – Signatur', activeRevision.versionLabel);
      y = 38;
    } else {
      y += 8;
    }
    pdf.setDrawColor(148, 163, 184);
    pdf.line(16, y + 10, 105, y + 10);
    pdf.line(120, y + 10, 205, y + 10);
    pdf.line(220, y + 10, 280, y + 10);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(71, 85, 105);
    pdf.text(
      pdfSafe(`Utført av / Montør (${settings.drawnBy || ''})`),
      16,
      y + 14.5
    );
    pdf.text('Kontrollert av / Faglig ansvarlig', 120, y + 14.5);
    pdf.text(`Dato (${todayStr})`, 220, y + 14.5);
  }

  // =========================================================================
  // 5. VARMEKABEL-DOKUMENTASJON
  // =========================================================================
  if (options.includeHeatingCables) {
    ensurePage('portrait');
    const pw = 210;
    const ph = 297;

    const cables = sortedFloors.flatMap((fl) =>
      fl.symbols
        .filter((s) => s.symbolTypeId === 'heating-cable')
        .map((sym) => ({
          floor: fl,
          sym,
          calc: computeHeatingCableMetrics(
            sym,
            fl,
            fl.background?.pixelsPerMeter || 80
          ),
        }))
    );
    addTocChapter(
      'Varmekabel-dokumentasjon',
      `${cables.length} varmekabel(er)`
    );

    drawSectionHeader(
      'Varmekabel-dokumentasjon',
      `${cables.length} varmekabel(er) | ${activeRevision.versionLabel}`
    );

    let y = 30;
    if (cables.length === 0) {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(9.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text('Ingen varmekabler er registrert i denne revisjonen.', 16, y + 4);
    } else {
      for (const item of cables) {
        if (y > ph - 62) {
          ensurePage('portrait');
          drawSectionHeader('Varmekabel-dokumentasjon (forts.)', activeRevision.versionLabel);
          y = 30;
        }
        const hc = item.sym.metadata.heatingCable || {};
        const photoCount = item.sym.photos?.length || 0;
        const cardH = 48;

        pdf.setFillColor(255, 247, 237);
        pdf.setDrawColor(251, 146, 60);
        pdf.roundedRect(14, y, pw - 28, cardH, 2.5, 2.5, 'FD');

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10.5);
        pdf.setTextColor(154, 52, 18);
        pdf.text(
          pdfSafe(
            `${item.floor.name} - ${item.sym.metadata.room || item.calc.roomName || 'Uten rom'}  ${
              item.sym.metadata.circuit ? `(Kurs ${item.sym.metadata.circuit})` : ''
            }`
          ),
          19,
          y + 7
        );

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor(51, 65, 85);
        pdf.text(
          pdfSafe(
            `Leverandør/type: ${hc.supplier || '-'}   |   El-nr: ${item.sym.metadata.elNumber || '-'}`
          ),
          19,
          y + 13
        );

        // Metrics row
        const metrics: Array<[string, string]> = [
          ['Romareal', `${formatNoDecimal(item.calc.grossAreaM2, 2)} m²`],
          ['Hinderareal', `${formatNoDecimal(item.calc.obstacleAreaM2, 2)} m²`],
          ['Netto areal', `${formatNoDecimal(item.calc.heatedAreaM2, 2)} m²`],
          ['Kabellengde', item.calc.cableLengthM > 0 ? `${formatNoDecimal(item.calc.cableLengthM, 1)} m` : '-'],
          ['Effekt', item.calc.totalWatt > 0 ? `${item.calc.totalWatt} W` : '-'],
          ['C/C-avstand', item.calc.ccCm !== null ? `${formatNoDecimal(item.calc.ccCm, 1)} cm` : '-'],
          ['Effekt/m²', item.calc.wattPerM2 !== null ? `${formatNoDecimal(item.calc.wattPerM2, 0)} W/m²` : '-'],
        ];

        const colW = (pw - 38) / metrics.length;
        metrics.forEach(([lbl, val], idx) => {
          const mx = 19 + idx * colW;
          pdf.setFillColor(255, 255, 255);
          pdf.setDrawColor(253, 186, 116);
          pdf.roundedRect(mx, y + 16.5, colW - 2, 13, 1.5, 1.5, 'FD');
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(6.5);
          pdf.setTextColor(100, 116, 139);
          pdf.text(pdfSafe(lbl), mx + (colW - 2) / 2, y + 21, { align: 'center' });
          pdf.setFontSize(8.8);
          pdf.setTextColor(15, 23, 42);
          pdf.text(pdfSafe(val), mx + (colW - 2) / 2, y + 27, { align: 'center' });
        });

        // Bottom strip: resistance + photos + supplier checklist
        const rText =
          item.calc.nominalResistanceOhm && item.calc.resistanceRangeOhm
            ? `Teoretisk R (230V): ~${formatNoDecimal(
                item.calc.nominalResistanceOhm,
                1
              )} Ohm (${formatNoDecimal(
                item.calc.resistanceRangeOhm.min,
                0
              )}-${formatNoDecimal(item.calc.resistanceRangeOhm.max, 0)} Ohm)`
            : 'Teoretisk R: -';
        const docText = `Bilder før støp: ${photoCount} stk   |   Leverandørens sjekkliste: ${
          hc.supplierChecklistDone ? 'OK (avhuket)' : 'Ikke avhuket'
        }`;

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(71, 85, 105);
        pdf.text(pdfSafe(rText), 19, y + 36);
        pdf.setFont('helvetica', 'bold');
        pdf.text(pdfSafe(docText), 19, y + 41.5);

        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(7.3);
        pdf.setTextColor(100, 116, 139);
        pdf.text(
          'Kontroller C/C, maks W/m² og målinger i henhold til kabel- og gulvleverandørens anvisning.',
          19,
          y + 46
        );
        y += cardH + 6;
      }
    }
  }

  // =========================================================================
  // 6. FREMDRIFTSRAPPORT (Sjekklister)
  // =========================================================================
  if (options.includeProgressReport) {
    ensurePage('portrait');
    const pw = 210;
    const ph = 297;
    const steps = [...settings.checklistSteps].sort((a, b) => a.order - b.order);
    const allSyms = sortedFloors.flatMap((f) => f.symbols);
    addTocChapter(
      'Fremdriftsrapport (Sjekklister)',
      `${steps.length} sjekkpunkter`
    );

    drawSectionHeader(
      'Fremdriftsrapport (Sjekklister)',
      `${allSyms.length} punkter totalt | ${todayStr}`
    );

    let y = 32;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Samlet fremdrift per sjekklistepunkt', 14, y);
    y += 7;

    for (const step of steps) {
      const done = allSyms.filter((s) => s.checklist[step.id]?.completed).length;
      const pct = allSyms.length > 0 ? Math.round((done / allSyms.length) * 100) : 0;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(30, 41, 59);
      pdf.text(pdfSafe(step.label), 14, y);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`${done} / ${allSyms.length} (${pct} %)`, pw - 14, y, {
        align: 'right',
      });

      const barW = pw - 28;
      pdf.setFillColor(226, 232, 240);
      pdf.roundedRect(14, y + 2, barW, 4, 1.5, 1.5, 'F');
      if (pct > 0) {
        pdf.setFillColor(37, 99, 235);
        pdf.roundedRect(14, y + 2, Math.max(3, (barW * pct) / 100), 4, 1.5, 1.5, 'F');
      }
      y += 12;
    }

    // Per-floor breakdown table
    y += 6;
    if (y > ph - 50) {
      ensurePage('portrait');
      drawSectionHeader('Fremdriftsrapport per etasje', activeRevision.versionLabel);
      y = 32;
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Fremdrift fordelt per etasje', 14, y);
    y += 7;

    pdf.setFillColor(241, 245, 249);
    pdf.rect(14, y - 4, pw - 28, 7, 'F');
    pdf.setFontSize(7.5);
    pdf.text('Etasje', 16, y);
    pdf.text('Pkt', 48, y, { align: 'right' });
    const stepStartX = 53;
    const stepColW = Math.min(29, (pw - stepStartX - 14) / Math.max(1, steps.length));
    steps.forEach((st, i) => {
      pdf.text(pdfSafe(st.label), stepStartX + i * stepColW, y, {
        maxWidth: stepColW - 1.5,
      });
    });
    y += 6;

    for (const fl of sortedFloors) {
      pdf.setDrawColor(226, 232, 240);
      pdf.line(14, y + 3.5, pw - 14, y + 3.5);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      pdf.setTextColor(15, 23, 42);
      pdf.text(pdfSafe(fl.name), 16, y + 1, { maxWidth: 25 });
      pdf.setFont('helvetica', 'normal');
      pdf.text(String(fl.symbols.length), 48, y + 1, { align: 'right' });
      steps.forEach((st, i) => {
        const d = fl.symbols.filter((s) => s.checklist[st.id]?.completed).length;
        const p = fl.symbols.length > 0 ? Math.round((d / fl.symbols.length) * 100) : 0;
        pdf.text(`${p}% (${d})`, stepStartX + i * stepColW, y + 1, {
          maxWidth: stepColW - 1.5,
        });
      });
      y += 6.5;
    }
  }

  // =========================================================================
  // 7. BILDERAPPORT (med plasseringskart – 2 kort per A4-side!)
  // =========================================================================
  if (options.includePhotoReport) {
    const photos = collectRevisionPhotoEntries(
      activeRevision,
      project.customSymbols
    );
    ensurePage('portrait');
    const pw = 210;
    addTocChapter(
      'Bilderapport med plasseringskart',
      `${photos.length} bilde(r)`
    );

    drawSectionHeader(
      'Bilderapport med plasseringskart',
      `${photos.length} bilde(r) | ${activeRevision.versionLabel}`
    );

    if (photos.length === 0) {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(9.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        'Ingen bilder er lagt til på symboler i denne revisjonen ennå.',
        16,
        35
      );
    } else {
      for (let idx = 0; idx < photos.length; idx++) {
        const entry = photos[idx];
        const slot = idx % 2;
        if (idx > 0 && slot === 0) {
          ensurePage('portrait');
          drawSectionHeader(
            'Bilderapport (forts.)',
            `${photos.length} bilde(r) | ${activeRevision.versionLabel}`
          );
        }

        const cardY = 29 + slot * 126;
        const cardH = 120;
        pdf.setFillColor(255, 255, 255);
        pdf.setDrawColor(203, 213, 225);
        pdf.roundedRect(14, cardY, pw - 28, cardH, 2.5, 2.5, 'FD');

        // Header strip inside card
        pdf.setFillColor(248, 250, 252);
        pdf.rect(14.3, cardY + 0.3, pw - 28.6, 11, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.setTextColor(15, 23, 42);
        const catMeta = getPhotoCategoryMeta(entry.photo.category);
        pdf.text(
          pdfSafe(
            `#${idx + 1}  ${entry.symbolName} - ${entry.floor.name}${
              entry.symbol.metadata.room ? ` (${entry.symbol.metadata.room})` : ''
            }`
          ),
          18,
          cardY + 7.2,
          { maxWidth: 128 }
        );
        pdf.setFontSize(8);
        pdf.setTextColor(37, 99, 235);
        pdf.text(pdfSafe(catMeta.label), pw - 18, cardY + 7.2, { align: 'right' });

        // Left: Photo
        const photoBoxX = 18;
        const photoBoxY = cardY + 14;
        const photoBoxW = 104;
        const photoBoxH = 82;
        pdf.setFillColor(241, 245, 249);
        pdf.rect(photoBoxX, photoBoxY, photoBoxW, photoBoxH, 'F');
        const pImg = await loadImageAsync(entry.photo.dataUrl);
        if (pImg && pImg.width > 0 && pImg.height > 0) {
          const ratio = Math.min(photoBoxW / pImg.width, photoBoxH / pImg.height);
          const iw = pImg.width * ratio;
          const ih = pImg.height * ratio;
          try {
            pdf.addImage(
              entry.photo.dataUrl,
              getImageFormat(entry.photo.dataUrl),
              photoBoxX + (photoBoxW - iw) / 2,
              photoBoxY + (photoBoxH - ih) / 2,
              iw,
              ih
            );
          } catch {
            // Skip cleanly
          }
        }

        // Right: Building locator mini-map!
        const mapBoxX = 126;
        const mapBoxY = cardY + 14;
        const mapBoxW = 66;
        const mapBoxH = 54;
        const miniUrl = await renderFloorMiniMapPng(entry.floor, entry.symbol, {
          widthPx: 420,
          heightPx: 320,
        });
        pdf.setDrawColor(203, 213, 225);
        pdf.rect(mapBoxX, mapBoxY, mapBoxW, mapBoxH);
        if (miniUrl) {
          pdf.addImage(miniUrl, 'PNG', mapBoxX + 0.5, mapBoxY + 0.5, mapBoxW - 1, mapBoxH - 1);
        }

        // Right bottom: metadata
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.8);
        pdf.setTextColor(51, 65, 85);
        let my = mapBoxY + mapBoxH + 5;
        pdf.text(
          pdfSafe(`Kurs: ${entry.symbol.metadata.circuit || '-'}   El-nr: ${entry.symbol.metadata.elNumber || '-'}`),
          mapBoxX,
          my,
          { maxWidth: mapBoxW }
        );
        my += 4.5;
        pdf.text(
          pdfSafe(`Høyde: ${entry.symbol.metadata.heightCm ? `${entry.symbol.metadata.heightCm} cm` : '-'}`),
          mapBoxX,
          my
        );
        my += 4.5;
        pdf.text(
          pdfSafe(`Dato: ${formatNorwegianDate(entry.photo.takenAt)}`),
          mapBoxX,
          my
        );

        // Caption strip at bottom of card
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.2);
        pdf.setTextColor(15, 23, 42);
        const capLines = pdf.splitTextToSize(
          pdfSafe(`Beskrivelse: ${entry.photo.caption || 'Ingen kommentar lagt inn.'}`),
          pw - 36
        );
        pdf.text(capLines.slice(0, 2), 18, cardY + 104);
      }
    }
  }

  // =========================================================================
  // 8. ENDRINGS- OG REVISJONSOVERSIKT (Diff per revisjon)
  // =========================================================================
  if (options.includeRevisionChanges) {
    ensurePage('portrait');
    const pw = 210;
    const ph = 297;
    addTocChapter(
      'Endrings- og revisjonsoversikt',
      `${project.revisions.length} revisjon(er)`
    );

    drawSectionHeader(
      'Endrings- og revisjonsoversikt',
      `${project.revisions.length} revisjon(er) totalt`
    );

    let y = 31;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Revisjonshistorikk', 14, y);
    y += 6;

    pdf.setFillColor(241, 245, 249);
    pdf.rect(14, y - 4, pw - 28, 7, 'F');
    pdf.setFontSize(8);
    pdf.text('Revisjon', 16, y);
    pdf.text('Status', 40, y);
    pdf.text('Dato', 64, y);
    pdf.text('Godkjent av', 90, y);
    pdf.text('Endringsbeskrivelse', 124, y);
    y += 6;

    for (const rev of project.revisions) {
      const descLines = pdf.splitTextToSize(
        pdfSafe(rev.changeDescription || '-'),
        68
      );
      const rowH = Math.max(6.5, descLines.length * 4 + 2.5);
      pdf.setDrawColor(226, 232, 240);
      pdf.line(14, y + rowH - 2, pw - 14, y + rowH - 2);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text(pdfSafe(rev.versionLabel), 16, y + 1.5);

      pdf.setFont('helvetica', 'normal');
      pdf.text(rev.status === 'approved' ? 'Godkjent' : 'Utkast', 40, y + 1.5);
      pdf.text(
        formatNorwegianDate(rev.approvedAt || rev.createdAt),
        64,
        y + 1.5
      );
      pdf.text(pdfSafe(rev.approvedBy || '-'), 90, y + 1.5, { maxWidth: 32 });
      pdf.text(descLines, 124, y + 1.5);
      y += rowH;
    }

    // Pairwise diffs between consecutive revisions
    if (project.revisions.length >= 2) {
      y += 8;
      for (let i = 1; i < project.revisions.length; i++) {
        const baseRev = project.revisions[i - 1];
        const targetRev = project.revisions[i];
        const diff = computeRevisionDiff(baseRev, targetRev, project.customSymbols);

        if (y > ph - 45) {
          ensurePage('portrait');
          drawSectionHeader('Endringer per revisjon (forts.)', activeRevision.versionLabel);
          y = 31;
        }

        const addedN = diff.items.filter((it) => it.kind === 'added').length;
        const removedN = diff.items.filter((it) => it.kind === 'removed').length;
        const modN = diff.items.filter(
          (it) => it.kind === 'modified' || it.kind === 'moved'
        ).length;

        pdf.setFillColor(239, 246, 255);
        pdf.setDrawColor(191, 219, 254);
        pdf.roundedRect(14, y, pw - 28, 9, 1.5, 1.5, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(29, 78, 216);
        pdf.text(
          pdfSafe(
            `Endringer: ${baseRev.versionLabel} -> ${targetRev.versionLabel}  (+${addedN} lagt til, -${removedN} fjernet, ${modN} endret/flyttet)`
          ),
          18,
          y + 6
        );
        y += 13;

        if (diff.items.length === 0) {
          pdf.setFont('helvetica', 'italic');
          pdf.setFontSize(8.5);
          pdf.setTextColor(100, 116, 139);
          pdf.text('Ingen registrerte punktendringer mellom disse revisjonene.', 18, y);
          y += 8;
          continue;
        }

        // Net summary per symbol type
        for (const sum of diff.summaries) {
          if (y > ph - 20) {
            ensurePage('portrait');
            drawSectionHeader('Endringer per revisjon (forts.)', activeRevision.versionLabel);
            y = 31;
          }
          const deltaStr =
            sum.netDelta > 0 ? `+${sum.netDelta} stk` : `${sum.netDelta} stk`;
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(8.2);
          pdf.setTextColor(
            sum.netDelta > 0 ? 22 : sum.netDelta < 0 ? 220 : 180,
            sum.netDelta > 0 ? 163 : sum.netDelta < 0 ? 38 : 83,
            sum.netDelta > 0 ? 74 : sum.netDelta < 0 ? 38 : 9
          );
          pdf.text(deltaStr, 18, y);
          pdf.setFont('helvetica', 'normal');
          pdf.setTextColor(15, 23, 42);
          pdf.text(
            pdfSafe(
              `${sum.symbolName}  (+${sum.added} / -${sum.removed} / ~${sum.modified})`
            ),
            36,
            y
          );
          y += 5;
        }
        y += 5;
      }
    }
  }

  // =========================================================================
  // 9. BOLIGNORM-KONTROLL (NEK 400-8-823)
  // =========================================================================
  if (options.includeBolignorm) {
    ensurePage('portrait');
    const pw = 210;
    const ph = 297;

    const allChecks = sortedFloors.flatMap((fl) =>
      evaluateFloorSocketNorms(
        fl,
        fl.background?.pixelsPerMeter || 80,
        project.customSymbols
      ).map((rc) => ({ floorName: fl.name, ...rc }))
    );
    addTocChapter(
      'Bolignorm-kontroll (NEK 400-8-823)',
      `${allChecks.length} romsone(r)`
    );

    drawSectionHeader(
      'Bolignorm-kontroll (NEK 400-8-823)',
      `${allChecks.length} romsone(r) kontrollert`
    );

    let y = 31;
    if (allChecks.length === 0) {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(9.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text('Ingen romsoner er definert i denne revisjonen.', 16, y + 4);
    } else {
      const drawNormHeader = () => {
        pdf.setFillColor(241, 245, 249);
        pdf.rect(14, y - 4, pw - 28, 7, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(15, 23, 42);
        pdf.text('Etasje', 16, y);
        pdf.text('Rom', 40, y);
        pdf.text('Romtype (gjenkjent)', 74, y);
        pdf.text('Areal', 124, y, { align: 'right' });
        pdf.text('Uttak / Krav', 158, y, { align: 'right' });
        pdf.text('Status', 194, y, { align: 'right' });
        y += 6;
      };
      drawNormHeader();

      for (const rc of allChecks) {
        if (y > ph - 20) {
          ensurePage('portrait');
          drawSectionHeader('Bolignorm-kontroll (forts.)', activeRevision.versionLabel);
          y = 31;
          drawNormHeader();
        }
        pdf.setDrawColor(226, 232, 240);
        pdf.line(14, y + 3.5, pw - 14, y + 3.5);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(71, 85, 105);
        pdf.text(pdfSafe(rc.floorName), 16, y + 1.2, { maxWidth: 22 });
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(15, 23, 42);
        pdf.text(pdfSafe(rc.roomName), 40, y + 1.2, { maxWidth: 32 });
        pdf.setFont('helvetica', 'normal');
        pdf.text(pdfSafe(rc.classification.label), 74, y + 1.2, { maxWidth: 38 });
        pdf.text(`${rc.areaM2.toFixed(1).replace('.', ',')} m²`, 124, y + 1.2, {
          align: 'right',
        });
        pdf.text(
          rc.requiredOutlets !== null
            ? `${rc.actualOutlets} / ${rc.requiredOutlets}`
            : `${rc.actualOutlets} / -`,
          158,
          y + 1.2,
          { align: 'right' }
        );
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(
          rc.status === 'ok' ? 22 : rc.status === 'missing' ? 180 : 100,
          rc.status === 'ok' ? 163 : rc.status === 'missing' ? 83 : 116,
          rc.status === 'ok' ? 74 : rc.status === 'missing' ? 9 : 139
        );
        pdf.text(
          rc.status === 'ok'
            ? 'OK'
            : rc.status === 'missing'
            ? `Mangler ${rc.missingOutlets}`
            : 'Ukjent',
          194,
          y + 1.2,
          { align: 'right' }
        );
        y += 6.5;
      }
      y += 4;
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(7.8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        'Dobbel stikkontakt = 2 uttak, enkel stikkontakt = 1 uttak. Minstekrav iht. NEK 400-8-823.',
        14,
        y
      );
    }
  }

  // =========================================================================
  // 10. UTSTYRS- OG PRODUKTLISTE (El-nr & kabelestimat)
  // =========================================================================
  if (options.includeProductList) {
    ensurePage('portrait');
    const pw = 210;
    const ph = 297;
    const { products, cables } = buildProductOrderList(
      activeRevision,
      project.customSymbols
    );
    addTocChapter(
      'Utstyrs- og produktliste (Materiell)',
      `${products.length} varelinje(r)`
    );

    drawSectionHeader(
      'Utstyrs- og produktliste (Materiell)',
      `${products.length} varelinje(r) | ${activeRevision.versionLabel}`
    );

    let y = 31;
    const drawProdHeader = () => {
      pdf.setFillColor(241, 245, 249);
      pdf.rect(14, y - 4, pw - 28, 7, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text('El-nr', 16, y);
      pdf.text('Utstyr / Symbol', 40, y);
      pdf.text('Plassering', 112, y);
      pdf.text('Antall', 194, y, { align: 'right' });
      y += 6;
    };
    drawProdHeader();

    for (const prod of products) {
      const locLines = pdf.splitTextToSize(pdfSafe(prod.locations.join('; ')), 66);
      const rowH = Math.max(6.5, locLines.length * 3.8 + 2.5);
      if (y + rowH > ph - 20) {
        ensurePage('portrait');
        drawSectionHeader('Utstyrs- og produktliste (forts.)', activeRevision.versionLabel);
        y = 31;
        drawProdHeader();
      }
      pdf.setDrawColor(226, 232, 240);
      pdf.line(14, y + rowH - 2, pw - 14, y + rowH - 2);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(prod.hasElNumber ? 15 : 148, prod.hasElNumber ? 23 : 163, prod.hasElNumber ? 42 : 184);
      pdf.text(pdfSafe(prod.elNumber || '-'), 16, y + 1.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
      pdf.text(pdfSafe(prod.productName), 40, y + 1.5, { maxWidth: 68 });
      pdf.setTextColor(71, 85, 105);
      pdf.setFontSize(7.5);
      pdf.text(locLines, 112, y + 1.5);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text(`${prod.quantity} stk`, 194, y + 1.5, { align: 'right' });
      y += rowH;
    }

    if (cables.length > 0) {
      y += 8;
      if (y > ph - 36) {
        ensurePage('portrait');
        drawSectionHeader('Kabelestimat', activeRevision.versionLabel);
        y = 31;
      }
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text('Estimert kabelforbruk (tegnet lengde i plan)', 14, y);
      y += 6;
      for (const c of cables) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor(51, 65, 85);
        pdf.text(
          pdfSafe(
            `${c.cableType} (${c.installationType === 'concealed' ? 'Skjult' : 'Åpent'}) - ${c.segmentCount} strekk`
          ),
          16,
          y
        );
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(15, 23, 42);
        pdf.text(`~ ${Math.ceil(c.estimatedMeters)} m`, 194, y, { align: 'right' });
        y += 5.5;
      }
    }
  }

  // =========================================================================
  // 11. TEGN KOMPLETT INNHOLDSFORTEGNELSE MED SIDETALL OG KLIKKBARE LENKER
  // =========================================================================
  const totalPages = pdf.getNumberOfPages();

  if (tocPageNumber !== null) {
    pdf.setPage(tocPageNumber);
    const pw = 210;
    const ph = 297;

    drawSectionHeader(
      'Innholdsfortegnelse',
      `${totalPages} sider | ${activeRevision.versionLabel}`
    );

    let y = 31;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      pdfSafe('Klikk på et kapittel eller en etasje under for å hoppe direkte til siden.'),
      14,
      y
    );
    y += 7;

    if (tocEntries.length === 0) {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(9.5);
      pdf.text('Ingen kapitler ble valgt for dokumentasjonen.', 14, y + 4);
    } else {
      // Adaptive spacing so even projects with many floors never clip any TOC entry
      const availH = ph - 18 - y;
      const weightedRows = tocEntries.reduce(
        (sum, e) => sum + (e.level === 1 ? 1.25 : 0.85),
        0
      );
      const scale = Math.min(1, availH / Math.max(1, weightedRows * 8.2));
      const rowH1 = Math.max(6.2, 9.8 * scale);
      const rowH2 = Math.max(5.0, 6.8 * scale);
      const fontSize1 = scale < 0.78 ? 9.2 : 10.5;
      const fontSize2 = scale < 0.78 ? 8.2 : 9.2;

      for (const entry of tocEntries) {
        const isMain = entry.level === 1;
        const rowH = isMain ? rowH1 : rowH2;
        const leftX = isMain ? 16 : 25;
        const titleX = isMain ? 26 : 36;
        const rightEdge = pw - 16;

        // Subtle divider / highlight for main chapters
        if (isMain) {
          pdf.setFillColor(248, 250, 252);
          pdf.rect(14, y - rowH * 0.62, pw - 28, rowH * 0.92, 'F');
          pdf.setDrawColor(226, 232, 240);
          pdf.setLineWidth(0.2);
          pdf.line(14, y + rowH * 0.3, pw - 14, y + rowH * 0.3);
        }

        // Chapter / sub-chapter number
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(isMain ? fontSize1 : fontSize2);
        pdf.setTextColor(37, 99, 235);
        pdf.text(pdfSafe(entry.number), leftX, y);

        // Title + optional detail
        pdf.setFont('helvetica', isMain ? 'bold' : 'normal');
        pdf.setFontSize(isMain ? fontSize1 : fontSize2);
        pdf.setTextColor(isMain ? 15 : 51, isMain ? 23 : 65, isMain ? 42 : 85);
        const titleText = pdfSafe(entry.title);
        const pageLabel = `Side ${entry.pageNumber}`;
        const pageLabelW = pdf.getTextWidth(pageLabel);
        const maxTitleW = rightEdge - titleX - pageLabelW - 14;
        const displayTitle =
          pdf.getTextWidth(titleText) > maxTitleW
            ? pdf.splitTextToSize(titleText, maxTitleW)[0]
            : titleText;
        pdf.text(displayTitle, titleX, y);

        let afterTextX = titleX + pdf.getTextWidth(displayTitle);

        if (entry.detail) {
          const detailStr = pdfSafe(`  (${entry.detail})`);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(Math.max(7.2, (isMain ? fontSize1 : fontSize2) - 1.4));
          pdf.setTextColor(100, 116, 139);
          const detailW = pdf.getTextWidth(detailStr);
          if (afterTextX + detailW + 8 < rightEdge - pageLabelW) {
            pdf.text(detailStr, afterTextX, y);
            afterTextX += detailW;
          }
        }

        // Dotted leader line between title and page number
        const leaderStart = afterTextX + 3;
        const leaderEnd = rightEdge - pageLabelW - 3;
        if (leaderEnd > leaderStart + 4) {
          pdf.setDrawColor(203, 213, 225);
          pdf.setLineWidth(0.25);
          for (let dx = leaderStart; dx < leaderEnd; dx += 2.2) {
            pdf.line(dx, y - 0.6, dx + 0.5, y - 0.6);
          }
        }

        // Right-aligned page number
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(isMain ? fontSize1 - 0.5 : fontSize2 - 0.2);
        pdf.setTextColor(37, 99, 235);
        pdf.text(pageLabel, rightEdge, y, { align: 'right' });

        // Internal clickable PDF link across the entire row!
        pdf.link(14, y - rowH * 0.62, pw - 28, rowH * 0.94, {
          pageNumber: entry.pageNumber,
        });

        y += rowH;
      }
    }
  }

  // Add native PDF sidebar bookmarks (Outline) so viewers like Chrome/Adobe also show clickable TOC
  try {
    const outlineApi = (pdf as unknown as {
      outline?: {
        add: (
          parent: unknown,
          title: string,
          options: { pageNumber: number }
        ) => unknown;
      };
    }).outline;
    if (outlineApi && typeof outlineApi.add === 'function') {
      if (options.includeCover) {
        outlineApi.add(null, 'Forside', { pageNumber: 1 });
      }
      if (tocPageNumber !== null) {
        outlineApi.add(null, 'Innholdsfortegnelse', { pageNumber: tocPageNumber });
      }
      let lastParentNode: unknown = null;
      for (const entry of tocEntries) {
        if (entry.level === 1) {
          lastParentNode = outlineApi.add(
            null,
            pdfSafe(`${entry.number}. ${entry.title}`),
            { pageNumber: entry.pageNumber }
          );
        } else {
          outlineApi.add(
            lastParentNode,
            pdfSafe(`${entry.number} ${entry.title}`),
            { pageNumber: entry.pageNumber }
          );
        }
      }
    }
  } catch {
    // Outline API optional in some environments; links on TOC page still work
  }

  // Stamp running page numbers on every non-cover page
  for (let p = 1; p <= totalPages; p++) {
    if (coverPageIndices.has(p)) continue;
    pdf.setPage(p);
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.3);
    pdf.line(14, ph - 10, pw - 14, ph - 10);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      pdfSafe(
        `${settings.companyName || 'Installasjonsplan'} | ${settings.projectName || ''} (${activeRevision.versionLabel})`
      ),
      14,
      ph - 6
    );
    pdf.text(`Side ${p} av ${totalPages}`, pw - 14, ph - 6, { align: 'right' });
  }

  const safeProj = (settings.projectName || 'Installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeRev = activeRevision.versionLabel.toLowerCase().replace(/\s+/g, '-');
  const filename = `${safeProj || 'installasjonsplan'}-dokumentasjon-${safeRev}.pdf`;

  pdf.save(filename);

  return {
    filename,
    pageCount: totalPages,
    message: `Eksporterte komplett dokumentasjon (${totalPages} sider) til ${filename}.`,
  };
}
