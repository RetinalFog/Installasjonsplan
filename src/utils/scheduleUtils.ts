import { jsPDF } from 'jspdf';
import {
  CustomSymbol,
  FloorPlan,
  PlacedSymbol,
  ProjectSettings,
  Revision,
  RoomZone,
  SymbolDefinition,
} from '../types/project';
import {
  findSymbolDefinition,
  getGenericBoxDisplayInfo,
  isGenericBoxSymbol,
} from '../data/symbols';
import {
  collectRevisionBoards,
  resolveRevisionBoardAssignments,
} from './boardUtils';
import { computeHeatingCableMetrics, formatNoDecimal } from './heatingCableUtils';
import { toSafeHtmlImageAttr } from './sanitizeUtils';
import {
  computeConnectionGeometry,
  findRoomForSymbol,
  formatNorwegianDate,
} from './geometryUtils';
import { ExportActionResult } from './exportUtils';

export interface CircuitScheduleRow {
  /** Unik nøkkel: boardId::circuit slik at f.eks. K1 på Inntak og K1 på Hovedfordeling holdes adskilt */
  rowKey: string;
  boardId: string | null;
  boardName: string;
  circuit: string; // e.g. "K1" or "" (unassigned)
  isUnassigned: boolean;
  /** Ready-to-use Norwegian kursfortegnelse description, e.g. "Stue – lys og stikk" */
  autoDescription: string;
  floors: string[];
  rooms: Array<{ name: string; description?: string; equipmentText: string }>;
  equipmentCounts: Array<{ name: string; count: number }>;
  totalPoints: number;
  cableTypes: string[];
  inspectionSummary: {
    pass: number;
    fail: number;
    pending: number;
    maxContinuityOhm?: string;
    minIkAmp?: string;
    maxRcdMs?: string;
  };
}

export interface ProductOrderRow {
  key: string;
  elNumber: string;
  hasElNumber: boolean;
  symbolTypeId: string;
  productName: string;
  category: string;
  quantity: number;
  locations: string[]; // e.g. ["1. etg: Stue (3), Kjøkken (2)"]
  circuits: string[];
  sampleNotes?: string;
}

export interface CableEstimateRow {
  cableType: string;
  installationType: 'concealed' | 'surface';
  segmentCount: number;
  estimatedMeters: number;
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, 'nb', { numeric: true, sensitivity: 'base' });
}

function classifyEquipmentGroup(
  symbolTypeId: string,
  def?: SymbolDefinition
): string {
  if (symbolTypeId === 'distribution-board') return 'fordeling';
  if (symbolTypeId === 'three-phase-socket') return '3-fas stikk';
  if (symbolTypeId.includes('socket')) return 'stikk';
  if (
    symbolTypeId.includes('light') ||
    symbolTypeId.includes('downlight') ||
    symbolTypeId.includes('switch') ||
    symbolTypeId === 'dimmer' ||
    symbolTypeId.startsWith('motion-detector')
  ) {
    return 'lys';
  }
  if (
    symbolTypeId === 'thermostat' ||
    symbolTypeId === 'thermostat-concealed' ||
    symbolTypeId === 'panel-heater' ||
    symbolTypeId === 'heating-cable'
  ) {
    return 'varme';
  }
  if (symbolTypeId === 'data-rj45') return 'data/tele';
  if (symbolTypeId === 'smoke-detector') return 'brannvarsling';
  return (def?.shortLabel || def?.name || symbolTypeId).toLowerCase();
}

function joinNorwegianList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} og ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} og ${items[items.length - 1]}`;
}

/**
 * Propagates circuit numbers from CircuitPointers, Risers, and Connections to connected symbols
 * that don't have an explicit circuit set directly on the symbol itself.
 */
function resolveEffectiveSymbolCircuits(floor: FloorPlan): Map<string, string> {
  const result = new Map<string, string>();
  const adjacency = new Map<string, Array<{ neighbor: string; cableCircuit?: string }>>();

  const addEdge = (a: string, b: string, cableCircuit?: string) => {
    if (!adjacency.has(a)) adjacency.set(a, []);
    if (!adjacency.has(b)) adjacency.set(b, []);
    adjacency.get(a)!.push({ neighbor: b, cableCircuit });
    adjacency.get(b)!.push({ neighbor: a, cableCircuit });
  };

  for (const conn of floor.connections) {
    addEdge(conn.fromSymbolId, conn.toSymbolId, conn.circuit?.trim() || undefined);
  }

  // Seed known circuits from symbols, circuit pointers, and risers
  const queue: Array<{ nodeId: string; circuit: string }> = [];
  const visited = new Map<string, string>();

  for (const sym of floor.symbols) {
    const c = sym.metadata.circuit?.trim();
    if (c) {
      result.set(sym.id, c);
      visited.set(sym.id, c);
      queue.push({ nodeId: sym.id, circuit: c });
    }
  }
  for (const ptr of floor.circuitPointers) {
    const c = ptr.circuit?.trim();
    if (c && !visited.has(ptr.id)) {
      visited.set(ptr.id, c);
      queue.push({ nodeId: ptr.id, circuit: c });
    }
  }
  for (const r of floor.risers) {
    const c = r.circuit?.trim();
    if (c && !visited.has(r.id)) {
      visited.set(r.id, c);
      queue.push({ nodeId: r.id, circuit: c });
    }
  }

  // Also seed endpoints of connections that explicitly carry a circuit
  for (const conn of floor.connections) {
    const c = conn.circuit?.trim();
    if (!c) continue;
    if (!visited.has(conn.fromSymbolId)) {
      visited.set(conn.fromSymbolId, c);
      queue.push({ nodeId: conn.fromSymbolId, circuit: c });
    }
    if (!visited.has(conn.toSymbolId)) {
      visited.set(conn.toSymbolId, c);
      queue.push({ nodeId: conn.toSymbolId, circuit: c });
    }
  }

  // BFS propagation through connected cables (stops at distribution boards so circuits don't bleed across boards!)
  const boardIds = new Set(
    floor.symbols.filter((s) => s.symbolTypeId === 'distribution-board').map((s) => s.id)
  );

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (boardIds.has(cur.nodeId)) continue;
    const edges = adjacency.get(cur.nodeId) || [];
    for (const edge of edges) {
      if (boardIds.has(edge.neighbor)) continue;
      const nextCircuit = edge.cableCircuit || cur.circuit;
      if (!visited.has(edge.neighbor)) {
        visited.set(edge.neighbor, nextCircuit);
        queue.push({ nodeId: edge.neighbor, circuit: nextCircuit });
      }
    }
  }

  for (const sym of floor.symbols) {
    if (!result.has(sym.id) && !boardIds.has(sym.id)) {
      const inferred = visited.get(sym.id);
      if (inferred) result.set(sym.id, inferred);
    }
  }

  return result;
}

function resolveRoomForPlacedSymbol(
  floor: FloorPlan,
  sym: PlacedSymbol,
  def?: SymbolDefinition
): { name: string; description?: string } {
  const explicitName = sym.metadata.room?.trim();
  const roomZone: RoomZone | undefined = explicitName
    ? (floor.rooms || []).find(
        (r) => r.name.trim().toLowerCase() === explicitName.toLowerCase()
      )
    : findRoomForSymbol(floor.rooms || [], sym, def);

  if (explicitName) {
    return { name: explicitName, description: roomZone?.description };
  }
  if (roomZone) {
    return { name: roomZone.name, description: roomZone.description };
  }
  return { name: 'Uten rom' };
}

/**
 * Genererer komplett Kursliste (Kursfortegnelse) på tvers av alle etasjer (eller valgt etasje / skap).
 * Kobler automatisk skap/fordeling (arvet fra kurspeker eller kabel) + rom + beskrivelser + utstyrskategorier.
 */
export function buildCircuitSchedule(
  revision: Revision,
  customSymbols: CustomSymbol[],
  floorIdFilter: string | 'all' = 'all',
  boardIdFilter: string | 'all' = 'all'
): CircuitScheduleRow[] {
  const sortedFloors = [...revision.floors]
    .sort((a, b) => a.levelIndex - b.levelIndex)
    .filter((f) => floorIdFilter === 'all' || f.id === floorIdFilter);

  const boards = collectRevisionBoards(revision);
  const boardOrder = new Map(boards.map((b, idx) => [b.id, idx]));
  const boardAssignments = resolveRevisionBoardAssignments(revision);

  interface Bucket {
    rowKey: string;
    boardId: string | null;
    boardName: string;
    circuit: string;
    isUnassigned: boolean;
    floors: Set<string>;
    roomMap: Map<string, { name: string; description?: string; groups: Set<string> }>;
    equipCounts: Map<string, number>;
    cableTypes: Set<string>;
    totalPoints: number;
    pass: number;
    fail: number;
    pending: number;
    continuityNums: number[];
    ikMinNums: number[];
    rcdNums: number[];
  }

  const buckets = new Map<string, Bucket>();
  const ensureBucket = (
    boardId: string | null,
    boardName: string,
    circuit: string
  ): Bucket => {
    const clean = circuit.trim();
    const key = `${boardId || '__NONE__'}::${clean || '__UNASSIGNED__'}`;
    let b = buckets.get(key);
    if (!b) {
      b = {
        rowKey: key,
        boardId,
        boardName,
        circuit: clean,
        isUnassigned: !clean,
        floors: new Set(),
        roomMap: new Map(),
        equipCounts: new Map(),
        cableTypes: new Set(),
        totalPoints: 0,
        pass: 0,
        fail: 0,
        pending: 0,
        continuityNums: [],
        ikMinNums: [],
        rcdNums: [],
      };
      buckets.set(key, b);
    }
    return b;
  };

  for (const floor of sortedFloors) {
    const effectiveCircuits = resolveEffectiveSymbolCircuits(floor);

    for (const sym of floor.symbols) {
      // Distribution board itself is the source panel, never a load circuit (e.g. accidental "K0")
      if (sym.symbolTypeId === 'distribution-board') {
        continue;
      }

      const assigned = boardAssignments.get(sym.id) || {
        boardId: null,
        boardName: boards.length > 1 ? 'Uten tildelt skap' : 'Standard fordeling',
        source: 'none' as const,
      };

      if (boardIdFilter !== 'all') {
        if (boardIdFilter === '__NONE__') {
          if (assigned.boardId !== null) continue;
        } else if (assigned.boardId !== boardIdFilter) {
          continue;
        }
      }

      const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
      const circuit = effectiveCircuits.get(sym.id) || '';
      const bucket = ensureBucket(assigned.boardId, assigned.boardName, circuit);

      bucket.floors.add(floor.name);
      bucket.totalPoints += 1;

      const roomInfo = resolveRoomForPlacedSymbol(floor, sym, def);
      const roomKey = roomInfo.name.toLowerCase();
      if (!bucket.roomMap.has(roomKey)) {
        bucket.roomMap.set(roomKey, {
          name: roomInfo.name,
          description: roomInfo.description,
          groups: new Set(),
        });
      }
      const groupName = isGenericBoxSymbol(sym.symbolTypeId)
        ? (
            sym.metadata.customLabel?.trim() ||
            `symbol ${sym.metadata.customLetter?.trim().toUpperCase() || '?'}`
          ).toLowerCase()
        : classifyEquipmentGroup(sym.symbolTypeId, def);
      bucket.roomMap.get(roomKey)!.groups.add(groupName);

      const symName = isGenericBoxSymbol(sym.symbolTypeId)
        ? (() => {
            const info = getGenericBoxDisplayInfo(
              sym.metadata,
              sym.symbolTypeId === 'generic-box-concealed'
            );
            return `[${info.letter}] ${info.label}`;
          })()
          : sym.symbolTypeId === 'heating-cable' && sym.metadata.heatingCable
          ? (() => {
              const hc = computeHeatingCableMetrics(
                sym,
                floor,
                floor.background?.pixelsPerMeter || 80
              );
              const details: string[] = [];
              if (hc.totalWatt > 0) details.push(`${hc.totalWatt}W`);
              if (hc.cableLengthM > 0)
                details.push(`${formatNoDecimal(hc.cableLengthM, 0)}m`);
              if (hc.ccCm !== null)
                details.push(`CC ${formatNoDecimal(hc.ccCm, 1)} cm`);
              if (hc.wattPerM2 !== null)
                details.push(`${Math.round(hc.wattPerM2)} W/m²`);
              return details.length > 0
                ? `${def?.name || 'Varmekabel'} (${details.join(' · ')})`
                : def?.name || sym.symbolTypeId;
            })()
          : def?.name || sym.symbolTypeId;
      bucket.equipCounts.set(symName, (bucket.equipCounts.get(symName) || 0) + 1);

      if (sym.inspection.status === 'pass') bucket.pass += 1;
      else if (sym.inspection.status === 'fail') bucket.fail += 1;
      else bucket.pending += 1;

      const cont = parseFloat((sym.inspection.continuityOhm || '').replace(',', '.'));
      if (Number.isFinite(cont)) bucket.continuityNums.push(cont);
      const ik = parseFloat((sym.inspection.ikMinAmp || '').replace(',', '.'));
      if (Number.isFinite(ik)) bucket.ikMinNums.push(ik);
      const rcd = parseFloat((sym.inspection.rcdMs || '').replace(',', '.'));
      if (Number.isFinite(rcd)) bucket.rcdNums.push(rcd);
    }

    // Collect cable types per (boardId, circuit)
    const pointerBoardMap = new Map(
      floor.circuitPointers.map((p) => [p.id, p.targetBoardId || null])
    );
    const riserBoardMap = new Map(
      floor.risers.map((r) => [r.id, r.boardId || null])
    );

    for (const conn of floor.connections) {
      const c =
        conn.circuit?.trim() ||
        effectiveCircuits.get(conn.fromSymbolId) ||
        effectiveCircuits.get(conn.toSymbolId) ||
        '';
      if (c && conn.cableType?.trim()) {
        const bId =
          boardAssignments.get(conn.fromSymbolId)?.boardId ??
          boardAssignments.get(conn.toSymbolId)?.boardId ??
          pointerBoardMap.get(conn.fromSymbolId) ??
          pointerBoardMap.get(conn.toSymbolId) ??
          riserBoardMap.get(conn.fromSymbolId) ??
          riserBoardMap.get(conn.toSymbolId) ??
          null;
        const bKey = `${bId || '__NONE__'}::${c}`;
        const b = buckets.get(bKey);
        if (b) b.cableTypes.add(conn.cableType.trim());
      }
    }
  }

  const groupOrder = ['lys', 'stikk', '3-fas stikk', 'varme', 'data/tele', 'brannvarsling'];
  const sortGroups = (set: Set<string>) =>
    Array.from(set).sort((a, b) => {
      const ia = groupOrder.indexOf(a);
      const ib = groupOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, 'nb');
    });

  const rows: CircuitScheduleRow[] = Array.from(buckets.values()).map((b) => {
    const rooms = Array.from(b.roomMap.values()).map((r) => ({
      name: r.name,
      description: r.description,
      equipmentText: joinNorwegianList(sortGroups(r.groups)),
    }));

    // Build natural Norwegian kursfortegnelse line, e.g. "Stue – lys og stikk"
    const autoDescription =
      rooms.length === 1
        ? `${rooms[0].name} – ${rooms[0].equipmentText}`
        : rooms.map((r) => `${r.name} (${r.equipmentText})`).join(', ');

    const equipmentCounts = Array.from(b.equipCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b2) => b2.count - a.count);

    return {
      rowKey: b.rowKey,
      boardId: b.boardId,
      boardName: b.boardName,
      circuit: b.circuit,
      isUnassigned: b.isUnassigned,
      autoDescription,
      floors: Array.from(b.floors),
      rooms,
      equipmentCounts,
      totalPoints: b.totalPoints,
      cableTypes: Array.from(b.cableTypes),
      inspectionSummary: {
        pass: b.pass,
        fail: b.fail,
        pending: b.pending,
        maxContinuityOhm:
          b.continuityNums.length > 0
            ? Math.max(...b.continuityNums).toFixed(2).replace('.', ',')
            : undefined,
        minIkAmp:
          b.ikMinNums.length > 0 ? String(Math.round(Math.min(...b.ikMinNums))) : undefined,
        maxRcdMs:
          b.rcdNums.length > 0 ? String(Math.round(Math.max(...b.rcdNums))) : undefined,
      },
    };
  });

  return rows.sort((a, b) => {
    const oa = a.boardId !== null ? (boardOrder.get(a.boardId) ?? 998) : 999;
    const ob = b.boardId !== null ? (boardOrder.get(b.boardId) ?? 998) : 999;
    if (oa !== ob) return oa - ob;
    if (a.isUnassigned && !b.isUnassigned) return 1;
    if (!a.isUnassigned && b.isUnassigned) return -1;
    return naturalCompare(a.circuit, b.circuit);
  });
}

/**
 * Genererer Produkt- og bestillingsliste (BOM) gruppert per El-nummer og symboltype.
 */
export function buildProductOrderList(
  revision: Revision,
  customSymbols: CustomSymbol[],
  floorIdFilter: string | 'all' = 'all'
): { products: ProductOrderRow[]; cables: CableEstimateRow[] } {
  const sortedFloors = [...revision.floors]
    .sort((a, b) => a.levelIndex - b.levelIndex)
    .filter((f) => floorIdFilter === 'all' || f.id === floorIdFilter);

  interface ProdBucket {
    key: string;
    elNumber: string;
    symbolTypeId: string;
    productName: string;
    category: string;
    quantity: number;
    locCounts: Map<string, number>;
    circuits: Set<string>;
    notes: Set<string>;
  }

  const prodMap = new Map<string, ProdBucket>();
  const cableMap = new Map<string, CableEstimateRow>();

  for (const floor of sortedFloors) {
    const effectiveCircuits = resolveEffectiveSymbolCircuits(floor);
    const ppm = floor.background?.pixelsPerMeter || 80;

    for (const sym of floor.symbols) {
      const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
      const elNr = (sym.metadata.elNumber || '').trim();
      const genericInfo = isGenericBoxSymbol(sym.symbolTypeId)
        ? getGenericBoxDisplayInfo(
            sym.metadata,
            sym.symbolTypeId === 'generic-box-concealed'
          )
        : null;
      const key = genericInfo
        ? `${elNr.toLowerCase()}::${genericInfo.groupKey}`
        : `${elNr.toLowerCase()}::${sym.symbolTypeId}`;
      let b = prodMap.get(key);
      if (!b) {
        b = {
          key,
          elNumber: elNr,
          symbolTypeId: sym.symbolTypeId,
          productName: genericInfo
            ? `[${genericInfo.letter}] ${genericInfo.label}`
            : def?.name || sym.symbolTypeId,
          category: def?.category || 'Elektroutstyr',
          quantity: 0,
          locCounts: new Map(),
          circuits: new Set(),
          notes: new Set(),
        };
        prodMap.set(key, b);
      }

      b.quantity += 1;
      const roomInfo = resolveRoomForPlacedSymbol(floor, sym, def);
      const locKey = `${floor.name}: ${roomInfo.name}`;
      b.locCounts.set(locKey, (b.locCounts.get(locKey) || 0) + 1);

      const c = effectiveCircuits.get(sym.id);
      if (c) b.circuits.add(c);
      if (sym.metadata.notes?.trim()) b.notes.add(sym.metadata.notes.trim());
    }

    // Estimate cable lengths from drawn connections
    const nodePos = new Map<string, { x: number; y: number }>();
    for (const s of floor.symbols) nodePos.set(s.id, { x: s.x, y: s.y });
    for (const p of floor.circuitPointers) nodePos.set(p.id, { x: p.x, y: p.y });
    for (const r of floor.risers) nodePos.set(r.id, { x: r.x, y: r.y });

    for (const conn of floor.connections) {
      const a = nodePos.get(conn.fromSymbolId);
      const b = nodePos.get(conn.toSymbolId);
      if (!a || !b) continue;
      const geom = computeConnectionGeometry(a, b, conn);
      let segLenPx = 0;
      if (geom.orthoPoints && geom.orthoPoints.length >= 4) {
        for (let i = 0; i < geom.orthoPoints.length - 2; i += 2) {
          segLenPx += Math.hypot(
            geom.orthoPoints[i + 2] - geom.orthoPoints[i],
            geom.orthoPoints[i + 3] - geom.orthoPoints[i + 1]
          );
        }
      } else {
        // Curved quadratic Bezier: approximate length via midpoint (labelX, labelY)
        segLenPx =
          Math.hypot(geom.labelX - a.x, geom.labelY - a.y) +
          Math.hypot(b.x - geom.labelX, b.y - geom.labelY);
      }

      const meters = segLenPx / Math.max(5, ppm);
      const cType =
        conn.cableType?.trim() ||
        (conn.installationType === 'concealed'
          ? 'IX 3G2,5 i 16mm K-rør'
          : 'IFLI 3G2,5');
      const cKey = `${cType}::${conn.installationType}`;
      const existing = cableMap.get(cKey);
      if (existing) {
        existing.segmentCount += 1;
        existing.estimatedMeters += meters;
      } else {
        cableMap.set(cKey, {
          cableType: cType,
          installationType: conn.installationType,
          segmentCount: 1,
          estimatedMeters: meters,
        });
      }
    }
  }

  const products: ProductOrderRow[] = Array.from(prodMap.values())
    .map((b) => ({
      key: b.key,
      elNumber: b.elNumber,
      hasElNumber: Boolean(b.elNumber),
      symbolTypeId: b.symbolTypeId,
      productName: b.productName,
      category: b.category,
      quantity: b.quantity,
      locations: Array.from(b.locCounts.entries()).map(([loc, cnt]) => `${loc} (${cnt})`),
      circuits: Array.from(b.circuits).sort(naturalCompare),
      sampleNotes: b.notes.size > 0 ? Array.from(b.notes).slice(0, 2).join(' · ') : undefined,
    }))
    .sort((a, b) => {
      // Items with El-number first, sorted by El-number, then items missing El-number
      if (a.hasElNumber && !b.hasElNumber) return -1;
      if (!a.hasElNumber && b.hasElNumber) return 1;
      if (a.hasElNumber && b.hasElNumber) {
        const cmp = naturalCompare(a.elNumber, b.elNumber);
        if (cmp !== 0) return cmp;
      }
      return a.productName.localeCompare(b.productName, 'nb');
    });

  const cables = Array.from(cableMap.values())
    .map((c) => ({ ...c, estimatedMeters: Math.ceil(c.estimatedMeters * 10) / 10 }))
    .sort((a, b) => b.estimatedMeters - a.estimatedMeters);

  return { products, cables };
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

function safeSlug(text: string): string {
  return (text || 'installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
}

/**
 * Eksporterer Kursliste (Kursfortegnelse) som direkte A4-PDF (jsPDF).
 */
export function exportCircuitSchedulePdf(
  settings: ProjectSettings,
  revision: Revision,
  rows: CircuitScheduleRow[],
  scopeLabel: string
): ExportActionResult {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const pageW = 297;
  const pageH = 210;
  const m = 12;
  const contentW = pageW - m * 2;
  const dateStr = formatNorwegianDate(new Date().toISOString());

  let y = m + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('KURSLISTE / KURSFORTEGNELSE', m, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${settings.companyName || 'Installasjonsplan'} · ${settings.projectName || 'Prosjekt'}${
      settings.projectNumber ? ` (#${settings.projectNumber})` : ''
    } · ${settings.address || ''}`,
    m,
    y + 5.5
  );
  doc.text(
    `${scopeLabel} · ${revision.versionLabel} · Dato: ${dateStr}`,
    pageW - m,
    y + 5.5,
    { align: 'right' }
  );

  y += 10;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(m, y, pageW - m, y);
  y += 5;

  const cols = [
    { label: 'Kurs', x: m, w: 20 },
    { label: 'Kursfortegnelse (Rom & funksjon)', x: m + 20, w: 72 },
    { label: 'Etasje', x: m + 92, w: 26 },
    { label: 'Utstyr (antall)', x: m + 118, w: 78 },
    { label: 'Kabel / Forlegning', x: m + 196, w: 43 },
    { label: 'Sluttkontroll', x: m + 239, w: contentW - 239 },
  ];

  const drawHeader = (topY: number) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(m, topY, contentW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    for (const c of cols) {
      doc.text(c.label, c.x + 1.8, topY + 5);
    }
    return topY + 7.5;
  };

  y = drawHeader(y);

  const uniqueBoardIds = new Set(rows.map((r) => r.boardId || '__NONE__'));
  const showBoardGroupHeaders = uniqueBoardIds.size > 1;
  let lastBoardKey: string | null = null;

  rows.forEach((row, idx) => {
    const boardKey = row.boardId || '__NONE__';
    if (showBoardGroupHeaders && boardKey !== lastBoardKey) {
      if (y + 15 > pageH - 14) {
        doc.addPage('a4', 'landscape');
        y = drawHeader(m);
      }
      doc.setFillColor(239, 246, 255);
      doc.rect(m, y, contentW, 6.8, 'F');
      doc.setDrawColor(191, 219, 254);
      doc.setLineWidth(0.25);
      doc.line(m, y + 6.8, m + contentW, y + 6.8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(30, 58, 138);
      doc.text(`FORDELING / SKAP: ${row.boardName}`, m + 2, y + 4.7);
      y += 6.8;
      lastBoardKey = boardKey;
    }

    const descLines = doc.splitTextToSize(row.autoDescription, cols[1].w - 3.5);
    const equipText = row.equipmentCounts.map((e) => `${e.count}x ${e.name}`).join(', ');
    const equipLines = doc.splitTextToSize(equipText, cols[3].w - 3.5);
    const cableText = row.cableTypes.join(', ') || '–';
    const cableLines = doc.splitTextToSize(cableText, cols[4].w - 3.5);
    const inspParts = [
      `${row.inspectionSummary.pass}/${row.totalPoints} OK`,
      row.inspectionSummary.maxContinuityOhm ? `R:${row.inspectionSummary.maxContinuityOhm}Ohm` : '',
      row.inspectionSummary.minIkAmp ? `Ik:${row.inspectionSummary.minIkAmp}A` : '',
      row.inspectionSummary.maxRcdMs ? `JFB:${row.inspectionSummary.maxRcdMs}ms` : '',
    ].filter(Boolean);
    const inspLines = doc.splitTextToSize(inspParts.join(' · '), cols[5].w - 3.5);

    const maxLines = Math.max(
      1,
      descLines.length,
      equipLines.length,
      cableLines.length,
      inspLines.length
    );
    const rowH = Math.max(7.5, maxLines * 4.2 + 3.2);

    if (y + rowH > pageH - 14) {
      doc.addPage('a4', 'landscape');
      y = drawHeader(m);
    }

    if (row.isUnassigned) {
      doc.setFillColor(254, 243, 199);
      doc.rect(m, y, contentW, rowH, 'F');
    } else if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(m, y, contentW, rowH, 'F');
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(m, y + rowH, m + contentW, y + rowH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(row.isUnassigned ? 180 : 15, row.isUnassigned ? 83 : 23, row.isUnassigned ? 9 : 42);
    doc.text(row.isUnassigned ? 'Mangler' : row.circuit, cols[0].x + 1.8, y + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(descLines, cols[1].x + 1.8, y + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    doc.text(row.floors.join(', '), cols[2].x + 1.8, y + 4.8, { maxWidth: cols[2].w - 3 });
    doc.text(equipLines, cols[3].x + 1.8, y + 4.8);
    doc.text(cableLines, cols[4].x + 1.8, y + 4.8);
    doc.text(inspLines, cols[5].x + 1.8, y + 4.8);

    y += rowH;
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Generert av Installasjonsplan · ${settings.projectName}`, m, pageH - 6);
    doc.text(`Side ${p} av ${totalPages}`, pageW - m, pageH - 6, { align: 'right' });
  }

  const fileName = `kursliste-${safeSlug(settings.projectName)}-${safeSlug(revision.versionLabel)}.pdf`;
  doc.save(fileName);
  return { status: 'exported', message: `Lastet ned kursliste «${fileName}».` };
}

/**
 * Eksporterer Kursliste som Excel-vennlig CSV (UTF-8 BOM).
 */
export function exportCircuitScheduleCsv(
  settings: ProjectSettings,
  revision: Revision,
  rows: CircuitScheduleRow[]
): ExportActionResult {
  const lines = [
    `Kursliste / Kursfortegnelse;${csvCell(settings.projectName)}`,
    `Prosjektnummer;${csvCell(settings.projectNumber)}`,
    `Revisjon;${csvCell(revision.versionLabel)}`,
    `Dato;${csvCell(formatNorwegianDate(new Date().toISOString()))}`,
    '',
    'Skap / Fordeling;Kursnr;Kursfortegnelse (Rom og utstyr);Etasje;Rombeskrivelser;Utstyrsliste;Antall punkt;Kabeltype;Sluttkontroll OK',
  ];

  for (const r of rows) {
    const roomDescs = r.rooms
      .filter((rm) => rm.description)
      .map((rm) => `${rm.name}: ${rm.description}`)
      .join(' | ');
    const equip = r.equipmentCounts.map((e) => `${e.count}x ${e.name}`).join(', ');
    lines.push(
      [
        csvCell(r.boardName),
        csvCell(r.isUnassigned ? 'Ikke tildelt' : r.circuit),
        csvCell(r.autoDescription),
        csvCell(r.floors.join(', ')),
        csvCell(roomDescs),
        csvCell(equip),
        r.totalPoints,
        csvCell(r.cableTypes.join(', ')),
        csvCell(`${r.inspectionSummary.pass}/${r.totalPoints}`),
      ].join(';')
    );
  }

  const fileName = `kursliste-${safeSlug(settings.projectName)}-${safeSlug(revision.versionLabel)}.csv`;
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { status: 'exported', message: `Lastet ned Excel/CSV kursliste (${fileName}).` };
}

/**
 * Eksporterer Produkt- og bestillingsliste (BOM med El-nummer) som A4-PDF (jsPDF).
 */
export function exportProductOrderPdf(
  settings: ProjectSettings,
  revision: Revision,
  products: ProductOrderRow[],
  cables: CableEstimateRow[],
  scopeLabel: string
): ExportActionResult {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210;
  const pageH = 297;
  const m = 12;
  const contentW = pageW - m * 2;
  const dateStr = formatNorwegianDate(new Date().toISOString());

  let y = m + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('PRODUKT- OG BESTILLINGSLISTE', m, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${settings.companyName || 'Installasjonsplan'} · ${settings.projectName || 'Prosjekt'}${
      settings.projectNumber ? ` (#${settings.projectNumber})` : ''
    }`,
    m,
    y + 5.5
  );
  if (settings.address) {
    doc.text(`Leveringsadresse: ${settings.address}`, m, y + 9.8);
  }
  doc.text(`${scopeLabel} · ${revision.versionLabel}`, pageW - m, y + 5.5, { align: 'right' });
  doc.text(`Dato: ${dateStr}`, pageW - m, y + 9.8, { align: 'right' });

  y += 14;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(m, y, pageW - m, y);
  y += 5;

  const cols = [
    { label: 'El-nr', x: m, w: 24 },
    { label: 'Produkt / Utstyr', x: m + 24, w: 66 },
    { label: 'Antall', x: m + 90, w: 18 },
    { label: 'Plassering (Etasje / Rom)', x: m + 108, w: 64 },
    { label: 'Mottatt', x: m + 172, w: contentW - 172 },
  ];

  const drawHeader = (topY: number) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(m, topY, contentW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    for (const c of cols) {
      doc.text(c.label, c.x + 1.8, topY + 5);
    }
    return topY + 7.5;
  };

  y = drawHeader(y);

  products.forEach((p, idx) => {
    const nameLines = doc.splitTextToSize(p.productName, cols[1].w - 3);
    const locLines = doc.splitTextToSize(p.locations.join(', '), cols[3].w - 3);
    const maxLines = Math.max(1, nameLines.length, locLines.length);
    const rowH = Math.max(7.5, maxLines * 4.1 + 3.2);

    if (y + rowH > pageH - 18) {
      doc.addPage('a4', 'portrait');
      y = drawHeader(m);
    }

    if (!p.hasElNumber) {
      doc.setFillColor(255, 251, 235);
      doc.rect(m, y, contentW, rowH, 'F');
    } else if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(m, y, contentW, rowH, 'F');
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(m, y + rowH, m + contentW, y + rowH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(p.hasElNumber ? 15 : 180, p.hasElNumber ? 23 : 83, p.hasElNumber ? 42 : 9);
    doc.text(p.hasElNumber ? p.elNumber : 'Mangler', cols[0].x + 1.8, y + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(nameLines, cols[1].x + 1.8, y + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.text(`${p.quantity} stk`, cols[2].x + 1.8, y + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);
    doc.text(locLines, cols[3].x + 1.8, y + 4.8);

    // Checkbox for goods receipt (varemottak)
    doc.setDrawColor(148, 163, 184);
    doc.rect(cols[4].x + 4, y + 2, 3.8, 3.8);

    y += rowH;
  });

  // Estimated cables section
  if (cables.length > 0) {
    y += 7;
    if (y > pageH - 35) {
      doc.addPage('a4', 'portrait');
      y = m + 4;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Estimert kabelforbruk (fra inntegnede forbindelser i plan)', m, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    for (const c of cables) {
      if (y > pageH - 16) {
        doc.addPage('a4', 'portrait');
        y = m + 4;
      }
      const modeTxt = c.installationType === 'concealed' ? 'Skjult' : 'Åpen';
      doc.text(
        `• ${c.cableType} (${modeTxt}): ca. ${c.estimatedMeters.toFixed(1).replace('.', ',')} m i plan (${c.segmentCount} strekk – husk tillegg for vertikale føringer)`,
        m + 2,
        y
      );
      y += 5;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Generert av Installasjonsplan · ${settings.projectName}`, m, pageH - 6);
    doc.text(`Side ${p} av ${totalPages}`, pageW - m, pageH - 6, { align: 'right' });
  }

  const fileName = `bestillingsliste-${safeSlug(settings.projectName)}-${safeSlug(revision.versionLabel)}.pdf`;
  doc.save(fileName);
  return { status: 'exported', message: `Lastet ned produkt- og bestillingsliste «${fileName}».` };
}

/**
 * Eksporterer Produkt- og bestillingsliste (BOM med El-nummer) som Excel/grossist-CSV (UTF-8 BOM).
 */
export function exportProductOrderCsv(
  settings: ProjectSettings,
  revision: Revision,
  products: ProductOrderRow[],
  cables: CableEstimateRow[]
): ExportActionResult {
  const lines = [
    `Produkt- og bestillingsliste;${csvCell(settings.projectName)}`,
    `Prosjektnummer;${csvCell(settings.projectNumber)}`,
    `Leveringsadresse;${csvCell(settings.address)}`,
    `Revisjon;${csvCell(revision.versionLabel)}`,
    `Dato;${csvCell(formatNorwegianDate(new Date().toISOString()))}`,
    '',
    'El-nummer;Antall;Enhet;Produktnavn;Kategori;Kurser;Plassering (Etasje og rom);Merknad',
  ];

  for (const p of products) {
    lines.push(
      [
        csvCell(p.elNumber),
        p.quantity,
        'stk',
        csvCell(p.productName),
        csvCell(p.category),
        csvCell(p.circuits.join(', ')),
        csvCell(p.locations.join(', ')),
        csvCell(p.sampleNotes || ''),
      ].join(';')
    );
  }

  if (cables.length > 0) {
    lines.push('');
    lines.push('ESTIMERT KABELFORBRUK (PLANMÅL)');
    lines.push('Kabeltype;Forlegning;Estimert lengde (m);Antall strekk');
    for (const c of cables) {
      lines.push(
        [
          csvCell(c.cableType),
          c.installationType === 'concealed' ? 'Skjult' : 'Åpen',
          c.estimatedMeters.toFixed(1).replace('.', ','),
          c.segmentCount,
        ].join(';')
      );
    }
  }

  const fileName = `bestillingsliste-${safeSlug(settings.projectName)}-${safeSlug(revision.versionLabel)}.csv`;
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { status: 'exported', message: `Lastet ned Excel/grossist-CSV (${fileName}).` };
}

/**
 * Åpner utskriftsklar HTML-visning for enten Kursliste eller Produkt-/Bestillingsliste.
 */
export function exportScheduleHtml(
  mode: 'circuits' | 'products',
  settings: ProjectSettings,
  revision: Revision,
  data: {
    circuits?: CircuitScheduleRow[];
    products?: ProductOrderRow[];
    cables?: CableEstimateRow[];
    scopeLabel: string;
  }
): ExportActionResult {
  const dateStr = formatNorwegianDate(new Date().toISOString());
  const isCircuits = mode === 'circuits';
  const title = isCircuits ? 'Kursliste / Kursfortegnelse' : 'Produkt- og bestillingsliste';

  let tableHtml = '';
  if (isCircuits) {
    const rows = data.circuits || [];
    const showBoards = new Set(rows.map((r) => r.boardId || '__NONE__')).size > 1;
    let prevBoardKey: string | null = null;
    tableHtml = `
      <table>
        <thead>
          <tr>
            <th>Kursnr</th>
            <th>Kursfortegnelse (Rom & funksjon)</th>
            <th>Etasje</th>
            <th>Utstyr</th>
            <th>Kabel</th>
            <th>Sluttkontroll</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map((r) => {
              const bKey = r.boardId || '__NONE__';
              const groupRow =
                showBoards && bKey !== prevBoardKey
                  ? `<tr class="group-row"><td colspan="6"><strong>Fordeling / Skap: ${escapeHtml(
                      r.boardName
                    )}</strong></td></tr>`
                  : '';
              prevBoardKey = bKey;
              return `${groupRow}
            <tr class="${r.isUnassigned ? 'warn' : ''}">
              <td><strong>${escapeHtml(r.isUnassigned ? 'Mangler' : r.circuit)}</strong></td>
              <td>
                <strong>${escapeHtml(r.autoDescription)}</strong>
                ${r.rooms
                  .filter((rm) => rm.description)
                  .map(
                    (rm) =>
                      `<div class="sub">${escapeHtml(rm.name)}: ${escapeHtml(
                        rm.description || ''
                      )}</div>`
                  )
                  .join('')}
              </td>
              <td>${escapeHtml(r.floors.join(', '))}</td>
              <td>${escapeHtml(
                r.equipmentCounts.map((e) => `${e.count}× ${e.name}`).join(', ')
              )}</td>
              <td>${escapeHtml(r.cableTypes.join(', ') || '–')}</td>
              <td>${r.inspectionSummary.pass}/${r.totalPoints} OK</td>
            </tr>`;
            })
            .join('')}
        </tbody>
      </table>`;
  } else {
    const prods = data.products || [];
    const cables = data.cables || [];
    tableHtml = `
      <table>
        <thead>
          <tr>
            <th>El-nr</th>
            <th>Produkt / Utstyr</th>
            <th style="text-align:right">Antall</th>
            <th>Kurser</th>
            <th>Plassering (Etasje & rom)</th>
          </tr>
        </thead>
        <tbody>
          ${prods
            .map(
              (p) => `
            <tr class="${!p.hasElNumber ? 'warn' : ''}">
              <td class="mono"><strong>${escapeHtml(p.elNumber || 'Mangler El-nr')}</strong></td>
              <td><strong>${escapeHtml(p.productName)}</strong><div class="sub">${escapeHtml(
                p.category
              )}</div></td>
              <td style="text-align:right;white-space:nowrap"><strong>${p.quantity} stk</strong></td>
              <td>${escapeHtml(p.circuits.join(', ') || '–')}</td>
              <td>${escapeHtml(p.locations.join(', '))}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
      ${
        cables.length > 0
          ? `<h2>Estimert kabelforbruk (planmål fra forbindelser)</h2>
             <table>
               <thead><tr><th>Kabeltype</th><th>Forlegning</th><th style="text-align:right">Estimert lengde</th><th style="text-align:right">Strekk</th></tr></thead>
               <tbody>
                 ${cables
                   .map(
                     (c) =>
                       `<tr><td><strong>${escapeHtml(c.cableType)}</strong></td><td>${
                         c.installationType === 'concealed' ? 'Skjult' : 'Åpen'
                       }</td><td style="text-align:right">${c.estimatedMeters
                         .toFixed(1)
                         .replace('.', ',')} m</td><td style="text-align:right">${
                         c.segmentCount
                       }</td></tr>`
                   )
                   .join('')}
               </tbody>
             </table>`
          : ''
      }`;
  }

  const safeLogoSrc = toSafeHtmlImageAttr(settings.companyLogoDataUrl);
  const html = `<!doctype html>
<html lang="nb">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
  <title>${title} – ${escapeHtml(settings.projectName || 'Installasjonsplan')}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 20px; }
    .toolbar { max-width: 1000px; margin: 0 auto 14px; display: flex; justify-content: flex-end; }
    .btn { background: #1d4ed8; color: #fff; border: none; padding: 10px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; }
    .sheet { max-width: 1000px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 18px; }
    .logo { max-height: 44px; max-width: 140px; object-fit: contain; margin-bottom: 6px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    h2 { font-size: 14px; margin: 22px 0 8px; text-transform: uppercase; color: #334155; }
    .meta { font-size: 12px; color: #475569; line-height: 1.55; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #0f172a; color: #fff; font-size: 11px; text-transform: uppercase; }
    tr:nth-child(even) td { background: #f8fafc; }
    tr.warn td { background: #fffbeb; }
    tr.group-row td { background: #eff6ff; color: #1e3a8a; font-size: 12px; letter-spacing: 0.02em; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .sheet { border: none; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar"><button class="btn" onclick="window.print()">Skriv ut / Lagre som PDF</button></div>
  <div class="sheet">
    <div class="header">
      <div>
        ${safeLogoSrc ? `<img class="logo" src="${safeLogoSrc}" alt="Logo" />` : ''}
        <h1>${title}</h1>
        <div class="meta">
          <strong>${escapeHtml(settings.companyName || 'Installasjonsplan')}</strong><br/>
          Prosjekt: ${escapeHtml(settings.projectName || '–')} (${escapeHtml(settings.projectNumber || '–')})<br/>
          Adresse: ${escapeHtml(settings.address || '–')}
        </div>
      </div>
      <div class="meta" style="text-align:right">
        <strong>Omfang:</strong> ${escapeHtml(data.scopeLabel)}<br/>
        <strong>Revisjon:</strong> ${escapeHtml(revision.versionLabel)}<br/>
        <strong>Dato:</strong> ${dateStr}
      </div>
    </div>
    ${tableHtml}
  </div>
</body>
</html>`;

  const win = window.open('', '_blank');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    return { status: 'exported', message: `Åpnet utskriftsvisning for ${title.toLowerCase()}.` };
  }

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${isCircuits ? 'kursliste' : 'bestillingsliste'}-${safeSlug(settings.projectName)}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { status: 'exported', message: `Lastet ned HTML for ${title.toLowerCase()}.` };
}
