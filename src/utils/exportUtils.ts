import type Konva from 'konva';
import { jsPDF } from 'jspdf';
import {
  CustomSymbol,
  FloorPlan,
  Opening,
  PlacedSymbol,
  PrintSettings,
  ProjectData,
  ProjectSettings,
  Revision,
  RevisionCloud,
  RevisionDiffResult,
  Wall,
} from '../types/project';
import { findSymbolDefinition } from '../data/symbols';
import { toSafeHtmlImageAttr } from './sanitizeUtils';
import {
  formatNorwegianDate,
  isCurvedWall,
  sampleWallPolyline,
} from './geometryUtils';
import {
  computePrintFrameMetrics,
  formatScaleLabel,
  resolvePrintSettings,
} from './printUtils';
import {
  ParsedProjectFileResult,
  parseProjectEnvelopeText,
  ProjectFileEnvelope,
  serializeProjectEnvelope,
} from './projectFileFormat';
import { buildDxfDocument } from './dxfExportUtils';

export type { ProjectFileEnvelope, ParsedProjectFileResult };

export interface VectorExportPayload {
  settings: ProjectSettings;
  revision: Revision;
  floor: FloorPlan;
  allRevisions: Revision[];
  customSymbols: CustomSymbol[];
  walls: Wall[];
  openings: Opening[];
  symbols: PlacedSymbol[];
  revisionClouds: RevisionCloud[];
  pixelsPerMeter: number;
  diffResult?: RevisionDiffResult | null;
}

export interface DxfBlueprintEntity {
  layer: '0_VEGGER' | '0_APNINGER' | 'EL_SYMBOLER' | 'EL_TEKST' | 'EL_REVISJON';
  entityType: 'LINE' | 'INSERT' | 'TEXT' | 'LWPOLYLINE';
  coordinatesMm: number[];
  metadata?: Record<string, string | number | undefined>;
}

export interface ExportActionResult {
  status: 'exported' | 'phase2_ready';
  message: string;
  stats?: {
    wallCount: number;
    openingCount: number;
    symbolCount: number;
    scaleInfo: string;
  };
}

/**
 * Eksporterer aktiv Konva-tegning til høyoppløselig PNG-bilde (inkludert tittelfelt og evt. aktiv Diff-visning).
 */
export function exportStageToPng(
  stage: Konva.Stage | null,
  options: {
    projectName: string;
    floorName?: string;
    versionLabel: string;
    isDiffMode?: boolean;
    pixelRatio?: number;
  }
): ExportActionResult {
  if (!stage) {
    return {
      status: 'exported',
      message: 'Kunne ikke finne aktiv tegneflate for eksport.',
    };
  }

  const pixelRatio = options.pixelRatio ?? 2;

  const prevPos = stage.position();
  const prevScale = stage.scale();

  // Kompositer over heldekkende hvit bakgrunn så mørke bildevisere ikke viser svart bakgrunn
  const stageCanvas = stage.toCanvas({ pixelRatio });
  const outCanvas = document.createElement('canvas');
  outCanvas.width = stageCanvas.width;
  outCanvas.height = stageCanvas.height;
  const ctx = outCanvas.getContext('2d');
  let dataUrl: string;
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    ctx.drawImage(stageCanvas, 0, 0);
    dataUrl = outCanvas.toDataURL('image/png');
  } else {
    dataUrl = stage.toDataURL({
      pixelRatio,
      mimeType: 'image/png',
    });
  }

  stage.position(prevPos);
  stage.scale(prevScale);

  const safeName = (options.projectName || 'Installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeFloor = options.floorName
    ? '-' +
      options.floorName
        .toLowerCase()
        .replace(/[^a-z0-9æøå]+/gi, '-')
        .replace(/(^-|-$)/g, '')
    : '';
  const safeRev = options.versionLabel.toLowerCase().replace(/\s+/g, '-');
  const suffix = options.isDiffMode ? '-diff' : '';
  const fileName = `${safeName}${safeFloor}-${safeRev}${suffix}.png`;

  const link = document.createElement('a');
  link.download = fileName;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return {
    status: 'exported',
    message: `Eksporterte ${fileName} (${pixelRatio}x oppløsning).`,
  };
}

/**
 * Bygger komplett eksportgrunnlag direkte fra de rene vektorlagene for PDF- og DXF-eksport.
 */
export function createVectorExportPayload(
  settings: ProjectSettings,
  revision: Revision,
  floor: FloorPlan,
  allRevisions: Revision[],
  customSymbols: CustomSymbol[],
  diffResult?: RevisionDiffResult | null
): VectorExportPayload {
  return {
    settings,
    revision,
    floor,
    allRevisions,
    customSymbols,
    walls: floor.walls,
    openings: floor.openings,
    symbols: floor.symbols,
    revisionClouds: floor.revisionClouds,
    pixelsPerMeter: floor.background?.pixelsPerMeter || 80,
    diffResult,
  };
}

/**
 * Konverterer vektorlagene til skalerte millimeter-entiteter for DXF-eksport.
 */
export function buildDxfEntitiesBlueprint(payload: VectorExportPayload): DxfBlueprintEntity[] {
  const mmPerPx = 1000 / (payload.pixelsPerMeter || 80);
  const entities: DxfBlueprintEntity[] = [];

  for (const wall of payload.walls) {
    if (isCurvedWall(wall)) {
      const sampled = sampleWallPolyline(wall, 24);
      entities.push({
        layer: '0_VEGGER',
        entityType: 'LWPOLYLINE',
        coordinatesMm: sampled.map((v) => Math.round(v * mmPerPx)),
        metadata: {
          thicknessMm: Math.round(wall.thickness * mmPerPx),
          curveOffsetMm: Math.round((wall.curveOffset || 0) * mmPerPx),
        },
      });
    } else {
      entities.push({
        layer: '0_VEGGER',
        entityType: 'LINE',
        coordinatesMm: wall.points.map((v) => Math.round(v * mmPerPx)),
        metadata: { thicknessMm: Math.round(wall.thickness * mmPerPx) },
      });
    }
  }

  for (const opening of payload.openings) {
    entities.push({
      layer: '0_APNINGER',
      entityType: 'INSERT',
      coordinatesMm: [Math.round(opening.x * mmPerPx), Math.round(opening.y * mmPerPx)],
      metadata: {
        type: opening.type,
        widthMm: Math.round(opening.width * mmPerPx),
        rotation: opening.rotation,
      },
    });
  }

  for (const sym of payload.symbols) {
    const def = findSymbolDefinition(sym.symbolTypeId, payload.customSymbols);
    entities.push({
      layer: 'EL_SYMBOLER',
      entityType: 'INSERT',
      coordinatesMm: [Math.round(sym.x * mmPerPx), Math.round(sym.y * mmPerPx)],
      metadata: {
        id: sym.id,
        blockName: sym.symbolTypeId,
        label: def?.name || sym.symbolTypeId,
        rotation: sym.rotation,
        circuit: sym.metadata.circuit,
        elNumber: sym.metadata.elNumber,
        room: sym.metadata.room,
        heightCm: sym.metadata.heightCm,
      },
    });
  }

  for (const cloud of payload.revisionClouds) {
    entities.push({
      layer: 'EL_REVISJON',
      entityType: 'LWPOLYLINE',
      coordinatesMm: [
        Math.round(cloud.x * mmPerPx),
        Math.round(cloud.y * mmPerPx),
        Math.round((cloud.x + cloud.width) * mmPerPx),
        Math.round((cloud.y + cloud.height) * mmPerPx),
      ],
      metadata: { label: cloud.label, note: cloud.note },
    });
  }

  return entities;
}

export interface PdfDrawingExportScope {
  includeAllFloors: boolean;
  includeAllRevisions: boolean;
}

function captureStageFrameImage(
  stage: Konva.Stage,
  frame: ReturnType<typeof computePrintFrameMetrics>,
  includeGrid: boolean
): string {
  const printFrameLayer = stage.findOne('.printFrame');
  const smartGuidesLayer = stage.findOne('.smartGuides');
  const gridLayer = stage.findOne('.grid');
  const prevPrintVisible = printFrameLayer ? printFrameLayer.visible() : false;
  const prevSmartGuidesVisible = smartGuidesLayer ? smartGuidesLayer.visible() : true;
  const prevGridVisible = gridLayer ? gridLayer.visible() : true;
  const prevPos = { ...stage.position() };
  const prevScale = { ...stage.scale() };

  try {
    if (printFrameLayer) printFrameLayer.visible(false);
    if (smartGuidesLayer) smartGuidesLayer.visible(false);
    if (gridLayer && !includeGrid) gridLayer.visible(false);

    stage.position({ x: 0, y: 0 });
    stage.scale({ x: 1, y: 1 });
    stage.batchDraw();

    // Cap exported canvas dimensions to avoid mobile/Safari GPU memory limits on A0/A1
    const maxCanvasSide = 4096;
    const desiredRatio = 2.2;
    const maxSafeRatio = Math.min(
      desiredRatio,
      maxCanvasSide / Math.max(1, frame.innerWidthPx, frame.innerHeightPx)
    );
    const pixelRatio = Math.max(0.75, maxSafeRatio);

    return stage.toDataURL({
      x: frame.innerX,
      y: frame.innerY,
      width: frame.innerWidthPx,
      height: frame.innerHeightPx,
      pixelRatio,
      mimeType: 'image/png',
    });
  } finally {
    if (printFrameLayer) printFrameLayer.visible(prevPrintVisible);
    if (smartGuidesLayer) smartGuidesLayer.visible(prevSmartGuidesVisible);
    if (gridLayer) gridLayer.visible(prevGridVisible);
    stage.position(prevPos);
    stage.scale(prevScale);
    stage.batchDraw();
  }
}

/**
 * Tegner tydelig teknisk «ERSTATTET AV REVISJON X»-banner + diskré diagonalt vannmerke
 * på eldre/historiske tegningssider slik at de aldri kan forveksles med gjeldende revisjon.
 */
function drawSupersededStampOnSheet(
  doc: jsPDF,
  frame: ReturnType<typeof computePrintFrameMetrics>,
  revisionLabel: string,
  supersededByLabel: string,
  latestRevisionLabel: string
) {
  const m = frame.marginMm;
  const innerW = frame.innerWidthMm;
  const innerH = frame.innerHeightMm;

  // 1. Crisp red top banner inside the drawing frame
  const bannerH = Math.min(11, Math.max(7.5, frame.paperHeightMm * 0.032));
  const bannerW = Math.min(innerW - 8, Math.max(130, innerW * 0.62));
  const bannerX = m + (innerW - bannerW) / 2;
  const bannerY = m + 3;

  doc.saveGraphicsState();
  try {
    const gStateCtor = (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown }).GState;
    if (gStateCtor) {
      doc.setGState(new gStateCtor({ opacity: 0.92 }));
    }
  } catch {
    // Fallback without opacity
  }
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(220, 38, 38);
  doc.setLineWidth(0.55);
  doc.rect(bannerX, bannerY, bannerW, bannerH, 'FD');
  doc.restoreGraphicsState();

  const extraLatest =
    latestRevisionLabel && latestRevisionLabel !== supersededByLabel
      ? `  |  GJELDENDE: ${latestRevisionLabel.toUpperCase()}`
      : '';
  const bannerText = `UTGATT (${revisionLabel.toUpperCase()})  -  ERSTATTET AV ${supersededByLabel.toUpperCase()}${extraLatest}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.min(11, Math.max(8, bannerH * 0.92)));
  doc.setTextColor(185, 28, 28);
  doc.text(bannerText, bannerX + bannerW / 2, bannerY + bannerH * 0.67, {
    align: 'center',
    maxWidth: bannerW - 6,
  });

  // 2. Subtle semi-transparent diagonal watermark across the sheet center
  doc.saveGraphicsState();
  try {
    const gStateCtor = (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown }).GState;
    if (gStateCtor) {
      doc.setGState(new gStateCtor({ opacity: 0.14 }));
    }
  } catch {
    // If GState isn't available, use very light tint so drawing stays readable
  }
  const wmFontSize = Math.min(64, Math.max(24, Math.round(Math.min(innerW, innerH) * 0.14)));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(wmFontSize);
  doc.setTextColor(220, 38, 38);
  doc.text(
    `ERSTATTET AV ${supersededByLabel.toUpperCase()}`,
    m + innerW / 2,
    m + innerH / 2 + wmFontSize * 0.12,
    {
      align: 'center',
      angle: 28,
    }
  );
  doc.restoreGraphicsState();
}

function appendPointListPagesToDoc(
  doc: jsPDF,
  settings: ProjectSettings,
  revision: Revision,
  floors: FloorPlan[],
  customSymbols: CustomSymbol[],
  scaleDenominator: number,
  paperSize: string
) {
  const pageW = 210;
  const pageH = 297;
  const m = 14;

  for (const floor of floors) {
    doc.addPage('a4', 'portrait');
    let y = m + 4;

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(`Punkt- og sluttkontrolliste - ${floor.name}`, m, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${settings.projectName} (${settings.projectNumber || '-'}) · ${
        revision.versionLabel
      } · Målestokk ${formatScaleLabel(scaleDenominator)} (${paperSize})`,
      m,
      y
    );
    y += 8;

    const counts = new Map<string, number>();
    for (const sym of floor.symbols) {
      const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
      const name = def?.name || sym.symbolTypeId;
      counts.set(name, (counts.get(name) || 0) + 1);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`Oppsummering (${floor.symbols.length} punkter)`, m, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    for (const [name, cnt] of counts.entries()) {
      if (y > pageH - 22) {
        doc.addPage('a4', 'portrait');
        y = m + 4;
      }
      doc.text(`- ${name}: ${cnt} stk`, m + 2, y);
      y += 4.5;
    }

    y += 4;
    if (y > pageH - 35) {
      doc.addPage('a4', 'portrait');
      y = m + 4;
    }

    const cols = [
      { label: 'Symbol', x: m, w: 48 },
      { label: 'Rom', x: m + 48, w: 28 },
      { label: 'Kurs', x: m + 76, w: 18 },
      { label: 'El-nr', x: m + 94, w: 22 },
      { label: 'Høyde', x: m + 116, w: 16 },
      { label: 'Status', x: m + 132, w: 22 },
      { label: 'Måleverdier', x: m + 154, w: pageW - m - (m + 154) },
    ];

    const drawTableHeader = (topY: number) => {
      doc.setFillColor(15, 23, 42);
      doc.rect(m, topY, pageW - m * 2, 7, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      for (const c of cols) {
        doc.text(c.label, c.x + 1.5, topY + 4.8);
      }
      return topY + 7;
    };

    y = drawTableHeader(y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    floor.symbols.forEach((sym, idx) => {
      if (y > pageH - 18) {
        doc.addPage('a4', 'portrait');
        y = drawTableHeader(m + 4);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(m, y, pageW - m * 2, 6, 'F');
      }
      doc.setTextColor(15, 23, 42);
      const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
      const statusTxt =
        sym.inspection.status === 'pass'
          ? 'OK'
          : sym.inspection.status === 'fail'
          ? 'Avvik'
          : 'Ikke målt';
      const measParts = [
        sym.inspection.continuityOhm ? `R:${sym.inspection.continuityOhm}Ohm` : '',
        sym.inspection.ikMinAmp ? `Ik:${sym.inspection.ikMinAmp}A` : '',
        sym.inspection.insulationMOhm ? `Iso:${sym.inspection.insulationMOhm}MOhm` : '',
        sym.inspection.rcdMs ? `JFB:${sym.inspection.rcdMs}ms` : '',
      ].filter(Boolean);

      const values = [
        (def?.name || sym.symbolTypeId).slice(0, 28),
        (sym.metadata.room || '-').slice(0, 16),
        (sym.metadata.circuit || '-').slice(0, 10),
        (sym.metadata.elNumber || '-').slice(0, 12),
        sym.metadata.heightCm ? `${sym.metadata.heightCm} cm` : '-',
        statusTxt,
        measParts.join(' ') || '-',
      ];

      cols.forEach((c, ci) => {
        doc.text(values[ci], c.x + 1.5, y + 4.2);
      });
      y += 6;
    });
  }
}

/**
 * Eksporterer aktiv tegning i eksakt valgt arkformat (A0–A4) og målestokk (f.eks. 1:100) som ekte PDF via jsPDF.
 * Beskjærer eksakt etter utskriftsrammen (printFrame) slik at fysisk målestokk på papir blir 100 % nøyaktig.
 */
export function exportStageToPdf(
  stage: Konva.Stage | null,
  payload: VectorExportPayload,
  options?: {
    printSettings?: PrintSettings;
    showTitleBlock?: boolean;
    isDiffMode?: boolean;
  }
): ExportActionResult {
  if (!stage) {
    return {
      status: 'exported',
      message: 'Kunne ikke finne aktiv tegneflate for PDF-eksport.',
    };
  }

  const printSettings = options?.printSettings || resolvePrintSettings(payload.settings);
  const showTitleBlock = options?.showTitleBlock ?? true;
  const frame = computePrintFrameMetrics(
    payload.floor,
    printSettings,
    payload.pixelsPerMeter,
    showTitleBlock
  );

  const dataUrl = captureStageFrameImage(stage, frame, Boolean(printSettings.includeGrid));

  const doc = new jsPDF({
    orientation: frame.orientation,
    unit: 'mm',
    format: [frame.paperWidthMm, frame.paperHeightMm],
    compress: true,
  });

  // Pure white sheet background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, frame.paperWidthMm, frame.paperHeightMm, 'F');

  // Place exact scaled floor plan inside the printable margin area
  doc.addImage(
    dataUrl,
    'PNG',
    frame.marginMm,
    frame.marginMm,
    frame.innerWidthMm,
    frame.innerHeightMm,
    undefined,
    'FAST'
  );

  // Crisp CAD drawing frame border
  if (printSettings.includeBorder !== false && frame.marginMm > 0) {
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.rect(frame.marginMm, frame.marginMm, frame.innerWidthMm, frame.innerHeightMm, 'S');
  }

  // Subtle technical footer inside the bottom margin
  const footerY = frame.paperHeightMm - Math.max(2.5, frame.marginMm * 0.35);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const leftMeta = [
    payload.settings.companyName || 'Installasjonsplan',
    payload.settings.projectName,
    payload.floor.name,
    payload.revision.versionLabel + (options?.isDiffMode ? ' (Sammenligning)' : ''),
  ]
    .filter(Boolean)
    .join(' · ');
  const orientLabel = frame.orientation === 'landscape' ? 'liggende' : 'stående';
  const rightMeta = `Format: ${frame.paperSize} ${orientLabel} · Målestokk: ${formatScaleLabel(
    frame.scaleDenominator
  )} · ${formatNorwegianDate(new Date().toISOString())}`;

  doc.text(leftMeta, Math.max(4, frame.marginMm), footerY);
  doc.text(rightMeta, frame.paperWidthMm - Math.max(4, frame.marginMm), footerY, {
    align: 'right',
  });

  // Optional Page 2: Point, Circuit & Final Inspection table on A4 portrait
  if (printSettings.includePointListPage) {
    appendPointListPagesToDoc(
      doc,
      payload.settings,
      payload.revision,
      [payload.floor],
      payload.customSymbols,
      frame.scaleDenominator,
      frame.paperSize
    );
  }

  const safeName = (payload.settings.projectName || 'Installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeFloor = payload.floor.name
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeRev = payload.revision.versionLabel.toLowerCase().replace(/\s+/g, '-');
  const scaleSlug = formatScaleLabel(frame.scaleDenominator).replace(':', '-');
  const fileName = `${safeName}-${safeFloor}-${safeRev}-${frame.paperSize}-${scaleSlug}.pdf`;

  doc.save(fileName);

  return {
    status: 'exported',
    message: `Eksporterte ${fileName} (${frame.paperSize} ${orientLabel}, målestokk ${formatScaleLabel(
      frame.scaleDenominator
    )}).`,
    stats: {
      wallCount: payload.walls.length,
      openingCount: payload.openings.length,
      symbolCount: payload.symbols.length,
      scaleInfo: `${formatScaleLabel(frame.scaleDenominator)} (${frame.paperSize})`,
    },
  };
}

/**
 * Eksporterer ett eller flere etasjer og/eller alle revisjoner (nyeste først, deretter eldre
 * revisjoner bakover merket «ERSTATTET AV REVISJON X») i én samlet, målfast A0–A4 PDF.
 */
export async function exportMultiSheetDrawingsToPdf(params: {
  settings: ProjectSettings;
  allRevisions: Revision[];
  activeRevision: Revision;
  activeFloorId: string;
  customSymbols: CustomSymbol[];
  scope: PdfDrawingExportScope;
  showTitleBlock: boolean;
  isDiffMode?: boolean;
  prepareSheet: (revisionId: string, floorId: string) => Promise<Konva.Stage | null>;
  onProgress?: (current: number, total: number, label: string) => void;
}): Promise<ExportActionResult> {
  const {
    settings,
    allRevisions,
    activeRevision,
    activeFloorId,
    customSymbols,
    scope,
    showTitleBlock,
    isDiffMode,
    prepareSheet,
    onProgress,
  } = params;

  const printSettings = resolvePrintSettings(settings);

  // Order revisions newest-first when exporting full revision history
  const revisionsToExport = scope.includeAllRevisions
    ? [...allRevisions].reverse()
    : [activeRevision];
  const latestRevision = revisionsToExport[0];

  const activeFloorName =
    activeRevision.floors.find((f) => f.id === activeFloorId)?.name || '';

  interface SheetJob {
    revision: Revision;
    floor: FloorPlan;
    supersededByLabel: string | null;
    latestRevLabel: string;
  }

  const jobs: SheetJob[] = [];
  revisionsToExport.forEach((rev, revIdx) => {
    const supersededByLabel =
      revIdx > 0 ? revisionsToExport[revIdx - 1].versionLabel : null;
    const sortedFloors = [...rev.floors].sort((a, b) => a.levelIndex - b.levelIndex);
    const floorsForRev = scope.includeAllFloors
      ? sortedFloors
      : (() => {
          const byId = sortedFloors.find((f) => f.id === activeFloorId);
          if (byId) return [byId];
          const byName = sortedFloors.find(
            (f) => f.name.toLowerCase() === activeFloorName.toLowerCase()
          );
          if (byName) return [byName];
          return sortedFloors.length > 0 ? [sortedFloors[0]] : [];
        })();

    for (const fl of floorsForRev) {
      jobs.push({
        revision: rev,
        floor: fl,
        supersededByLabel,
        latestRevLabel: latestRevision.versionLabel,
      });
    }
  });

  if (jobs.length === 0) {
    return {
      status: 'exported',
      message: 'Fant ingen tegninger å eksportere.',
    };
  }

  const firstFrame = computePrintFrameMetrics(
    jobs[0].floor,
    printSettings,
    jobs[0].floor.background?.pixelsPerMeter || 80,
    showTitleBlock
  );

  const doc = new jsPDF({
    orientation: firstFrame.orientation,
    unit: 'mm',
    format: [firstFrame.paperWidthMm, firstFrame.paperHeightMm],
    compress: true,
  });

  const dateStr = formatNorwegianDate(new Date().toISOString());
  const outlineItems: Array<{ title: string; pageNumber: number }> = [];

  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    onProgress?.(i + 1, jobs.length, `${job.revision.versionLabel} · ${job.floor.name}`);

    const stage = await prepareSheet(job.revision.id, job.floor.id);
    if (!stage) continue;

    const pixelsPerMeter = job.floor.background?.pixelsPerMeter || 80;
    const frame = computePrintFrameMetrics(
      job.floor,
      printSettings,
      pixelsPerMeter,
      showTitleBlock
    );

    if (i > 0) {
      doc.addPage([frame.paperWidthMm, frame.paperHeightMm], frame.orientation);
    }

    const pageNum = doc.getNumberOfPages();
    outlineItems.push({
      title: job.supersededByLabel
        ? `${job.revision.versionLabel} - ${job.floor.name} (Erstattet av ${job.supersededByLabel})`
        : `${job.revision.versionLabel} - ${job.floor.name}`,
      pageNumber: pageNum,
    });

    const dataUrl = captureStageFrameImage(stage, frame, Boolean(printSettings.includeGrid));

    // Pure white sheet background
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, frame.paperWidthMm, frame.paperHeightMm, 'F');

    // Scaled floor plan inside printable margin
    doc.addImage(
      dataUrl,
      'PNG',
      frame.marginMm,
      frame.marginMm,
      frame.innerWidthMm,
      frame.innerHeightMm,
      undefined,
      'FAST'
    );

    // Crisp CAD drawing frame border
    if (printSettings.includeBorder !== false && frame.marginMm > 0) {
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.35);
      doc.rect(frame.marginMm, frame.marginMm, frame.innerWidthMm, frame.innerHeightMm, 'S');
    }

    // Superseded revision stamp & subtle diagonal watermark on older revisions
    if (job.supersededByLabel) {
      drawSupersededStampOnSheet(
        doc,
        frame,
        job.revision.versionLabel,
        job.supersededByLabel,
        job.latestRevLabel
      );
    }

    // Technical footer inside bottom margin
    const footerY = frame.paperHeightMm - Math.max(2.5, frame.marginMm * 0.35);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(job.supersededByLabel ? 185 : 100, job.supersededByLabel ? 28 : 116, job.supersededByLabel ? 28 : 139);
    const revSuffix = job.supersededByLabel
      ? ` (ERSTATTET AV ${job.supersededByLabel.toUpperCase()})`
      : isDiffMode && !scope.includeAllRevisions
      ? ' (Sammenligning)'
      : '';
    const leftMeta = [
      settings.companyName || 'Installasjonsplan',
      settings.projectName,
      job.floor.name,
      job.revision.versionLabel + revSuffix,
    ]
      .filter(Boolean)
      .join(' · ');
    const orientLabel = frame.orientation === 'landscape' ? 'liggende' : 'stående';
    const rightMeta = `Side ${i + 1} av ${jobs.length} · ${frame.paperSize} ${orientLabel} · ${formatScaleLabel(
      frame.scaleDenominator
    )} · ${dateStr}`;

    doc.text(leftMeta, Math.max(4, frame.marginMm), footerY);
    doc.text(rightMeta, frame.paperWidthMm - Math.max(4, frame.marginMm), footerY, {
      align: 'right',
    });
  }

  // Optional point & final inspection list pages for the newest/current revision's included floors
  if (printSettings.includePointListPage) {
    const newestJobs = jobs.filter((j) => j.revision.id === latestRevision.id);
    const listFloors = newestJobs.map((j) => j.floor);
    if (listFloors.length > 0) {
      const startListPage = doc.getNumberOfPages() + 1;
      appendPointListPagesToDoc(
        doc,
        settings,
        latestRevision,
        listFloors,
        customSymbols,
        firstFrame.scaleDenominator,
        firstFrame.paperSize
      );
      outlineItems.push({
        title: `Punkt- og sluttkontrolliste (${latestRevision.versionLabel})`,
        pageNumber: startListPage,
      });
    }
  }

  // Add native PDF sidebar bookmarks so users can flip effortlessly between revisions & floors
  try {
    const outlineApi = (doc as unknown as {
      outline?: {
        add: (
          parent: unknown,
          title: string,
          opts: { pageNumber: number }
        ) => unknown;
      };
    }).outline;
    if (outlineApi && typeof outlineApi.add === 'function') {
      for (const item of outlineItems) {
        outlineApi.add(null, item.title, { pageNumber: item.pageNumber });
      }
    }
  } catch {
    // Optional outline
  }

  const safeName = (settings.projectName || 'Installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const floorSlug = scope.includeAllFloors
    ? 'alle-etasjer'
    : (jobs[0]?.floor.name || 'etasje')
        .toLowerCase()
        .replace(/[^a-z0-9æøå]+/gi, '-')
        .replace(/(^-|-$)/g, '');
  const revSlug = scope.includeAllRevisions
    ? 'alle-revisjoner'
    : latestRevision.versionLabel.toLowerCase().replace(/\s+/g, '-');
  const scaleSlug = formatScaleLabel(firstFrame.scaleDenominator).replace(':', '-');
  const fileName = `${safeName}-${floorSlug}-${revSlug}-${firstFrame.paperSize}-${scaleSlug}.pdf`;
  const totalPages = doc.getNumberOfPages();

  doc.save(fileName);

  const orientLabel = firstFrame.orientation === 'landscape' ? 'liggende' : 'stående';
  const extraParts: string[] = [];
  if (scope.includeAllFloors) extraParts.push(`${latestRevision.floors.length} etasjer`);
  if (scope.includeAllRevisions) extraParts.push(`${revisionsToExport.length} revisjoner (nyest først)`);

  return {
    status: 'exported',
    message: `Eksporterte ${fileName} (${totalPages} sider · ${firstFrame.paperSize} ${orientLabel}, ${formatScaleLabel(
      firstFrame.scaleDenominator
    )}${extraParts.length > 0 ? ` · ${extraParts.join(', ')}` : ''}).`,
  };
}

/**
 * Bakoverkompatibel wrapper beholdt for API-kompatibilitet.
 */
export function exportToPdfReport(payload: VectorExportPayload): ExportActionResult {
  const ps = resolvePrintSettings(payload.settings);
  return {
    status: 'exported',
    message: `PDF-grunnlag klart (${ps.paperSize}, ${formatScaleLabel(ps.scaleDenominator)}).`,
    stats: {
      wallCount: payload.walls.length,
      openingCount: payload.openings.length,
      symbolCount: payload.symbols.length,
      scaleInfo: `${formatScaleLabel(ps.scaleDenominator)} (${ps.paperSize})`,
    },
  };
}

/**
 * Eksportfunksjon for DXF (AutoCAD R12).
 * Konverterer vegger, åpninger, elektrosymboler og revisjonsskyer til reelle millimeter med pixelsPerMeter.
 */
export function exportToDxf(payload: VectorExportPayload): ExportActionResult {
  const { dxfContent, entityCount, blockCount, layerCount } = buildDxfDocument(payload);
  const scaleText = `${payload.pixelsPerMeter.toFixed(1)} px/m`;

  const safeProject = (payload.settings.projectName || 'installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeFloor = (payload.floor.name || 'etasje')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeRev = (payload.revision.versionLabel || 'rev')
    .toLowerCase()
    .replace(/\s+/g, '-');
  const fileName = `${safeProject || 'installasjonsplan'}-${safeFloor}-${safeRev}.dxf`;

  const blob = new Blob([dxfContent], { type: 'application/dxf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);

  return {
    status: 'exported',
    message:
      `Eksporterte AutoCAD DXF (${fileName}) – ${entityCount} objekter og ${blockCount} symbolblokker i millimeter fordelt på ${layerCount} CAD-lag.`,
    stats: {
      wallCount: payload.walls.length,
      openingCount: payload.openings.length,
      symbolCount: payload.symbols.length,
      scaleInfo: scaleText,
    },
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function csvCell(val: string | number | undefined): string {
  const str = val === undefined || val === null ? '' : String(val);
  if (/[;"\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Genererer en komplett, utskriftsklar HTML-endringsrapport mellom to revisjoner.
 * Åpnes i ny fane klar for «Skriv ut / Lagre som PDF», eller lastes ned direkte som .html.
 */
export function exportDiffReportHtml(
  settings: ProjectSettings,
  diffResult: RevisionDiffResult,
  mode: 'print' | 'download' = 'print'
): ExportActionResult {
  const addedCount = diffResult.items.filter((i) => i.kind === 'added').length;
  const removedCount = diffResult.items.filter((i) => i.kind === 'removed').length;
  const modifiedCount = diffResult.items.filter(
    (i) => i.kind === 'modified' || i.kind === 'moved'
  ).length;

  const baseRev = diffResult.baseRevision;
  const targetRev = diffResult.targetRevision;
  const generatedDate = formatNorwegianDate(new Date().toISOString());

  const kindLabel = (kind: string) =>
    kind === 'added'
      ? '<span class="badge add">Lagt til</span>'
      : kind === 'removed'
      ? '<span class="badge rem">Fjernet</span>'
      : '<span class="badge mod">Endret / Flyttet</span>';

  const summaryRows =
    diffResult.summaries.length === 0
      ? `<tr><td colspan="5" class="empty">Ingen forskjeller registrert mellom disse revisjonene.</td></tr>`
      : diffResult.summaries
          .map(
            (s) => `
        <tr>
          <td><strong>${escapeHtml(s.symbolName)}</strong></td>
          <td class="num add-txt">${s.added > 0 ? `+${s.added}` : '0'}</td>
          <td class="num rem-txt">${s.removed > 0 ? `-${s.removed}` : '0'}</td>
          <td class="num mod-txt">${s.modified}</td>
          <td class="num"><strong>${s.netDelta > 0 ? `+${s.netDelta}` : s.netDelta} stk</strong></td>
        </tr>`
          )
          .join('');

  const detailRows =
    diffResult.items.length === 0
      ? `<tr><td colspan="8" class="empty">Ingen endrede punkter.</td></tr>`
      : diffResult.items
          .map((item) => {
            const sym = item.targetSymbol || item.baseSymbol;
            return `
        <tr>
          <td><strong>${escapeHtml(item.floorName)}</strong></td>
          <td>${kindLabel(item.kind)}</td>
          <td><strong>${escapeHtml(item.symbolName)}</strong></td>
          <td>${escapeHtml(sym?.metadata.room || '–')}</td>
          <td>${escapeHtml(sym?.metadata.circuit || '–')}</td>
          <td>${escapeHtml(sym?.metadata.elNumber || '–')}</td>
          <td>${escapeHtml(sym?.metadata.changeTag || '–')}</td>
          <td>${escapeHtml(item.changes.join(' · '))}</td>
        </tr>`;
          })
          .join('');

  const allClouds = targetRev.floors.flatMap((fl) =>
    fl.revisionClouds.map((c) => ({ floorName: fl.name, cloud: c }))
  );

  const cloudRows =
    allClouds.length > 0
      ? `
      <h2>Revisjonsskyer i ${escapeHtml(targetRev.versionLabel)}</h2>
      <table>
        <thead>
          <tr><th style="width:120px">Etasje</th><th style="width:90px">Merke</th><th>Endringsmerknad</th></tr>
        </thead>
        <tbody>
          ${allClouds
            .map(
              ({ floorName, cloud }) =>
                `<tr><td><strong>${escapeHtml(floorName)}</strong></td><td><strong style="color:#dc2626">${escapeHtml(cloud.label)}</strong></td><td>${escapeHtml(
                  cloud.note || '–'
                )}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>`
      : '';

  const safeLogoSrc = toSafeHtmlImageAttr(settings.companyLogoDataUrl);
  const html = `<!doctype html>
<html lang="nb">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
  <title>Endringsrapport – ${escapeHtml(settings.projectName)} (${escapeHtml(baseRev.versionLabel)} → ${escapeHtml(targetRev.versionLabel)})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; }
    .toolbar { max-width: 960px; margin: 0 auto 16px; display: flex; justify-content: flex-end; gap: 10px; }
    .btn { background: #1d4ed8; color: #fff; border: none; padding: 10px 16px; border-radius: 8px; font-weight: 600; font-size: 13px; cursor: pointer; }
    .btn:hover { background: #1e40af; }
    .sheet { max-width: 960px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; box-shadow: 0 4px 20px rgba(15,23,42,0.06); }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 18px; margin-bottom: 20px; gap: 20px; }
    .logo { max-height: 54px; max-width: 160px; object-fit: contain; margin-bottom: 6px; }
    h1 { font-size: 22px; margin: 0 0 4px; }
    h2 { font-size: 15px; margin: 24px 0 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
    .meta { font-size: 12px; color: #475569; line-height: 1.6; }
    .rev-box { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 18px; font-size: 13px; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }
    .kpi { border-radius: 10px; padding: 12px; text-align: center; border: 1px solid #e2e8f0; }
    .kpi.add { background: #ecfdf5; border-color: #a7f3d0; color: #047857; }
    .kpi.rem { background: #fef2f2; border-color: #fecaca; color: #b91c1c; }
    .kpi.mod { background: #fff7ed; border-color: #fed7aa; color: #c2410c; }
    .kpi .val { font-size: 24px; font-weight: 800; }
    .kpi .lbl { font-size: 11px; font-weight: 600; text-transform: uppercase; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #0f172a; color: #fff; font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em; }
    tr:nth-child(even) td { background: #f8fafc; }
    .num { text-align: right; white-space: nowrap; }
    .add-txt { color: #047857; font-weight: 700; }
    .rem-txt { color: #b91c1c; font-weight: 700; }
    .mod-txt { color: #c2410c; font-weight: 700; }
    .badge { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; }
    .badge.add { background: #dcfce7; color: #15803d; }
    .badge.rem { background: #fee2e2; color: #b91c1c; }
    .badge.mod { background: #ffedd5; color: #c2410c; }
    .empty { text-align: center; color: #64748b; padding: 16px; }
    .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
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
        ${safeLogoSrc ? `<img class="logo" src="${safeLogoSrc}" alt="Logo" />` : ''}
        <h1>Endrings- og tilleggsrapport</h1>
        <div class="meta">
          <strong>${escapeHtml(settings.companyName || 'Installasjonsplan')}</strong><br/>
          Prosjekt: ${escapeHtml(settings.projectName || '–')} (${escapeHtml(settings.projectNumber || '–')})<br/>
          Adresse: ${escapeHtml(settings.address || '–')}
        </div>
      </div>
      <div class="meta" style="text-align:right">
        <strong>Rapportdato:</strong> ${generatedDate}<br/>
        <strong>Tegnet av:</strong> ${escapeHtml(settings.drawnBy || '–')}<br/>
        <strong>Sammenligning:</strong> ${escapeHtml(baseRev.versionLabel)} → ${escapeHtml(targetRev.versionLabel)}
      </div>
    </div>

    <div class="rev-box">
      <div>
        <strong>Grunnlag (Fra): ${escapeHtml(baseRev.versionLabel)}</strong> (${baseRev.status === 'approved' ? 'Godkjent' : 'Utkast'})<br/>
        <span class="meta">Dato: ${formatNorwegianDate(baseRev.approvedAt || baseRev.createdAt)} · ${escapeHtml(baseRev.changeDescription || 'Ingen beskrivelse')}</span>
      </div>
      <div>
        <strong>Ny versjon (Til): ${escapeHtml(targetRev.versionLabel)}</strong> (${targetRev.status === 'approved' ? 'Godkjent' : 'Utkast'})<br/>
        <span class="meta">Dato: ${formatNorwegianDate(targetRev.approvedAt || targetRev.createdAt)} · ${escapeHtml(targetRev.changeDescription || 'Ingen beskrivelse')}</span>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi add"><div class="val">+${addedCount}</div><div class="lbl">Lagt til</div></div>
      <div class="kpi rem"><div class="val">-${removedCount}</div><div class="lbl">Fjernet</div></div>
      <div class="kpi mod"><div class="val">${modifiedCount}</div><div class="lbl">Endret / Flyttet</div></div>
    </div>

    <h2>1. Summering per symboltype (Fakturagrunnlag)</h2>
    <table>
      <thead>
        <tr>
          <th>Symboltype</th>
          <th class="num">Lagt til</th>
          <th class="num">Fjernet</th>
          <th class="num">Endret</th>
          <th class="num">Netto endring</th>
        </tr>
      </thead>
      <tbody>${summaryRows}</tbody>
    </table>

    <h2>2. Detaljert endringslogg (${diffResult.items.length} punkter)</h2>
    <table>
      <thead>
        <tr>
          <th>Etasje</th>
          <th>Status</th>
          <th>Symbol</th>
          <th>Rom</th>
          <th>Kurs</th>
          <th>El-nr</th>
          <th>Tillegg</th>
          <th>Detaljer</th>
        </tr>
      </thead>
      <tbody>${detailRows}</tbody>
    </table>

    ${cloudRows}

    <div class="footer">
      <span>Generert av Installasjonsplan</span>
      <span>${escapeHtml(settings.projectName)} · ${escapeHtml(baseRev.versionLabel)} → ${escapeHtml(targetRev.versionLabel)}</span>
    </div>
  </div>
</body>
</html>`;

  const safeProj = (settings.projectName || 'installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeFrom = baseRev.versionLabel.toLowerCase().replace(/\s+/g, '');
  const safeTo = targetRev.versionLabel.toLowerCase().replace(/\s+/g, '');
  const fileName = `endringsrapport-${safeProj}-${safeFrom}-til-${safeTo}.html`;

  if (mode === 'print') {
    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      return {
        status: 'exported',
        message: `Åpnet utskriftsklar endringsrapport (${baseRev.versionLabel} → ${targetRev.versionLabel}).`,
      };
    }
  }

  // Fallback or direct download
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
    message: `Lastet ned endringsrapport (${fileName}).`,
  };
}

/**
 * Eksporterer endringsrapport mellom to revisjoner som Excel-vennlig CSV (UTF-8 BOM, semikolon-separert).
 */
export function exportDiffReportCsv(
  settings: ProjectSettings,
  diffResult: RevisionDiffResult
): ExportActionResult {
  const baseRev = diffResult.baseRevision;
  const targetRev = diffResult.targetRevision;

  const lines: string[] = [
    `Endringsrapport;${csvCell(settings.projectName)}`,
    `Prosjektnummer;${csvCell(settings.projectNumber)}`,
    `Sammenligning;${csvCell(`${baseRev.versionLabel} -> ${targetRev.versionLabel}`)}`,
    `Dato;${csvCell(formatNorwegianDate(new Date().toISOString()))}`,
    '',
    'SUMMERING PER SYMBOLTYPE',
    'Symboltype;Lagt til;Fjernet;Endret;Netto endring',
  ];

  for (const s of diffResult.summaries) {
    lines.push(
      [
        csvCell(s.symbolName),
        s.added,
        s.removed,
        s.modified,
        s.netDelta,
      ].join(';')
    );
  }

  lines.push('');
  lines.push('DETALJERT ENDRINGSLOGG');
  lines.push('Etasje;Status;Symboltype;Rom;Kurs;El-nr;Tilleggsmerking;Endringsdetaljer');

  for (const item of diffResult.items) {
    const sym = item.targetSymbol || item.baseSymbol;
    const statusText =
      item.kind === 'added'
        ? 'Lagt til'
        : item.kind === 'removed'
        ? 'Fjernet'
        : 'Endret/Flyttet';
    lines.push(
      [
        csvCell(item.floorName),
        csvCell(statusText),
        csvCell(item.symbolName),
        csvCell(sym?.metadata.room),
        csvCell(sym?.metadata.circuit),
        csvCell(sym?.metadata.elNumber),
        csvCell(sym?.metadata.changeTag),
        csvCell(item.changes.join(' | ')),
      ].join(';')
    );
  }

  const safeProj = (settings.projectName || 'installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  const safeFrom = baseRev.versionLabel.toLowerCase().replace(/\s+/g, '');
  const safeTo = targetRev.versionLabel.toLowerCase().replace(/\s+/g, '');
  const fileName = `endringsrapport-${safeProj}-${safeFrom}-til-${safeTo}.csv`;

  // UTF-8 BOM for proper Norwegian characters (æøå) in Excel
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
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
    message: `Lastet ned CSV-rapport for Excel (${fileName}).`,
  };
}

export function buildProjectFileName(project: ProjectData, withDate = false): string {
  const safeName = (project.settings.projectName || 'installasjonsplan-prosjekt')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
  if (withDate) {
    const dateTag = new Date().toISOString().slice(0, 10);
    return `${safeName || 'prosjekt'}-${dateTag}.installasjonsplan.json`;
  }
  return `${safeName || 'prosjekt'}.installasjonsplan.json`;
}

export function buildConflictCopyFileName(originalFileName: string): string {
  const now = new Date();
  const stamp = `${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  if (originalFileName.toLowerCase().endsWith('.installasjonsplan.json')) {
    const base = originalFileName.slice(0, -'.installasjonsplan.json'.length);
    return `${base}-kopi-${stamp}.installasjonsplan.json`;
  }
  if (originalFileName.toLowerCase().endsWith('.json')) {
    const base = originalFileName.slice(0, -'.json'.length);
    return `${base}-kopi-${stamp}.json`;
  }
  return `${originalFileName}-kopi-${stamp}.installasjonsplan.json`;
}

export function serializeProjectToJson(
  project: ProjectData,
  saveCounter?: number
): string {
  return serializeProjectEnvelope(project, { saveCounter, pretty: false }).json;
}

export function parseProjectJsonText(text: string): unknown {
  return parseProjectEnvelopeText(text).project;
}

export function parseProjectJsonWithMeta(text: string): ParsedProjectFileResult {
  return parseProjectEnvelopeText(text);
}

/**
 * Lagrer hele prosjektet (alle etasjer, revisjoner, PDF-bakgrunner, symboler, kabler, sjekklister og sluttkontroll)
 * til en kompakt, deduplisert .installasjonsplan.json-fil (skjema v3) med versjonsinformasjon.
 */
export function exportProjectToFile(
  project: ProjectData,
  options?: { suggestedFileName?: string; saveCounter?: number }
): ExportActionResult {
  const fileName = options?.suggestedFileName || buildProjectFileName(project, true);
  const { json, deduplicatedSavedRefs } = serializeProjectEnvelope(project, {
    saveCounter: options?.saveCounter,
    pretty: false,
  });
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  const sizeKb = Math.round(blob.size / 1024);
  const sizeLabel =
    sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} kB`;
  const dedupNote =
    deduplicatedSavedRefs > 0
      ? ` · ${deduplicatedSavedRefs} dupliserte bilder/PDF-er spart`
      : '';

  return {
    status: 'exported',
    message: `Lagret prosjektfil «${fileName}» (${sizeLabel}${dedupNote}).`,
  };
}

/**
 * Leser og validerer en .installasjonsplan.json- eller .json-prosjektfil.
 */
export async function readProjectFromFile(file: File): Promise<unknown> {
  const text = await file.text();
  return parseProjectJsonText(text);
}

/**
 * Leser prosjektfil og returnerer både prosjektdata og fil-metadata (for varsel om nyere app/skjema).
 */
export async function readProjectFileWithMeta(
  file: File
): Promise<ParsedProjectFileResult> {
  const text = await file.text();
  return parseProjectJsonWithMeta(text);
}
