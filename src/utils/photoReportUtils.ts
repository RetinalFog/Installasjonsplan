import { jsPDF } from 'jspdf';
import {
  CustomSymbol,
  FloorPlan,
  PlacedSymbol,
  ProjectSettings,
  Revision,
  SYMBOL_PHOTO_CATEGORIES,
  SymbolPhoto,
  SymbolPhotoCategory,
} from '../types/project';
import { findSymbolDefinition } from '../data/symbols';
import {
  formatNorwegianDate,
  formatNorwegianDateTime,
  getWallBezierControlPoint,
  isCurvedWall,
} from './geometryUtils';
import { getFloorContentBounds } from './printUtils';
import { ExportActionResult } from './exportUtils';
import { escapeHtmlAttr, toSafeHtmlImageAttr } from './sanitizeUtils';

export interface PhotoReportEntry {
  index: number;
  floor: FloorPlan;
  symbol: PlacedSymbol;
  symbolName: string;
  photo: SymbolPhoto;
  categoryLabel: string;
  categoryColor: string;
}

export interface PhotoReportOptions {
  floorId: string | 'all';
  category: SymbolPhotoCategory | 'all';
  includeMiniMap: boolean;
  includeInspectionData: boolean;
}

export function getPhotoCategoryMeta(category: SymbolPhotoCategory): {
  label: string;
  color: string;
} {
  const found = SYMBOL_PHOTO_CATEGORIES.find((c) => c.id === category);
  return found
    ? { label: found.label, color: found.color }
    : { label: 'Annet', color: '#475569' };
}

/**
 * Komprimerer et opplastet bilde eller mobilkamera-foto i nettleseren (maks 1200 px, JPEG 0.76)
 * slik at bilder forblir skarpe for A4-rapporter uten å fylle opp lagringsplassen.
 */
export function compressPhotoFile(
  file: File,
  maxDimension = 1200,
  quality = 0.76
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Kunne ikke lese bildefilen.'));
    reader.onload = () => {
      const rawUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('Ugyldig bildeformat.'));
      img.onload = () => {
        const natW = img.naturalWidth || 800;
        const natH = img.naturalHeight || 600;
        const scale = Math.min(1, maxDimension / Math.max(natW, natH));
        const targetW = Math.max(1, Math.round(natW * scale));
        const targetH = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Samler alle bilder i aktiv revisjon på tvers av etasjer (med valgfri filtrering på etasje og kategori).
 */
export function collectRevisionPhotoEntries(
  revision: Revision,
  customSymbols: CustomSymbol[],
  filter?: { floorId?: string | 'all'; category?: SymbolPhotoCategory | 'all' }
): PhotoReportEntry[] {
  const entries: PhotoReportEntry[] = [];
  const sortedFloors = [...revision.floors].sort((a, b) => a.levelIndex - b.levelIndex);

  for (const floor of sortedFloors) {
    if (filter?.floorId && filter.floorId !== 'all' && floor.id !== filter.floorId) {
      continue;
    }
    for (const sym of floor.symbols) {
      const photos = sym.photos || [];
      if (photos.length === 0) continue;
      const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
      const symbolName = def?.name || sym.symbolTypeId;

      for (const photo of photos) {
        if (filter?.category && filter.category !== 'all' && photo.category !== filter.category) {
          continue;
        }
        const cat = getPhotoCategoryMeta(photo.category);
        entries.push({
          index: entries.length + 1,
          floor,
          symbol: sym,
          symbolName,
          photo,
          categoryLabel: cat.label,
          categoryColor: cat.color,
        });
      }
    }
  }

  return entries;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function computeMiniMapTransform(
  floor: FloorPlan,
  targetSymbol: PlacedSymbol,
  width: number,
  height: number
) {
  const bounds = getFloorContentBounds(floor, {
    includeTitleBlock: false,
    includeBackground: true,
  });

  // Always make sure target symbol itself is comfortably inside bounds
  const minX = Math.min(bounds.minX, targetSymbol.x - 45);
  const minY = Math.min(bounds.minY, targetSymbol.y - 45);
  const maxX = Math.max(bounds.maxX, targetSymbol.x + 45);
  const maxY = Math.max(bounds.maxY, targetSymbol.y + 45);

  const worldW = Math.max(80, maxX - minX);
  const worldH = Math.max(80, maxY - minY);
  const pad = 16;
  const scale = Math.min((width - pad * 2) / worldW, (height - pad * 2) / worldH);
  const offsetX = (width - worldW * scale) / 2 - minX * scale;
  const offsetY = (height - worldH * scale) / 2 - minY * scale;

  const tx = (wx: number) => wx * scale + offsetX;
  const ty = (wy: number) => wy * scale + offsetY;

  return { scale, tx, ty };
}

/**
 * Genererer en skarp, vektorbasert SVG-byggskisse (minikart) av etasjen
 * med tydelig rød markering på nøyaktig hvor den dokumenterte komponenten står.
 */
export function buildFloorMiniMapSvg(
  floor: FloorPlan,
  targetSymbol: PlacedSymbol,
  options?: { width?: number; height?: number; markerLabel?: string }
): string {
  const width = options?.width ?? 240;
  const height = options?.height ?? 168;
  const { scale, tx, ty } = computeMiniMapTransform(floor, targetSymbol, width, height);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="display:block;width:100%;height:auto;background:#f8fafc;border-radius:8px;border:1px solid #cbd5e1;">`
  );

  // Subtle background PDF/image if present
  const safeBgHref = toSafeHtmlImageAttr(floor.background?.dataUrl);
  if (safeBgHref && floor.background && floor.background.width > 0) {
    const bx = tx(floor.background.x || 0);
    const by = ty(floor.background.y || 0);
    const bw = floor.background.width * scale;
    const bh = floor.background.height * scale;
    parts.push(
      `<image href="${safeBgHref}" x="${bx.toFixed(1)}" y="${by.toFixed(
        1
      )}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" opacity="0.34" preserveAspectRatio="none" />`
    );
  }

  // Walls
  for (const w of floor.walls) {
    const sw = Math.max(1.6, Math.min(4.5, w.thickness * scale));
    if (isCurvedWall(w)) {
      const cp = getWallBezierControlPoint(w);
      parts.push(
        `<path d="M ${tx(w.points[0]).toFixed(1)} ${ty(w.points[1]).toFixed(1)} Q ${tx(
          cp.x
        ).toFixed(1)} ${ty(cp.y).toFixed(1)} ${tx(w.points[2]).toFixed(1)} ${ty(
          w.points[3]
        ).toFixed(1)}" fill="none" stroke="#1e293b" stroke-width="${sw.toFixed(
          1
        )}" stroke-linecap="round" />`
      );
    } else {
      parts.push(
        `<line x1="${tx(w.points[0]).toFixed(1)}" y1="${ty(w.points[1]).toFixed(
          1
        )}" x2="${tx(w.points[2]).toFixed(1)}" y2="${ty(w.points[3]).toFixed(
          1
        )}" stroke="#1e293b" stroke-width="${sw.toFixed(1)}" stroke-linecap="square" />`
      );
    }
  }

  // Openings (doors & windows)
  for (const op of floor.openings) {
    const ox = tx(op.x);
    const oy = ty(op.y);
    const halfW = Math.max(3, (op.width * scale) / 2);
    const rad = (op.rotation * Math.PI) / 180;
    const dx = Math.cos(rad) * halfW;
    const dy = Math.sin(rad) * halfW;
    parts.push(
      `<line x1="${(ox - dx).toFixed(1)}" y1="${(oy - dy).toFixed(1)}" x2="${(
        ox + dx
      ).toFixed(1)}" y2="${(oy + dy).toFixed(1)}" stroke="${
        op.type === 'window' ? '#0284c7' : '#ffffff'
      }" stroke-width="${op.type === 'window' ? '2.2' : '3.0'}" />`
    );
  }

  // Other symbols as subtle gray context dots
  for (const sym of floor.symbols) {
    if (sym.id === targetSymbol.id) continue;
    parts.push(
      `<circle cx="${tx(sym.x).toFixed(1)}" cy="${ty(sym.y).toFixed(
        1
      )}" r="2.2" fill="#94a3b8" opacity="0.7" />`
    );
  }

  // Target component marker (high-contrast red target ring + crosshair + pin)
  const mx = tx(targetSymbol.x);
  const my = ty(targetSymbol.y);
  parts.push(
    `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(
      1
    )}" r="15" fill="rgba(220,38,38,0.16)" stroke="#dc2626" stroke-width="1.6" stroke-dasharray="3 2" />`
  );
  parts.push(
    `<line x1="${(mx - 19).toFixed(1)}" y1="${my.toFixed(1)}" x2="${(mx - 7).toFixed(
      1
    )}" y2="${my.toFixed(1)}" stroke="#dc2626" stroke-width="1.4" />`
  );
  parts.push(
    `<line x1="${(mx + 7).toFixed(1)}" y1="${my.toFixed(1)}" x2="${(mx + 19).toFixed(
      1
    )}" y2="${my.toFixed(1)}" stroke="#dc2626" stroke-width="1.4" />`
  );
  parts.push(
    `<line x1="${mx.toFixed(1)}" y1="${(my - 19).toFixed(1)}" x2="${mx.toFixed(
      1
    )}" y2="${(my - 7).toFixed(1)}" stroke="#dc2626" stroke-width="1.4" />`
  );
  parts.push(
    `<line x1="${mx.toFixed(1)}" y1="${(my + 7).toFixed(1)}" x2="${mx.toFixed(
      1
    )}" y2="${(my + 19).toFixed(1)}" stroke="#dc2626" stroke-width="1.4" />`
  );
  parts.push(
    `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(
      1
    )}" r="5" fill="#dc2626" stroke="#ffffff" stroke-width="1.8" />`
  );

  // Optional short label badge near marker (e.g. "#1" or circuit)
  if (options?.markerLabel) {
    const lbl = escapeXml(options.markerLabel);
    const pillW = Math.max(22, lbl.length * 6.5 + 10);
    const lx = mx + 12 + pillW > width - 4 ? mx - 12 - pillW : mx + 12;
    const ly = my - 20 < 20 ? my + 8 : my - 20;
    parts.push(
      `<rect x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(
        1
      )}" height="15" rx="4" fill="#dc2626" />`
    );
    parts.push(
      `<text x="${(lx + pillW / 2).toFixed(1)}" y="${(ly + 10.5).toFixed(
        1
      )}" text-anchor="middle" font-family="sans-serif" font-size="9" font-weight="700" fill="#ffffff">${lbl}</text>`
    );
  }

  // Floor badge in top-left corner
  const floorTag = escapeXml(
    targetSymbol.metadata.room
      ? `${floor.name} · ${targetSymbol.metadata.room}`
      : floor.name
  );
  const tagW = Math.min(width - 12, Math.max(54, floorTag.length * 5.6 + 12));
  parts.push(
    `<rect x="6" y="6" width="${tagW.toFixed(
      1
    )}" height="16" rx="4" fill="rgba(15,23,42,0.84)" />`
  );
  parts.push(
    `<text x="12" y="17" font-family="sans-serif" font-size="9" font-weight="700" fill="#ffffff">${floorTag}</text>`
  );

  parts.push('</svg>');
  return parts.join('');
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Rendrer samme byggskisse (minikart) til høyoppløselig PNG for direkte innfelling i jsPDF (A4-rapport).
 */
export async function renderFloorMiniMapPng(
  floor: FloorPlan,
  targetSymbol: PlacedSymbol,
  options?: { widthPx?: number; heightPx?: number; markerLabel?: string }
): Promise<string> {
  const width = options?.widthPx ?? 480;
  const height = options?.heightPx ?? 336;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Light slate architectural background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  const { scale, tx, ty } = computeMiniMapTransform(floor, targetSymbol, width, height);

  // Faint background PDF/image if present
  if (floor.background?.dataUrl && floor.background.width > 0) {
    const bgImg = await loadHtmlImage(floor.background.dataUrl);
    if (bgImg) {
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.drawImage(
        bgImg,
        tx(floor.background.x || 0),
        ty(floor.background.y || 0),
        floor.background.width * scale,
        floor.background.height * scale
      );
      ctx.restore();
    }
  }

  // Walls
  ctx.strokeStyle = '#1e293b';
  for (const w of floor.walls) {
    ctx.lineCap = isCurvedWall(w) ? 'round' : 'square';
    ctx.lineWidth = Math.max(3, Math.min(8, w.thickness * scale));
    ctx.beginPath();
    ctx.moveTo(tx(w.points[0]), ty(w.points[1]));
    if (isCurvedWall(w)) {
      const cp = getWallBezierControlPoint(w);
      ctx.quadraticCurveTo(tx(cp.x), ty(cp.y), tx(w.points[2]), ty(w.points[3]));
    } else {
      ctx.lineTo(tx(w.points[2]), ty(w.points[3]));
    }
    ctx.stroke();
  }

  // Openings
  for (const op of floor.openings) {
    const ox = tx(op.x);
    const oy = ty(op.y);
    const halfW = Math.max(6, (op.width * scale) / 2);
    const rad = (op.rotation * Math.PI) / 180;
    const dx = Math.cos(rad) * halfW;
    const dy = Math.sin(rad) * halfW;
    ctx.strokeStyle = op.type === 'window' ? '#0284c7' : '#ffffff';
    ctx.lineWidth = op.type === 'window' ? 4.2 : 5.5;
    ctx.beginPath();
    ctx.moveTo(ox - dx, oy - dy);
    ctx.lineTo(ox + dx, oy + dy);
    ctx.stroke();
  }

  // Other symbols as subtle context dots
  ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
  for (const sym of floor.symbols) {
    if (sym.id === targetSymbol.id) continue;
    ctx.beginPath();
    ctx.arc(tx(sym.x), ty(sym.y), 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Target component red marker
  const mx = tx(targetSymbol.x);
  const my = ty(targetSymbol.y);

  ctx.save();
  ctx.fillStyle = 'rgba(220, 38, 38, 0.16)';
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.arc(mx, my, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Crosshair ticks
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(mx - 36, my);
  ctx.lineTo(mx - 13, my);
  ctx.moveTo(mx + 13, my);
  ctx.lineTo(mx + 36, my);
  ctx.moveTo(mx, my - 36);
  ctx.lineTo(mx, my - 13);
  ctx.moveTo(mx, my + 13);
  ctx.lineTo(mx, my + 36);
  ctx.stroke();

  // Solid center pin
  ctx.fillStyle = '#dc2626';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(mx, my, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Marker tag
  if (options?.markerLabel) {
    ctx.font = 'bold 17px sans-serif';
    const textW = ctx.measureText(options.markerLabel).width;
    const pillW = Math.max(42, textW + 18);
    const pillH = 26;
    const lx = mx + 22 + pillW > width - 8 ? mx - 22 - pillW : mx + 22;
    const ly = my - 36 < 38 ? my + 14 : my - 36;
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.roundRect(lx, ly, pillW, pillH, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.markerLabel, lx + pillW / 2, ly + pillH / 2 + 0.5);
  }

  // Top-left floor pill
  const floorLabel = targetSymbol.metadata.room
    ? `${floor.name} · ${targetSymbol.metadata.room}`
    : floor.name;
  ctx.font = 'bold 17px sans-serif';
  const flW = Math.min(width - 20, ctx.measureText(floorLabel).width + 20);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.beginPath();
  ctx.roundRect(10, 10, flW, 28, 6);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(floorLabel, 20, 24.5, flW - 18);

  // Clean outer border
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  return canvas.toDataURL('image/png');
}

function getImageNaturalSize(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({ w: img.naturalWidth || 4, h: img.naturalHeight || 3 });
    img.onerror = () => resolve({ w: 4, h: 3 });
    img.src = dataUrl;
  });
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [37, 99, 235];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [Number.isFinite(r) ? r : 37, Number.isFinite(g) ? g : 99, Number.isFinite(b) ? b : 235];
}

/**
 * Eksporterer en profesjonell, flersidig A4 Bildedokumentasjonsrapport direkte som PDF (jsPDF)
 * med bilde, byggskisse (minikart med rød markering) og sluttkontroll-/punktdata.
 */
export async function exportPhotoReportPdf(
  settings: ProjectSettings,
  revision: Revision,
  entries: PhotoReportEntry[],
  options: PhotoReportOptions
): Promise<ExportActionResult> {
  if (entries.length === 0) {
    return {
      status: 'exported',
      message: 'Fant ingen bilder å ta med i rapporten for valgt filter.',
    };
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 12;
  const contentW = pageW - margin * 2;
  const generatedDate = formatNorwegianDate(new Date().toISOString());

  const uniqueSymbols = new Set(entries.map((e) => e.symbol.id)).size;

  const drawPageHeader = async (isFirstPage: boolean): Promise<number> => {
    let y = margin;
    if (isFirstPage) {
      let textStartX = margin;
      if (settings.companyLogoDataUrl) {
        try {
          const logoDim = await getImageNaturalSize(settings.companyLogoDataUrl);
          const maxLogoW = 34;
          const maxLogoH = 15;
          const ratio = Math.min(maxLogoW / logoDim.w, maxLogoH / logoDim.h);
          const lw = logoDim.w * ratio;
          const lh = logoDim.h * ratio;
          const fmt = settings.companyLogoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
          doc.addImage(settings.companyLogoDataUrl, fmt, margin, y, lw, lh);
          textStartX = margin + lw + 4;
        } catch {
          // Ignore unreadable logo
        }
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(15, 23, 42);
      doc.text('BILDEDOKUMENTASJON', textStartX, y + 5.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${settings.companyName || 'Installasjonsplan'} · ${settings.projectName || 'Prosjekt'}${
          settings.projectNumber ? ` (#${settings.projectNumber})` : ''
        }`,
        textStartX,
        y + 10.5
      );
      if (settings.address) {
        doc.text(settings.address, textStartX, y + 14.5);
      }

      // Right-aligned meta block
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`Revisjon: ${revision.versionLabel}`, pageW - margin, y + 4.5, {
        align: 'right',
      });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(`Dato: ${generatedDate}`, pageW - margin, y + 9, { align: 'right' });
      doc.text(
        `${entries.length} bilder · ${uniqueSymbols} punkter`,
        pageW - margin,
        y + 13.5,
        { align: 'right' }
      );

      y += 18;
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.5);
      doc.line(margin, y, pageW - margin, y);
      return y + 5;
    }

    // Compact continuation header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Bildedokumentasjon – ${settings.projectName || 'Installasjonsplan'} (${revision.versionLabel})`,
      margin,
      y + 3
    );
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(generatedDate, pageW - margin, y + 3, { align: 'right' });
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(margin, y + 5.5, pageW - margin, y + 5.5);
    return y + 9;
  };

  let curY = await drawPageHeader(true);
  const cardGap = 6;
  const cardH = 114; // Fits 2 roomy, high-impact cards cleanly per A4 page!

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];

    if (curY + cardH > pageH - 14) {
      doc.addPage('a4', 'portrait');
      curY = await drawPageHeader(false);
    }

    // Card outer box
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, curY, contentW, cardH, 2.5, 2.5, 'FD');

    // Card top header strip
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, curY, contentW, 11, 2.5, 2.5, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, curY + 11, margin + contentW, curY + 11);

    // Number badge + Symbol name + Floor/Room
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin + 3, curY + 2.3, 9.5, 6.4, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(`#${entry.index}`, margin + 7.75, curY + 6.7, { align: 'center' });

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    const titleStr = `${entry.symbolName}`;
    doc.text(titleStr, margin + 15, curY + 6.7);

    const subLoc = [
      entry.floor.name,
      entry.symbol.metadata.room ? `Rom: ${entry.symbol.metadata.room}` : '',
      entry.symbol.metadata.circuit ? `Kurs: ${entry.symbol.metadata.circuit}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    // Category pill on right side of header
    const [cr, cg, cb] = hexToRgb(entry.categoryColor);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const catW = Math.min(48, doc.getTextWidth(entry.categoryLabel) + 7);
    doc.setFillColor(cr, cg, cb);
    doc.roundedRect(margin + contentW - catW - 3, curY + 2.5, catW, 6, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text(
      entry.categoryLabel,
      margin + contentW - catW / 2 - 3,
      curY + 6.5,
      { align: 'center' }
    );

    // Subtle location line right under title if space, or inside body
    const bodyTop = curY + 13.5;
    const mediaH = 74;

    // Photo box (left ~58% if miniMap enabled, else full width)
    const photoBoxX = margin + 3.5;
    const photoBoxW = options.includeMiniMap ? 104 : contentW - 7;

    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(photoBoxX, bodyTop, photoBoxW, mediaH, 1.5, 1.5, 'FD');

    try {
      const pDim = await getImageNaturalSize(entry.photo.dataUrl);
      const padImg = 1.5;
      const availW = photoBoxW - padImg * 2;
      const availH = mediaH - padImg * 2;
      const ratio = Math.min(availW / pDim.w, availH / pDim.h);
      const drawW = pDim.w * ratio;
      const drawH = pDim.h * ratio;
      const dx = photoBoxX + (photoBoxW - drawW) / 2;
      const dy = bodyTop + (mediaH - drawH) / 2;
      const fmt = entry.photo.dataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(entry.photo.dataUrl, fmt, dx, dy, drawW, drawH, undefined, 'FAST');
    } catch {
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text('Bilde kunne ikke leses', photoBoxX + photoBoxW / 2, bodyTop + mediaH / 2, {
        align: 'center',
      });
    }

    // Mini floor-plan locator sketch on the right
    if (options.includeMiniMap) {
      const mapBoxX = photoBoxX + photoBoxW + 4;
      const mapBoxW = margin + contentW - 3.5 - mapBoxX;
      const mapTitleH = 5;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`Plassering i bygg (${entry.floor.name})`, mapBoxX, bodyTop + 3.2);

      const mapImgH = mediaH - mapTitleH;
      const miniMapPng = await renderFloorMiniMapPng(entry.floor, entry.symbol, {
        widthPx: 480,
        heightPx: Math.round((480 * mapImgH) / mapBoxW),
        markerLabel: `#${entry.index}`,
      });
      if (miniMapPng) {
        doc.addImage(
          miniMapPng,
          'PNG',
          mapBoxX,
          bodyTop + mapTitleH,
          mapBoxW,
          mapImgH,
          undefined,
          'FAST'
        );
      }
    }

    // Footer metadata strip inside card
    const metaTop = bodyTop + mediaH + 3.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(30, 41, 59);
    const captionLine = entry.photo.caption?.trim()
      ? entry.photo.caption.trim()
      : `${entry.categoryLabel} – ${entry.symbolName}`;
    const wrappedCaption = doc.splitTextToSize(captionLine, contentW - 7).slice(0, 2);
    doc.text(wrappedCaption, margin + 3.5, metaTop + 2.5);

    const detailLineY = metaTop + (wrappedCaption.length > 1 ? 10.5 : 7.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);

    const techParts = [
      subLoc,
      entry.symbol.metadata.elNumber ? `El-nr: ${entry.symbol.metadata.elNumber}` : '',
      entry.symbol.metadata.heightCm ? `Høyde: ${entry.symbol.metadata.heightCm} cm` : '',
      entry.symbol.metadata.changeTag ? `Tillegg: ${entry.symbol.metadata.changeTag}` : '',
      `Tatt: ${formatNorwegianDateTime(entry.photo.takenAt)}`,
    ].filter(Boolean);
    doc.text(techParts.join('  ·  '), margin + 3.5, detailLineY, {
      maxWidth: contentW - 7,
    });

    if (options.includeInspectionData) {
      const insp = entry.symbol.inspection;
      const statusText =
        insp.status === 'pass'
          ? 'Sluttkontroll: GODKJENT'
          : insp.status === 'fail'
          ? 'Sluttkontroll: AVVIK'
          : 'Sluttkontroll: Ikke målt';
      const meas = [
        insp.continuityOhm ? `Kontinuitet: ${insp.continuityOhm} Ohm` : '',
        insp.ikMinAmp ? `Ik2pmin: ${insp.ikMinAmp} A` : '',
        insp.ikMaxAmp ? `Ik3pmax: ${insp.ikMaxAmp} A` : '',
        insp.insulationMOhm ? `Isolasjon: ${insp.insulationMOhm} MOhm` : '',
        insp.rcdMs ? `JFB: ${insp.rcdMs} ms` : '',
      ].filter(Boolean);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      if (insp.status === 'pass') doc.setTextColor(5, 150, 105);
      else if (insp.status === 'fail') doc.setTextColor(220, 38, 38);
      else doc.setTextColor(100, 116, 139);

      const inspStr = meas.length > 0 ? `${statusText}  (${meas.join(' · ')})` : statusText;
      doc.text(inspStr, margin + 3.5, detailLineY + 5, { maxWidth: contentW - 7 });
    }

    curY += cardH + cardGap;
  }

  // Page numbers on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Generert av Installasjonsplan · ${settings.projectName || 'Prosjekt'}`,
      margin,
      pageH - 6
    );
    doc.text(`Side ${p} av ${totalPages}`, pageW - margin, pageH - 6, {
      align: 'right',
    });
  }

  const safeProj = (settings.projectName || 'installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeRev = revision.versionLabel.toLowerCase().replace(/\s+/g, '-');
  const fileName = `bildedokumentasjon-${safeProj}-${safeRev}.pdf`;
  doc.save(fileName);

  return {
    status: 'exported',
    message: `Eksporterte bildedokumentasjon «${fileName}» (${entries.length} bilder på ${totalPages} side${
      totalPages > 1 ? 'r' : ''
    }).`,
  };
}

/**
 * Genererer en utskriftsklar HTML-rapport over alle bilder med vektor-byggskisse ved hvert bilde.
 */
export function exportPhotoReportHtml(
  settings: ProjectSettings,
  revision: Revision,
  entries: PhotoReportEntry[],
  options: PhotoReportOptions,
  mode: 'print' | 'download' = 'print'
): ExportActionResult {
  if (entries.length === 0) {
    return {
      status: 'exported',
      message: 'Fant ingen bilder å ta med i rapporten for valgt filter.',
    };
  }

  const generatedDate = formatNorwegianDate(new Date().toISOString());
  const uniqueSymbols = new Set(entries.map((e) => e.symbol.id)).size;

  const cardsHtml = entries
    .map((entry) => {
      const miniMapSvg = options.includeMiniMap
        ? buildFloorMiniMapSvg(entry.floor, entry.symbol, {
            width: 240,
            height: 174,
            markerLabel: `#${entry.index}`,
          })
        : '';

      const insp = entry.symbol.inspection;
      const inspBadge =
        insp.status === 'pass'
          ? '<span class="insp pass">Sluttkontroll: Godkjent</span>'
          : insp.status === 'fail'
          ? '<span class="insp fail">Sluttkontroll: Avvik</span>'
          : '<span class="insp pend">Sluttkontroll: Ikke målt</span>';

      const meas = [
        insp.continuityOhm ? `Kontinuitet: ${escapeXml(insp.continuityOhm)} Ω` : '',
        insp.ikMinAmp ? `Ik2pmin: ${escapeXml(insp.ikMinAmp)} A` : '',
        insp.ikMaxAmp ? `Ik3pmax: ${escapeXml(insp.ikMaxAmp)} A` : '',
        insp.insulationMOhm ? `Isolasjon: ${escapeXml(insp.insulationMOhm)} MΩ` : '',
        insp.rcdMs ? `JFB: ${escapeXml(insp.rcdMs)} ms` : '',
      ].filter(Boolean);

      return `
      <article class="card">
        <div class="card-head">
          <div class="card-title">
            <span class="num">#${entry.index}</span>
            <strong>${escapeXml(entry.symbolName)}</strong>
            <span class="loc">${escapeXml(entry.floor.name)}${
        entry.symbol.metadata.room ? ` · ${escapeXml(entry.symbol.metadata.room)}` : ''
      }</span>
          </div>
          <span class="cat" style="background:${escapeHtmlAttr(entry.categoryColor)}">${escapeXml(
        entry.categoryLabel
      )}</span>
        </div>

        <div class="card-media ${options.includeMiniMap ? 'with-map' : ''}">
          <div class="photo-wrap">
            ${
              toSafeHtmlImageAttr(entry.photo.dataUrl)
                ? `<img src="${toSafeHtmlImageAttr(entry.photo.dataUrl)}" alt="${escapeXml(
                    entry.photo.caption || entry.symbolName
                  )}" />`
                : '<span style="font-size:12px;color:#64748b">Ugyldig bildeformat</span>'
            }
          </div>
          ${
            options.includeMiniMap
              ? `<div class="map-wrap">
                  <div class="map-label">Plassering i bygg (${escapeXml(entry.floor.name)})</div>
                  ${miniMapSvg}
                 </div>`
              : ''
          }
        </div>

        <div class="card-meta">
          ${
            entry.photo.caption
              ? `<div class="caption">${escapeXml(entry.photo.caption)}</div>`
              : ''
          }
          <div class="meta-row">
            ${
              entry.symbol.metadata.circuit
                ? `<span><strong>Kurs:</strong> ${escapeXml(entry.symbol.metadata.circuit)}</span>`
                : ''
            }
            ${
              entry.symbol.metadata.elNumber
                ? `<span><strong>El-nr:</strong> ${escapeXml(entry.symbol.metadata.elNumber)}</span>`
                : ''
            }
            ${
              entry.symbol.metadata.heightCm
                ? `<span><strong>Høyde:</strong> ${escapeHtmlAttr(entry.symbol.metadata.heightCm)} cm</span>`
                : ''
            }
            ${
              entry.symbol.metadata.changeTag
                ? `<span><strong>Tillegg:</strong> ${escapeXml(
                    entry.symbol.metadata.changeTag
                  )}</span>`
                : ''
            }
            <span><strong>Tatt:</strong> ${escapeXml(
              formatNorwegianDateTime(entry.photo.takenAt)
            )}</span>
          </div>
          ${
            options.includeInspectionData
              ? `<div class="insp-row">${inspBadge}${
                  meas.length > 0
                    ? `<span class="meas">${meas.join(' · ')}</span>`
                    : ''
                }</div>`
              : ''
          }
        </div>
      </article>`;
    })
    .join('\n');

  const safeLogoSrc = toSafeHtmlImageAttr(settings.companyLogoDataUrl);
  const html = `<!doctype html>
<html lang="nb">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
  <title>Bildedokumentasjon – ${escapeXml(settings.projectName || 'Installasjonsplan')}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f1f5f9; color: #0f172a; margin: 0; padding: 20px; }
    .toolbar { max-width: 920px; margin: 0 auto 14px; display: flex; justify-content: flex-end; gap: 10px; }
    .btn { background: #1d4ed8; color: #fff; border: none; padding: 10px 16px; border-radius: 8px; font-weight: 600; font-size: 13px; cursor: pointer; }
    .btn:hover { background: #1e40af; }
    .sheet { max-width: 920px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; box-shadow: 0 4px 20px rgba(15,23,42,0.06); }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 20px; gap: 16px; }
    .logo { max-height: 48px; max-width: 150px; object-fit: contain; margin-bottom: 6px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .meta { font-size: 12px; color: #475569; line-height: 1.55; }
    .cards { display: flex; flex-direction: column; gap: 18px; }
    .card { border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden; break-inside: avoid; page-break-inside: avoid; background: #fff; }
    .card-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 14px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }
    .card-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 14px; }
    .num { background: #0f172a; color: #fff; font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 6px; }
    .loc { font-size: 12px; color: #475569; }
    .cat { color: #fff; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px; white-space: nowrap; }
    .card-media { padding: 12px 14px; display: grid; grid-template-columns: 1fr; gap: 12px; align-items: stretch; }
    .card-media.with-map { grid-template-columns: minmax(0, 1.55fr) minmax(210px, 1fr); }
    .photo-wrap { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 8px; display: flex; align-items: center; justify-content: center; overflow: hidden; min-height: 210px; max-height: 310px; }
    .photo-wrap img { max-width: 100%; max-height: 310px; object-fit: contain; display: block; }
    .map-wrap { display: flex; flex-direction: column; justify-content: flex-start; gap: 6px; }
    .map-label { font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.03em; }
    .card-meta { padding: 10px 14px 12px; border-top: 1px solid #f1f5f9; display: flex; flex-direction: column; gap: 6px; }
    .caption { font-size: 13px; font-weight: 600; color: #0f172a; }
    .meta-row { display: flex; flex-wrap: wrap; gap: 12px; font-size: 11.5px; color: #475569; }
    .insp-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11.5px; margin-top: 2px; }
    .insp { padding: 2px 8px; border-radius: 999px; font-weight: 700; font-size: 11px; }
    .insp.pass { background: #dcfce7; color: #15803d; }
    .insp.fail { background: #fee2e2; color: #b91c1c; }
    .insp.pend { background: #f1f5f9; color: #475569; }
    .meas { color: #334155; }
    .footer { margin-top: 22px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .sheet { box-shadow: none; border: none; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Skriv ut / Lagre som PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        ${
          safeLogoSrc
            ? `<img class="logo" src="${safeLogoSrc}" alt="Logo" />`
            : ''
        }
        <h1>Bildedokumentasjon</h1>
        <div class="meta">
          <strong>${escapeXml(settings.companyName || 'Installasjonsplan')}</strong><br/>
          Prosjekt: ${escapeXml(settings.projectName || '–')}${
    settings.projectNumber ? ` (#${escapeXml(settings.projectNumber)})` : ''
  }<br/>
          Adresse: ${escapeXml(settings.address || '–')}
        </div>
      </div>
      <div class="meta" style="text-align:right">
        <strong>Dato:</strong> ${generatedDate}<br/>
        <strong>Revisjon:</strong> ${escapeXml(revision.versionLabel)}<br/>
        <strong>Omfang:</strong> ${entries.length} bilder · ${uniqueSymbols} punkter
      </div>
    </div>

    <div class="cards">
      ${cardsHtml}
    </div>

    <div class="footer">
      <span>Generert av Installasjonsplan</span>
      <span>${escapeXml(settings.projectName || 'Installasjonsplan')} · ${escapeXml(
    revision.versionLabel
  )}</span>
    </div>
  </div>
</body>
</html>`;

  const safeProj = (settings.projectName || 'installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeRev = revision.versionLabel.toLowerCase().replace(/\s+/g, '-');
  const fileName = `bildedokumentasjon-${safeProj}-${safeRev}.html`;

  if (mode === 'print') {
    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      return {
        status: 'exported',
        message: `Åpnet utskriftsklar bilderapport (${entries.length} bilder).`,
      };
    }
  }

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return {
    status: 'exported',
    message: `Lastet ned bilderapport (${fileName}).`,
  };
}
