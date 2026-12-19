import { create } from 'zustand';
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware';
import { temporal } from 'zundo';

const memoryFallback = new Map<string, string>();
let onStorageIssueCallback: ((msg: string | null) => void) | null = null;

const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      onStorageIssueCallback?.(
        'Nettleseren blokkerer automatisk lagring for lokale filer. Bruk «Lagre prosjektfil» før du lukker fanen.'
      );
      return memoryFallback.get(name) ?? null;
    }
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value);
      onStorageIssueCallback?.(null);
    } catch (err) {
      memoryFallback.set(name, value);
      const isQuota =
        err instanceof DOMException &&
        (err.name === 'QuotaExceededError' || err.code === 22);
      onStorageIssueCallback?.(
        isQuota
          ? 'Nettleserens hurtiglagring (~5 MB) er full (ofte pga. store PDF-er). Bruk «Lagre prosjektfil» for å sikre arbeidet ditt!'
          : 'Kunne ikke autolagre i nettleseren. Bruk «Lagre prosjektfil» for å ta sikkerhetskopi før du lukker fanen.'
      );
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      memoryFallback.delete(name);
    }
  },
};
import {
  BackgroundPlan,
  ChecklistStep,
  CircuitPointer,
  Connection,
  CustomSymbol,
  DEFAULT_CHECKLIST_STEPS,
  DEFAULT_PRINT_SETTINGS,
  FloorPlan,
  InstallationType,
  Opening,
  PlacedSymbol,
  PrintSettings,
  ProjectData,
  ProjectSettings,
  Revision,
  RevisionCloud,
  RiserDirection,
  RiserPoint,
  RoomZone,
  RoutingStyle,
  SymbolInspection,
  SymbolMetadata,
  SymbolPhoto,
  TextNote,
  ToolType,
  ViewSettings,
  Wall,
} from '../types/project';
import {
  findConnectedCircuitGroup,
  findRoomForSymbol,
  mapPointBetweenFloors,
} from '../utils/geometryUtils';
import { findSymbolDefinition, isGenericBoxSymbol } from '../data/symbols';
import { createDemoProject } from '../data/demoProject';
export { createDemoProject };
import {
  clampTitleBlockInsidePrintFrame,
  computeDefaultSheetOverlayPositions,
  computePrintFrameMetrics,
  getFloorContentBounds,
  resolvePrintSettings,
  snapTitleBlockInsideIfNearFrame,
} from '../utils/printUtils';
import {
  AlignMode,
  computeAlignedSymbolPositions,
  computeDistributedSymbolPositions,
  computeRoomSymmetricPositions,
  findCommonRoomForSymbols,
} from '../utils/alignmentUtils';

export type SelectedEntity =
  | { type: 'symbol'; id: string }
  | { type: 'wall'; id: string }
  | { type: 'opening'; id: string }
  | { type: 'room'; id: string }
  | { type: 'cloud'; id: string }
  | { type: 'connection'; id: string }
  | { type: 'circuitPointer'; id: string }
  | { type: 'riser'; id: string }
  | { type: 'textNote'; id: string }
  | null;

export interface DiffModeState {
  enabled: boolean;
  baseRevisionId: string | null;
  targetRevisionId: string | null;
}

export interface StageFocusRequest {
  x: number;
  y: number;
  zoom?: number;
  nonce: number;
}

export interface ConnectionDraftDefaults {
  installationType: InstallationType;
  routingStyle: RoutingStyle;
}

export interface RiserDraftDefaults {
  direction: RiserDirection;
  autoCreateMirror: boolean;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function nextVersionLabel(existing: Revision[]): string {
  let maxMajor = 1;
  let maxMinor = -1;
  for (const rev of existing) {
    const match = rev.versionLabel.match(/(\d+)\.(\d+)/);
    if (match) {
      const maj = parseInt(match[1], 10);
      const min = parseInt(match[2], 10);
      if (maj > maxMajor || (maj === maxMajor && min > maxMinor)) {
        maxMajor = maj;
        maxMinor = min;
      }
    }
  }
  if (maxMinor < 0) return `Rev 1.${existing.length}`;
  return `Rev ${maxMajor}.${maxMinor + 1}`;
}

export function getActiveFloorFromRevision(
  revision: Revision,
  activeFloorId: string
): FloorPlan {
  const found = revision.floors.find((f) => f.id === activeFloorId);
  return found || revision.floors[0];
}

/**
 * Migrerer eventuelle eldre én-etasjes prosjekter i localStorage sømløst til fleretasjes datamodell.
 */
export function normalizeProjectData(raw: unknown): ProjectData {
  if (!raw || typeof raw !== 'object') return createDemoProject();
  const data = raw as Partial<ProjectData> & {
    revisions?: Array<Partial<Revision> & Record<string, unknown>>;
  };
  if (!Array.isArray(data.revisions) || data.revisions.length === 0) {
    return createDemoProject();
  }

  const migratedRevisions: Revision[] = data.revisions.map((rev) => {
    if (Array.isArray(rev.floors) && rev.floors.length > 0) {
      return {
        id: rev.id || generateId('rev'),
        versionLabel: rev.versionLabel || 'Rev 1.0',
        status: rev.status || 'draft',
        createdAt: rev.createdAt || new Date().toISOString(),
        approvedAt: rev.approvedAt,
        approvedBy: rev.approvedBy,
        changeDescription: rev.changeDescription,
        floors: rev.floors.map((f, idx) => ({
          ...f,
          levelIndex: f.levelIndex ?? idx,
          originPoint: f.originPoint || { x: 160, y: 120 },
          walls: f.walls || [],
          openings: f.openings || [],
          rooms: f.rooms || [],
          revisionClouds: f.revisionClouds || [],
          symbols: f.symbols || [],
          connections: f.connections || [],
          circuitPointers: f.circuitPointers || [],
          risers: f.risers || [],
          textNotes: f.textNotes || [],
          titleBlockPosition: f.titleBlockPosition || { x: 520, y: 715 },
          symbolLegendPosition: f.symbolLegendPosition
            ? { ...f.symbolLegendPosition }
            : { x: 160, y: 715 },
          printFramePosition: f.printFramePosition
            ? { ...f.printFramePosition }
            : undefined,
        })),
      };
    }

    // Legacy single-floor revision -> wrap in "1. etasje"
    const legacy = rev as unknown as Record<string, unknown>;
    const legacyFloor: FloorPlan = {
      id: 'floor-1',
      name: '1. etasje',
      levelIndex: 0,
      originPoint: { x: 160, y: 120 },
      background: legacy.background as BackgroundPlan | undefined,
      walls: (legacy.walls as Wall[]) || [],
      openings: (legacy.openings as Opening[]) || [],
      rooms: [],
      revisionClouds: (legacy.revisionClouds as RevisionCloud[]) || [],
      symbols: (legacy.symbols as PlacedSymbol[]) || [],
      connections: (legacy.connections as Connection[]) || [],
      circuitPointers: (legacy.circuitPointers as CircuitPointer[]) || [],
      risers: [],
      titleBlockPosition:
        (legacy.titleBlockPosition as { x: number; y: number }) || { x: 520, y: 715 },
    };

    return {
      id: rev.id || generateId('rev'),
      versionLabel: rev.versionLabel || 'Rev 1.0',
      status: rev.status || 'draft',
      createdAt: rev.createdAt || new Date().toISOString(),
      approvedAt: rev.approvedAt,
      approvedBy: rev.approvedBy,
      changeDescription: rev.changeDescription,
      floors: [legacyFloor],
    };
  });

  const activeRevisionId =
    migratedRevisions.find((r) => r.id === data.activeRevisionId)?.id ||
    migratedRevisions[migratedRevisions.length - 1].id;
  const activeRev =
    migratedRevisions.find((r) => r.id === activeRevisionId) || migratedRevisions[0];
  const activeFloorId =
    activeRev.floors.find((f) => f.id === data.activeFloorId)?.id ||
    activeRev.floors[0].id;

  const baseSettings = data.settings || createDemoProject().settings;
  const resolvedPrintSettings: PrintSettings = {
    ...DEFAULT_PRINT_SETTINGS,
    ...(baseSettings.printSettings || {}),
  };
  const approvedCount = migratedRevisions.filter((r) => r.status === 'approved').length;

  // Sørg for at eldre lagrede prosjekter med tittelfelt helt i hjørnet eller ekstra revisjonsrader
  // også klemmes pent innenfor utskriftsrammen ved innlasting.
  const healedRevisions = migratedRevisions.map((rev) => ({
    ...rev,
    floors: rev.floors.map((fl) => {
      const ppm = fl.background?.pixelsPerMeter || 80;
      const frame = computePrintFrameMetrics(fl, resolvedPrintSettings, ppm, true);
      return {
        ...fl,
        titleBlockPosition: snapTitleBlockInsideIfNearFrame(
          fl.titleBlockPosition,
          frame,
          approvedCount
        ),
      };
    }),
  }));

  return {
    id: data.id || generateId('proj'),
    settings: {
      ...baseSettings,
      printSettings: resolvedPrintSettings,
    },
    revisions: healedRevisions,
    activeRevisionId,
    activeFloorId,
    customSymbols: data.customSymbols || [],
    updatedAt: data.updatedAt || new Date().toISOString(),
  };
}

export function createBlankProject(): ProjectData {
  const revId = generateId('rev');
  const floor1Id = generateId('floor');
  const now = new Date().toISOString();

  const blankDraft: FloorPlan = {
    id: floor1Id,
    name: '1. etasje',
    levelIndex: 0,
    originPoint: { x: 160, y: 120 },
    walls: [],
    openings: [],
    rooms: [],
    revisionClouds: [],
    symbols: [],
    connections: [],
    circuitPointers: [],
    risers: [],
    titleBlockPosition: { x: -230, y: 796 },
    symbolLegendPosition: { x: -230, y: -144 },
  };
  const blankFrame = computePrintFrameMetrics(
    blankDraft,
    DEFAULT_PRINT_SETTINGS,
    80,
    true
  );
  const blankOverlays = computeDefaultSheetOverlayPositions(blankFrame, 0);
  const floor1: FloorPlan = {
    ...blankDraft,
    titleBlockPosition: blankOverlays.titleBlockPosition,
    symbolLegendPosition: blankOverlays.symbolLegendPosition,
  };

  const initialRevision: Revision = {
    id: revId,
    versionLabel: 'Rev 1.0',
    status: 'draft',
    createdAt: now,
    floors: [floor1],
  };

  return {
    id: generateId('proj'),
    settings: {
      companyName: 'Mitt Elektrofirma AS',
      projectName: 'Nytt elektroprosjekt',
      projectNumber: '2026-0001',
      address: '',
      drawnBy: '',
      checklistSteps: DEFAULT_CHECKLIST_STEPS.map((s) => ({ ...s })),
      printSettings: { ...DEFAULT_PRINT_SETTINGS },
    },
    revisions: [initialRevision],
    activeRevisionId: revId,
    activeFloorId: floor1Id,
    customSymbols: [],
    updatedAt: now,
  };
}

const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  showGrid: true,
  showCircuit: true,
  showElNumber: false,
  showInspection: true,
  showProgress: false,
  showTitleBlock: true,
  showRevisionClouds: true,
  showConnections: true,
  showConnectionCircuits: false,
  showOriginPoint: true,
  showPrintFrame: false,
  showRooms: true,
  showSymbolLegend: false,
  showSmartGuides: true,
  showTextNotes: true,
  lockArchitecture: false,
  overlayFloorId: null,
  overlayOpacity: 0.28,
  snapDistancePx: 24,
  suppressInspectorOnPlace: false,
  activeProgressStepId: null,
};

interface ProjectStoreState {
  project: ProjectData;
  viewSettings: ViewSettings;
  activeTool: ToolType;
  activeSymbolTypeId: string;
  activeGenericLetter: string;
  selectedEntity: SelectedEntity;
  selectedSymbolIds: string[];
  multiSelectMode: boolean;
  quickCheckMode: boolean;
  diffMode: DiffModeState;
  stageFocusRequest: StageFocusRequest | null;
  connectionDefaults: ConnectionDraftDefaults;
  riserDefaults: RiserDraftDefaults;
  /** Husker veggtykkelsen (px) fra forrige vegg brukeren tegnet eller jobbet med */
  lastWallThickness: number;
  /** Lagrer fullstendig sikkerhetskopi rett før KI-import for garantert 1-klikks angring */
  aiImportBackup: {
    project: ProjectData;
    lockArchitecture: boolean;
    importedAt: string;
    summary: string;
    targetRevisionLabel: string;
    floorName: string;
    createdNewRevision: boolean;
  } | null;
  storageWarning: string | null;

  // Helpers
  getActiveRevision: () => Revision;
  getActiveFloor: () => FloorPlan;
  dismissStorageWarning: () => void;

  // UI state setters
  setActiveTool: (tool: ToolType) => void;
  setActiveSymbolTypeId: (symbolTypeId: string) => void;
  setActiveGenericLetter: (code: string) => void;
  startPlacingGenericCode: (code: string, concealed?: boolean) => void;
  setSelectedEntity: (entity: SelectedEntity) => void;
  setLastWallThickness: (thickness: number) => void;
  updateViewSettings: (partial: Partial<ViewSettings>) => void;
  setLockArchitecture: (locked: boolean) => void;
  setActiveProgressStep: (stepId: string | null) => void;
  setQuickCheckMode: (enabled: boolean) => void;
  requestStageFocus: (x: number, y: number, zoom?: number) => void;
  setConnectionInstallationType: (installationType: InstallationType) => void;
  setConnectionRoutingStyle: (routingStyle: RoutingStyle) => void;
  setRiserDefaults: (partial: Partial<RiserDraftDefaults>) => void;

  // Floors
  setActiveFloor: (floorId: string) => void;
  addFloor: (
    name: string,
    position: 'above' | 'below',
    copyWallsMode?: boolean | 'outer' | 'all' | 'none'
  ) => FloorPlan | null;
  renameFloor: (floorId: string, name: string) => void;
  deleteFloor: (floorId: string) => void;
  setFloorOriginPoint: (pos: { x: number; y: number }) => void;

  // Project settings
  updateSettings: (partial: Partial<ProjectSettings>) => void;
  updatePrintSettings: (partial: Partial<PrintSettings>) => void;
  addChecklistStep: (label: string, color: string) => void;
  updateChecklistStep: (id: string, partial: Partial<ChecklistStep>) => void;
  deleteChecklistStep: (id: string) => void;

  // Custom symbols
  addCustomSymbol: (symbol: Omit<CustomSymbol, 'id'>) => CustomSymbol;
  deleteCustomSymbol: (id: string) => void;

  // Background
  setBackground: (bg: BackgroundPlan) => void;
  updateBackground: (partial: Partial<BackgroundPlan>) => void;
  scaleBackgroundByCalibration: (
    measuredPx: number,
    realMeters: number,
    targetPixelsPerMeter: number,
    anchorWorld?: { x: number; y: number }
  ) => void;
  setBackgroundScalePercent: (percent: number) => void;
  removeBackground: () => void;

  // Architecture
  addWall: (wall: Omit<Wall, 'id'>) => Wall | null;
  updateWall: (id: string, partial: Partial<Wall>) => void;
  deleteWall: (id: string) => void;
  addOpening: (opening: Omit<Opening, 'id'>) => Opening | null;
  updateOpening: (id: string, partial: Partial<Opening>) => void;
  deleteOpening: (id: string) => void;

  // Rooms (Romsoner med beskrivelser)
  addRoom: (room: Omit<RoomZone, 'id'>, assignSymbolsInside?: boolean) => RoomZone | null;
  updateRoom: (id: string, partial: Partial<RoomZone>, syncSymbolRoomNames?: boolean) => void;
  assignRoomToSymbolsInside: (roomId: string) => number;
  deleteRoom: (id: string) => void;

  // Revision clouds
  addRevisionCloud: (cloud: Omit<RevisionCloud, 'id'>) => RevisionCloud | null;
  addRevisionCloudsBatch: (clouds: Omit<RevisionCloud, 'id'>[], replaceExisting?: boolean) => RevisionCloud[];
  addRevisionCloudsAcrossFloors: (
    cloudsByFloor: Record<string, Omit<RevisionCloud, 'id'>[]>
  ) => number;
  updateRevisionCloud: (id: string, partial: Partial<RevisionCloud>) => void;
  deleteRevisionCloud: (id: string) => void;

  // Text notes (Tekst og notater på tegning)
  addTextNote: (note: Omit<TextNote, 'id'>) => TextNote | null;
  updateTextNote: (id: string, partial: Partial<TextNote>) => void;
  deleteTextNote: (id: string) => void;

  // Symbols
  addSymbol: (symbol: Omit<PlacedSymbol, 'id'>) => PlacedSymbol | null;
  stackSymbolOutward: (
    sourceSymbolId: string,
    newSymbolTypeId: string,
    offsetPx: number,
    normalX: number,
    normalY: number,
    newRotation: number,
    defaultHeightCm?: number
  ) => PlacedSymbol | null;
  updateSymbol: (id: string, partial: Partial<PlacedSymbol>) => void;
  replaceSymbolType: (
    id: string,
    newSymbolTypeId: string,
    defaultDimensionsMm?: { widthMm: number; depthMm: number; heightMm: number },
    defaultHeightCm?: number
  ) => void;
  updateSymbolMetadata: (id: string, partial: Partial<SymbolMetadata>) => void;
  updateSymbolInspection: (id: string, partial: Partial<SymbolInspection>) => void;
  toggleSymbolChecklist: (symbolId: string, stepId: string) => void;
  addSymbolPhoto: (
    symbolId: string,
    photo: Omit<SymbolPhoto, 'id' | 'takenAt'>
  ) => SymbolPhoto | null;
  updateSymbolPhoto: (
    symbolId: string,
    photoId: string,
    partial: Partial<Omit<SymbolPhoto, 'id'>>
  ) => void;
  deleteSymbolPhoto: (symbolId: string, photoId: string) => void;
  rotateSymbol: (id: string, deltaDeg: number) => void;
  deleteSymbol: (id: string) => void;

  // Multi-select & Batch Alignment / Distribution
  setSelectedSymbolIds: (ids: string[]) => void;
  toggleSymbolInSelection: (id: string) => void;
  clearMultiSelection: () => void;
  setMultiSelectMode: (enabled: boolean) => void;
  alignSelectedSymbols: (mode: AlignMode) => number;
  distributeSelectedSymbols: (
    axis: 'horizontal' | 'vertical'
  ) => { count: number; spacingPx: number } | null;
  distributeSelectedSymbolsInRoom: (
    axis: 'horizontal' | 'vertical'
  ) => { count: number; roomName: string; spacingPx: number; edgePx: number } | null;
  moveSelectedSymbols: (dx: number, dy: number) => void;
  batchUpdateSelectedSymbolsMetadata: (
    partial: Partial<SymbolMetadata>,
    options?: { applyToAllFloorsSameType?: boolean }
  ) => number;
  deleteSelectedSymbols: () => number;

  // Connections
  addConnection: (conn: Omit<Connection, 'id'>) => Connection | null;
  updateConnection: (id: string, partial: Partial<Connection>) => void;
  deleteConnection: (id: string) => void;
  propagateCircuitToConnected: (
    startNodeIds: string[],
    circuit: string,
    excludeConnectionId?: string
  ) => number;

  // Circuit pointers (Kurspekere)
  addCircuitPointer: (ptr: Omit<CircuitPointer, 'id'>) => CircuitPointer | null;
  updateCircuitPointer: (id: string, partial: Partial<CircuitPointer>) => void;
  deleteCircuitPointer: (id: string) => void;

  // Risers (Før opp / Før ned mellom etasjer)
  addRiser: (
    riserInput: Omit<RiserPoint, 'id' | 'pairId'>,
    autoCreateMirror?: boolean
  ) => { created: RiserPoint; mirroredFloorName?: string } | null;
  updateRiser: (id: string, partial: Partial<RiserPoint>) => void;
  createMirrorForRiser: (riserId: string, targetFloorId: string) => string | null;
  deleteRiser: (id: string, deletePaired?: boolean) => void;

  // Title block, Symbol legend & Print frame
  updateTitleBlockPosition: (pos: { x: number; y: number }) => void;
  updateSymbolLegendPosition: (pos: { x: number; y: number }) => void;
  setPrintFramePosition: (pos: { x: number; y: number } | undefined) => void;
  centerPrintFrameOnFloor: () => void;
  snapTitleBlockToPrintFrame: () => void;

  // Revisions & Diff
  setActiveRevision: (revisionId: string) => void;
  lockActiveRevision: (changeDescription: string, approvedBy?: string) => void;
  createNewRevision: () => Revision;
  openDiffMode: (baseRevisionId?: string, targetRevisionId?: string) => void;
  closeDiffMode: () => void;
  setDiffRevisions: (baseRevisionId: string, targetRevisionId: string) => void;

  // Project reset & file import
  loadProjectData: (data: ProjectData) => void;
  resetToBlankProject: () => void;
  loadDemoProject: () => void;

  // AI floor import with guaranteed 1-click rollback + Undo integration
  applyAiFloorImport: (
    mergedFloor: FloorPlan,
    options: {
      mode: 'active-draft' | 'new-revision';
      lockArchitecture?: boolean;
      summary: string;
      changeDescription?: string;
    }
  ) => { appliedRevisionLabel: string; createdNewRevision: boolean } | null;
  undoLastAiImport: () => { restoredRevisionLabel: string; floorName: string } | null;
  dismissAiImportBackup: () => void;
}

function mutateActiveRevision(
  project: ProjectData,
  updater: (rev: Revision) => Revision,
  allowApproved = false
): ProjectData | null {
  const rev = project.revisions.find((r) => r.id === project.activeRevisionId);
  if (!rev) return null;
  if (rev.status === 'approved' && !allowApproved) return null;

  const updatedRev = updater(rev);
  return {
    ...project,
    revisions: project.revisions.map((r) => (r.id === rev.id ? updatedRev : r)),
    updatedAt: new Date().toISOString(),
  };
}

function mutateActiveFloor(
  project: ProjectData,
  updater: (floor: FloorPlan, rev: Revision) => FloorPlan,
  allowApproved = false
): ProjectData | null {
  return mutateActiveRevision(
    project,
    (rev) => {
      const targetFloor = getActiveFloorFromRevision(rev, project.activeFloorId);
      const updatedFloor = updater(targetFloor, rev);
      return {
        ...rev,
        floors: rev.floors.map((f) => (f.id === targetFloor.id ? updatedFloor : f)),
      };
    },
    allowApproved
  );
}

function findAdjacentFloor(
  floors: FloorPlan[],
  currentFloor: FloorPlan,
  dir: 'up' | 'down'
): FloorPlan | undefined {
  const sorted = [...floors].sort((a, b) => a.levelIndex - b.levelIndex);
  const idx = sorted.findIndex((f) => f.id === currentFloor.id);
  if (idx < 0) return undefined;
  return dir === 'up' ? sorted[idx + 1] : sorted[idx - 1];
}

/**
 * Normaliserer egendefinert kode (1–3 tegn, store bokstaver) for generelt firkantsymbol (generic-box).
 */
export function normalizeGenericCode(letter?: string): string {
  return (letter || '').trim().toUpperCase().slice(0, 3);
}

export interface GenericCodePreset {
  code: string;
  label: string;
  elNumber?: string;
  heightCm?: number;
  notes?: string;
  count: number;
}

/**
 * Samler alle unike generiske symbolkoder (f.eks. P1, V) som finnes i aktiv revisjon (på tvers av etasjer).
 */
export function collectGenericPresets(revision: Revision): GenericCodePreset[] {
  const map = new Map<string, GenericCodePreset>();
  for (const fl of revision.floors) {
    for (const sym of fl.symbols) {
      if (!isGenericBoxSymbol(sym.symbolTypeId)) continue;
      const code = normalizeGenericCode(sym.metadata.customLetter);
      if (!code) continue;
      const existing = map.get(code);
      if (existing) {
        existing.count += 1;
        if (!existing.label && sym.metadata.customLabel?.trim()) {
          existing.label = sym.metadata.customLabel.trim();
        }
        if (!existing.elNumber && sym.metadata.elNumber?.trim()) {
          existing.elNumber = sym.metadata.elNumber.trim();
        }
        if (existing.heightCm === undefined && sym.metadata.heightCm !== undefined) {
          existing.heightCm = sym.metadata.heightCm;
        }
        if (!existing.notes && sym.metadata.notes?.trim()) {
          existing.notes = sym.metadata.notes.trim();
        }
      } else {
        map.set(code, {
          code,
          label: sym.metadata.customLabel?.trim() || '',
          elNumber: sym.metadata.elNumber?.trim() || undefined,
          heightCm: sym.metadata.heightCm,
          notes: sym.metadata.notes?.trim() || undefined,
          count: 1,
        });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.code.localeCompare(b.code, 'nb', { numeric: true })
  );
}

function findGenericCodeDonor(
  revision: Revision,
  code: string,
  excludeSymbolId?: string
): PlacedSymbol | undefined {
  const norm = normalizeGenericCode(code);
  if (!norm) return undefined;
  let fallback: PlacedSymbol | undefined;
  for (const fl of revision.floors) {
    for (const sym of fl.symbols) {
      if (!isGenericBoxSymbol(sym.symbolTypeId) || sym.id === excludeSymbolId) continue;
      if (normalizeGenericCode(sym.metadata.customLetter) !== norm) continue;
      if (
        sym.metadata.customLabel?.trim() ||
        sym.metadata.elNumber?.trim() ||
        sym.metadata.notes?.trim()
      ) {
        return sym;
      }
      if (!fallback) fallback = sym;
    }
  }
  return fallback;
}

/**
 * Oppdaterer symbolets romnavn automatisk når symbolet flyttes eller snus mellom definerte romsoner.
 */
function syncMovedSymbolRoom(
  prevSym: PlacedSymbol,
  nextSym: PlacedSymbol,
  floor: FloorPlan,
  customSymbols: CustomSymbol[]
): PlacedSymbol {
  if (!floor.rooms || floor.rooms.length === 0) return nextSym;
  const moved =
    prevSym.x !== nextSym.x ||
    prevSym.y !== nextSym.y ||
    prevSym.rotation !== nextSym.rotation;
  if (!moved) return nextSym;

  const def = findSymbolDefinition(nextSym.symbolTypeId, customSymbols);
  const nextRoom = findRoomForSymbol(floor.rooms, nextSym, def);
  if (nextRoom) {
    if (nextSym.metadata.room !== nextRoom.name) {
      return {
        ...nextSym,
        metadata: { ...nextSym.metadata, room: nextRoom.name },
      };
    }
    return nextSym;
  }

  const prevRoom = findRoomForSymbol(floor.rooms, prevSym, def);
  if (prevRoom && nextSym.metadata.room === prevRoom.name) {
    return {
      ...nextSym,
      metadata: { ...nextSym.metadata, room: '' },
    };
  }
  return nextSym;
}

export function readLegacyLocalStorageProject(): ProjectData | null {
  try {
    const raw = window.localStorage.getItem('elektroplan-storage-v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { project?: unknown } };
    if (parsed?.state?.project && typeof parsed.state.project === 'object') {
      return normalizeProjectData(parsed.state.project);
    }
    return null;
  } catch {
    return null;
  }
}

export function clearLegacyLocalStorageProject(): void {
  try {
    window.localStorage.removeItem('elektroplan-storage-v1');
  } catch {
    // Ignore storage restriction
  }
}

export const useProjectStore = create<ProjectStoreState>()(
  persist(
    temporal(
      (set, get) => ({
        project: createDemoProject(),
        viewSettings: DEFAULT_VIEW_SETTINGS,
        activeTool: 'select',
        activeSymbolTypeId: 'double-socket-concealed',
        activeGenericLetter: '',
        selectedEntity: null,
        selectedSymbolIds: [],
        multiSelectMode: false,
        quickCheckMode: false,
        diffMode: {
          enabled: false,
          baseRevisionId: null,
          targetRevisionId: null,
        },
        stageFocusRequest: null,
        connectionDefaults: {
          installationType: 'concealed',
          routingStyle: 'curved',
        },
        riserDefaults: {
          direction: 'up',
          autoCreateMirror: true,
        },
        lastWallThickness: 8,
        aiImportBackup: null,
        storageWarning: null,

        dismissStorageWarning: () => set({ storageWarning: null }),

        getActiveRevision: () => {
          const { project } = get();
          return (
            project.revisions.find((r) => r.id === project.activeRevisionId) ||
            project.revisions[project.revisions.length - 1]
          );
        },

        getActiveFloor: () => {
          const { project } = get();
          const rev = get().getActiveRevision();
          return getActiveFloorFromRevision(rev, project.activeFloorId);
        },

        setActiveTool: (tool) =>
          set({
            activeTool: tool,
            selectedEntity: tool === 'select' ? get().selectedEntity : null,
            selectedSymbolIds: tool === 'select' ? get().selectedSymbolIds : [],
            multiSelectMode: tool === 'select' ? get().multiSelectMode : false,
          }),

        setActiveSymbolTypeId: (symbolTypeId) =>
          set({
            activeSymbolTypeId: symbolTypeId,
            activeTool: 'symbol',
            selectedSymbolIds: [],
            multiSelectMode: false,
          }),

        setActiveGenericLetter: (code) =>
          set({
            activeGenericLetter: normalizeGenericCode(code),
          }),

        startPlacingGenericCode: (code, concealed) =>
          set((state) => ({
            activeGenericLetter: normalizeGenericCode(code),
            activeSymbolTypeId:
              concealed !== undefined
                ? concealed
                  ? 'generic-box-concealed'
                  : 'generic-box'
                : isGenericBoxSymbol(state.activeSymbolTypeId)
                ? state.activeSymbolTypeId
                : 'generic-box',
            activeTool: 'symbol',
            selectedSymbolIds: [],
            multiSelectMode: false,
          })),

        setSelectedEntity: (entity) =>
          set((state) => {
            let nextThickness = state.lastWallThickness;
            if (entity?.type === 'wall') {
              const rev =
                state.project.revisions.find(
                  (r) => r.id === state.project.activeRevisionId
                ) || state.project.revisions[state.project.revisions.length - 1];
              const fl = getActiveFloorFromRevision(rev, state.project.activeFloorId);
              const found = fl.walls.find((w) => w.id === entity.id);
              if (found && Number.isFinite(found.thickness) && found.thickness > 0) {
                nextThickness = found.thickness;
              }
            }
            return {
              selectedEntity: entity,
              selectedSymbolIds: [],
              lastWallThickness: nextThickness,
            };
          }),

        setLastWallThickness: (thickness) =>
          set({
            lastWallThickness: Math.max(3, Math.min(40, Math.round(thickness))),
          }),

        setSelectedSymbolIds: (ids) => {
          const unique = Array.from(new Set(ids));
          set((state) => ({
            selectedSymbolIds: unique.length >= 2 || state.multiSelectMode ? unique : [],
            selectedEntity:
              unique.length === 1 && !state.multiSelectMode
                ? { type: 'symbol', id: unique[0] }
                : null,
          }));
        },

        toggleSymbolInSelection: (id) =>
          set((state) => {
            const base =
              state.selectedSymbolIds.length > 0
                ? state.selectedSymbolIds
                : state.selectedEntity?.type === 'symbol'
                ? [state.selectedEntity.id]
                : [];
            const exists = base.includes(id);
            const next = exists ? base.filter((x) => x !== id) : [...base, id];
            if (next.length >= 2) {
              return {
                selectedSymbolIds: next,
                selectedEntity: null,
              };
            }
            if (next.length === 1) {
              return {
                selectedSymbolIds: state.multiSelectMode ? next : [],
                selectedEntity: state.multiSelectMode
                  ? null
                  : { type: 'symbol', id: next[0] },
              };
            }
            return {
              selectedSymbolIds: [],
              selectedEntity: null,
            };
          }),

        clearMultiSelection: () =>
          set({
            selectedSymbolIds: [],
            multiSelectMode: false,
          }),

        setMultiSelectMode: (enabled) =>
          set((state) => {
            if (enabled) {
              const seed =
                state.selectedSymbolIds.length > 0
                  ? state.selectedSymbolIds
                  : state.selectedEntity?.type === 'symbol'
                  ? [state.selectedEntity.id]
                  : [];
              return {
                activeTool: 'select',
                multiSelectMode: true,
                selectedSymbolIds: seed,
                selectedEntity: null,
              };
            }
            return {
              multiSelectMode: false,
              selectedEntity:
                state.selectedSymbolIds.length === 1
                  ? { type: 'symbol', id: state.selectedSymbolIds[0] }
                  : state.selectedEntity,
              selectedSymbolIds:
                state.selectedSymbolIds.length >= 2 ? state.selectedSymbolIds : [],
            };
          }),

        alignSelectedSymbols: (mode) => {
          const state = get();
          if (state.selectedSymbolIds.length < 2) return 0;
          const activeFloor = state.getActiveFloor();
          const selected = activeFloor.symbols.filter((s) =>
            state.selectedSymbolIds.includes(s.id)
          );
          if (selected.length < 2) return 0;
          const posMap = computeAlignedSymbolPositions(selected, mode);
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            symbols: floor.symbols.map((s) =>
              posMap[s.id]
                ? syncMovedSymbolRoom(
                    s,
                    { ...s, x: posMap[s.id].x, y: posMap[s.id].y },
                    floor,
                    state.project.customSymbols
                  )
                : s
            ),
          }));
          if (!next) return 0;
          set({ project: next });
          return selected.length;
        },

        distributeSelectedSymbols: (axis) => {
          const state = get();
          if (state.selectedSymbolIds.length < 3) return null;
          const activeFloor = state.getActiveFloor();
          const selected = activeFloor.symbols.filter((s) =>
            state.selectedSymbolIds.includes(s.id)
          );
          if (selected.length < 3) return null;
          const res = computeDistributedSymbolPositions(selected, axis);
          if (!res) return null;
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            symbols: floor.symbols.map((s) =>
              res.positions[s.id]
                ? syncMovedSymbolRoom(
                    s,
                    { ...s, x: res.positions[s.id].x, y: res.positions[s.id].y },
                    floor,
                    state.project.customSymbols
                  )
                : s
            ),
          }));
          if (!next) return null;
          set({ project: next });
          return { count: selected.length, spacingPx: res.spacingPx };
        },

        distributeSelectedSymbolsInRoom: (axis) => {
          const state = get();
          if (state.selectedSymbolIds.length < 2) return null;
          const activeFloor = state.getActiveFloor();
          const selected = activeFloor.symbols.filter((s) =>
            state.selectedSymbolIds.includes(s.id)
          );
          if (selected.length < 2) return null;
          const room = findCommonRoomForSymbols(selected, activeFloor.rooms || []);
          if (!room) return null;
          const res = computeRoomSymmetricPositions(selected, room, axis);
          if (!res) return null;
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            symbols: floor.symbols.map((s) =>
              res.positions[s.id]
                ? syncMovedSymbolRoom(
                    s,
                    { ...s, x: res.positions[s.id].x, y: res.positions[s.id].y },
                    floor,
                    state.project.customSymbols
                  )
                : s
            ),
          }));
          if (!next) return null;
          set({ project: next });
          return {
            count: selected.length,
            roomName: room.name,
            spacingPx: res.spacingPx,
            edgePx: res.edgePx,
          };
        },

        moveSelectedSymbols: (dx, dy) => {
          const rdx = Math.round(dx);
          const rdy = Math.round(dy);
          if (rdx === 0 && rdy === 0) return;
          set((state) => {
            if (state.selectedSymbolIds.length === 0) return state;
            const idSet = new Set(state.selectedSymbolIds);
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              symbols: floor.symbols.map((s) =>
                idSet.has(s.id)
                  ? syncMovedSymbolRoom(
                      s,
                      { ...s, x: s.x + rdx, y: s.y + rdy },
                      floor,
                      state.project.customSymbols
                    )
                  : s
              ),
            }));
            return next ? { project: next } : state;
          });
        },

        batchUpdateSelectedSymbolsMetadata: (partial, options) => {
          const state = get();
          if (state.selectedSymbolIds.length === 0) return 0;
          const idSet = new Set(state.selectedSymbolIds);
          const activeFloor = state.getActiveFloor();
          const selectedSyms = activeFloor.symbols.filter((s) => idSet.has(s.id));
          if (selectedSyms.length === 0) return 0;

          const firstTypeId = selectedSyms[0].symbolTypeId;
          const allSameType = selectedSyms.every((s) => s.symbolTypeId === firstTypeId);

          if (options?.applyToAllFloorsSameType && allSameType) {
            const sharedCode = isGenericBoxSymbol(firstTypeId)
              ? normalizeGenericCode(selectedSyms[0].metadata.customLetter)
              : '';
            const allSameCode =
              !isGenericBoxSymbol(firstTypeId) ||
              (Boolean(sharedCode) &&
                selectedSyms.every(
                  (s) => normalizeGenericCode(s.metadata.customLetter) === sharedCode
                ));

            let count = 0;
            const next = mutateActiveRevision(state.project, (rev) => ({
              ...rev,
              floors: rev.floors.map((fl) => ({
                ...fl,
                symbols: fl.symbols.map((s) => {
                  const matches =
                    s.symbolTypeId === firstTypeId &&
                    (!isGenericBoxSymbol(firstTypeId) ||
                      !allSameCode ||
                      normalizeGenericCode(s.metadata.customLetter) === sharedCode);
                  if (!matches) return s;
                  count += 1;
                  return {
                    ...s,
                    metadata: { ...s.metadata, ...partial },
                  };
                }),
              })),
            }));
            if (!next) return 0;
            set({ project: next });
            return count;
          }

          let count = 0;
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            symbols: floor.symbols.map((s) => {
              if (!idSet.has(s.id)) return s;
              count += 1;
              return {
                ...s,
                metadata: { ...s.metadata, ...partial },
              };
            }),
          }));
          if (!next) return 0;
          set({ project: next });
          return count;
        },

        deleteSelectedSymbols: () => {
          const state = get();
          if (state.selectedSymbolIds.length === 0) return 0;
          const idSet = new Set(state.selectedSymbolIds);
          const activeFloor = state.getActiveFloor();
          const count = activeFloor.symbols.filter((s) => idSet.has(s.id)).length;
          if (count === 0) return 0;
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            symbols: floor.symbols.filter((s) => !idSet.has(s.id)),
            connections: floor.connections.filter(
              (c) => !idSet.has(c.fromSymbolId) && !idSet.has(c.toSymbolId)
            ),
          }));
          if (!next) return 0;
          set({
            project: next,
            selectedSymbolIds: [],
            selectedEntity: null,
            multiSelectMode: false,
          });
          return count;
        },

        updateViewSettings: (partial) =>
          set((state) => {
            const nextView = { ...state.viewSettings, ...partial };
            if (partial.lockArchitecture === true) {
              const isArchSelected =
                state.selectedEntity?.type === 'wall' ||
                state.selectedEntity?.type === 'opening' ||
                state.selectedEntity?.type === 'room';
              const isArchTool =
                state.activeTool === 'wall' ||
                state.activeTool === 'door' ||
                state.activeTool === 'window' ||
                state.activeTool === 'room';
              return {
                viewSettings: nextView,
                selectedEntity: isArchSelected ? null : state.selectedEntity,
                activeTool: isArchTool ? 'select' : state.activeTool,
              };
            }
            return { viewSettings: nextView };
          }),

        setLockArchitecture: (locked) => {
          get().updateViewSettings({ lockArchitecture: locked });
        },

        setActiveProgressStep: (stepId) =>
          set((state) => ({
            viewSettings: {
              ...state.viewSettings,
              activeProgressStepId: stepId,
              showProgress: stepId !== null ? true : state.viewSettings.showProgress,
            },
            quickCheckMode: stepId === null ? false : state.quickCheckMode,
          })),

        setQuickCheckMode: (enabled) =>
          set((state) => {
            const steps = state.project.settings.checklistSteps;
            const stepId =
              state.viewSettings.activeProgressStepId ||
              (steps.length > 0 ? steps[0].id : null);
            return {
              quickCheckMode: enabled,
              activeTool: enabled ? 'select' : state.activeTool,
              viewSettings: enabled
                ? {
                    ...state.viewSettings,
                    showProgress: true,
                    activeProgressStepId: stepId,
                  }
                : state.viewSettings,
            };
          }),

        requestStageFocus: (x, y, zoom) =>
          set({
            stageFocusRequest: { x, y, zoom, nonce: Date.now() },
          }),

        setConnectionInstallationType: (installationType) =>
          set({
            connectionDefaults: {
              installationType,
              routingStyle: installationType === 'concealed' ? 'curved' : 'orthogonal',
            },
          }),

        setConnectionRoutingStyle: (routingStyle) =>
          set((state) => ({
            connectionDefaults: {
              ...state.connectionDefaults,
              routingStyle,
            },
          })),

        setRiserDefaults: (partial) =>
          set((state) => ({
            riserDefaults: { ...state.riserDefaults, ...partial },
          })),

        setActiveFloor: (floorId) =>
          set((state) => {
            const rev =
              state.project.revisions.find((r) => r.id === state.project.activeRevisionId) ||
              state.project.revisions[state.project.revisions.length - 1];
            if (!rev.floors.some((f) => f.id === floorId)) return state;
            return {
              project: {
                ...state.project,
                activeFloorId: floorId,
              },
              selectedEntity: null,
              selectedSymbolIds: [],
              multiSelectMode: false,
              // Disable overlay if user switches onto the currently overlaid floor
              viewSettings:
                state.viewSettings.overlayFloorId === floorId
                  ? { ...state.viewSettings, overlayFloorId: null }
                  : state.viewSettings,
            };
          }),

        addFloor: (name, position, copyWallsMode = false) => {
          const state = get();
          const rev = state.getActiveRevision();
          if (rev.status === 'approved') return null;

          const sorted = [...rev.floors].sort((a, b) => a.levelIndex - b.levelIndex);
          const nextIndex =
            position === 'above'
              ? sorted[sorted.length - 1].levelIndex + 1
              : sorted[0].levelIndex - 1;

          const activeFloor = state.getActiveFloor();
          const resolvedMode: 'outer' | 'all' | 'none' =
            copyWallsMode === true
              ? 'outer'
              : copyWallsMode === false
              ? 'none'
              : copyWallsMode;

          let copiedWalls: Wall[] = [];
          if (resolvedMode === 'all' && activeFloor.walls.length > 0) {
            copiedWalls = activeFloor.walls.map((w) => ({
              ...w,
              id: generateId('wall'),
              points: [...w.points] as [number, number, number, number],
            }));
          } else if (resolvedMode === 'outer' && activeFloor.walls.length > 0) {
            // Finn tykkeste veggtykkelse på etasjen slik at kopiering alltid fungerer uansett veggtykkelse (f.eks. 8 px / 100 mm eller skalert PDF)!
            const maxThickness = Math.max(...activeFloor.walls.map((w) => w.thickness));
            const outerThreshold = Math.max(1, maxThickness - 1);
            copiedWalls = activeFloor.walls
              .filter((w) => w.thickness >= outerThreshold)
              .map((w) => ({
                ...w,
                id: generateId('wall'),
                points: [...w.points] as [number, number, number, number],
              }));
          }

          const newFloor: FloorPlan = {
            id: generateId('floor'),
            name: name.trim() || `${nextIndex + 1}. etasje`,
            levelIndex: nextIndex,
            originPoint: { ...activeFloor.originPoint },
            walls: copiedWalls,
            openings: [],
            rooms: [],
            revisionClouds: [],
            symbols: [],
            connections: [],
            circuitPointers: [],
            risers: [],
            textNotes: [],
            titleBlockPosition: { ...activeFloor.titleBlockPosition },
            symbolLegendPosition: activeFloor.symbolLegendPosition
              ? { ...activeFloor.symbolLegendPosition }
              : { x: 160, y: 715 },
          };

          const next = mutateActiveRevision(state.project, (r) => ({
            ...r,
            floors: [...r.floors, newFloor].sort((a, b) => a.levelIndex - b.levelIndex),
          }));
          if (!next) return null;

          set({
            project: { ...next, activeFloorId: newFloor.id },
            selectedEntity: null,
          });
          return newFloor;
        },

        renameFloor: (floorId, name) =>
          set((state) => {
            const trimmed = name.trim();
            if (!trimmed) return state;
            const next = mutateActiveRevision(
              state.project,
              (rev) => ({
                ...rev,
                floors: rev.floors.map((f) =>
                  f.id === floorId ? { ...f, name: trimmed } : f
                ),
              }),
              true
            );
            return next ? { project: next } : state;
          }),

        deleteFloor: (floorId) =>
          set((state) => {
            const rev = state.getActiveRevision();
            if (rev.status === 'approved' || rev.floors.length <= 1) return state;
            const remaining = rev.floors.filter((f) => f.id !== floorId);
            const next = mutateActiveRevision(state.project, (r) => ({
              ...r,
              floors: remaining.map((f) => ({
                ...f,
                risers: f.risers.map((rs) =>
                  rs.linkedFloorId === floorId ? { ...rs, linkedFloorId: undefined } : rs
                ),
              })),
            }));
            if (!next) return state;
            const nextActiveFloorId =
              state.project.activeFloorId === floorId
                ? remaining[0].id
                : state.project.activeFloorId;
            return {
              project: { ...next, activeFloorId: nextActiveFloorId },
              selectedEntity: null,
              viewSettings:
                state.viewSettings.overlayFloorId === floorId
                  ? { ...state.viewSettings, overlayFloorId: null }
                  : state.viewSettings,
            };
          }),

        setFloorOriginPoint: (pos) =>
          set((state) => {
            const next = mutateActiveFloor(
              state.project,
              (floor) => ({
                ...floor,
                originPoint: { x: Math.round(pos.x), y: Math.round(pos.y) },
              }),
              true
            );
            return next ? { project: next } : state;
          }),

        updateSettings: (partial) =>
          set((state) => ({
            project: {
              ...state.project,
              settings: { ...state.project.settings, ...partial },
              updatedAt: new Date().toISOString(),
            },
          })),

        updatePrintSettings: (partial) =>
          set((state) => {
            const nextPrint = {
              ...resolvePrintSettings(state.project.settings),
              ...partial,
            };
            const sheetChanged =
              partial.paperSize !== undefined ||
              partial.orientation !== undefined ||
              partial.scaleDenominator !== undefined ||
              partial.marginMm !== undefined;
            const approvedCount = state.project.revisions.filter(
              (r) => r.status === 'approved'
            ).length;

            const updatedRevisions = sheetChanged
              ? state.project.revisions.map((rev) =>
                  rev.id !== state.project.activeRevisionId
                    ? rev
                    : {
                        ...rev,
                        floors: rev.floors.map((fl) => {
                          const ppm = fl.background?.pixelsPerMeter || 80;
                          const frame = computePrintFrameMetrics(fl, nextPrint, ppm, true);
                          const overlays = computeDefaultSheetOverlayPositions(
                            frame,
                            approvedCount
                          );
                          return {
                            ...fl,
                            titleBlockPosition: overlays.titleBlockPosition,
                            symbolLegendPosition: overlays.symbolLegendPosition,
                          };
                        }),
                      }
                )
              : state.project.revisions;

            return {
              project: {
                ...state.project,
                settings: {
                  ...state.project.settings,
                  printSettings: nextPrint,
                },
                revisions: updatedRevisions,
                updatedAt: new Date().toISOString(),
              },
            };
          }),

        addChecklistStep: (label, color) =>
          set((state) => {
            const steps = state.project.settings.checklistSteps;
            const nextStep: ChecklistStep = {
              id: generateId('step'),
              label: label.trim() || 'Nytt punkt',
              color,
              order: steps.length,
            };
            return {
              project: {
                ...state.project,
                settings: {
                  ...state.project.settings,
                  checklistSteps: [...steps, nextStep],
                },
                updatedAt: new Date().toISOString(),
              },
            };
          }),

        updateChecklistStep: (id, partial) =>
          set((state) => ({
            project: {
              ...state.project,
              settings: {
                ...state.project.settings,
                checklistSteps: state.project.settings.checklistSteps.map((step) =>
                  step.id === id ? { ...step, ...partial } : step
                ),
              },
              updatedAt: new Date().toISOString(),
            },
          })),

        deleteChecklistStep: (id) =>
          set((state) => {
            const remaining = state.project.settings.checklistSteps
              .filter((s) => s.id !== id)
              .map((s, idx) => ({ ...s, order: idx }));
            return {
              project: {
                ...state.project,
                settings: {
                  ...state.project.settings,
                  checklistSteps: remaining,
                },
                updatedAt: new Date().toISOString(),
              },
              viewSettings:
                state.viewSettings.activeProgressStepId === id
                  ? { ...state.viewSettings, activeProgressStepId: remaining[0]?.id ?? null }
                  : state.viewSettings,
            };
          }),

        addCustomSymbol: (symbolInput) => {
          const newSymbol: CustomSymbol = {
            ...symbolInput,
            id: `custom-${generateId('sym')}`,
          };
          set((state) => ({
            project: {
              ...state.project,
              customSymbols: [...state.project.customSymbols, newSymbol],
              updatedAt: new Date().toISOString(),
            },
            activeSymbolTypeId: newSymbol.id,
            activeTool: 'symbol',
          }));
          return newSymbol;
        },

        deleteCustomSymbol: (id) =>
          set((state) => ({
            project: {
              ...state.project,
              customSymbols: state.project.customSymbols.filter((c) => c.id !== id),
              updatedAt: new Date().toISOString(),
            },
            activeSymbolTypeId:
              state.activeSymbolTypeId === id
                ? 'double-socket-concealed'
                : state.activeSymbolTypeId,
          })),

        setBackground: (bg) =>
          set((state) => {
            const withBase: BackgroundPlan = {
              ...bg,
              baseWidth: bg.baseWidth ?? bg.width,
              baseHeight: bg.baseHeight ?? bg.height,
            };
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              background: withBase,
            }));
            return next ? { project: next } : state;
          }),

        scaleBackgroundByCalibration: (
          measuredPx,
          realMeters,
          targetPixelsPerMeter,
          anchorWorld
        ) =>
          set((state) => {
            if (measuredPx <= 1 || realMeters <= 0 || targetPixelsPerMeter <= 1) {
              return state;
            }
            const next = mutateActiveFloor(
              state.project,
              (floor) => {
                const bg = floor.background;
                if (!bg || !bg.dataUrl || bg.width <= 0 || bg.height <= 0) {
                  return {
                    ...floor,
                    background: {
                      dataUrl: '',
                      width: 0,
                      height: 0,
                      opacity: 1,
                      locked: true,
                      pixelsPerMeter: Number((measuredPx / realMeters).toFixed(2)),
                    },
                  };
                }
                const targetPx = realMeters * targetPixelsPerMeter;
                const factor = Math.max(0.05, Math.min(20, targetPx / measuredPx));
                const oldX = bg.x ?? 0;
                const oldY = bg.y ?? 0;
                const ax = anchorWorld ? anchorWorld.x : oldX + bg.width / 2;
                const ay = anchorWorld ? anchorWorld.y : oldY + bg.height / 2;
                const newX = Math.round(ax - (ax - oldX) * factor);
                const newY = Math.round(ay - (ay - oldY) * factor);
                const newW = Math.max(20, Math.round(bg.width * factor));
                const newH = Math.max(20, Math.round(bg.height * factor));
                return {
                  ...floor,
                  background: {
                    ...bg,
                    baseWidth: bg.baseWidth ?? bg.width,
                    baseHeight: bg.baseHeight ?? bg.height,
                    width: newW,
                    height: newH,
                    x: newX,
                    y: newY,
                    pixelsPerMeter: Number(targetPixelsPerMeter.toFixed(2)),
                  },
                };
              },
              true
            );
            return next ? { project: next } : state;
          }),

        setBackgroundScalePercent: (percent) =>
          set((state) => {
            const clamped = Math.max(5, Math.min(1000, percent));
            const next = mutateActiveFloor(
              state.project,
              (floor) => {
                const bg = floor.background;
                if (!bg || !bg.dataUrl) return floor;
                const baseW = bg.baseWidth && bg.baseWidth > 0 ? bg.baseWidth : bg.width;
                const baseH = bg.baseHeight && bg.baseHeight > 0 ? bg.baseHeight : bg.height;
                const newW = Math.max(20, Math.round((baseW * clamped) / 100));
                const newH = Math.max(20, Math.round((baseH * clamped) / 100));
                const oldX = bg.x ?? 0;
                const oldY = bg.y ?? 0;
                const cx = oldX + bg.width / 2;
                const cy = oldY + bg.height / 2;
                return {
                  ...floor,
                  background: {
                    ...bg,
                    baseWidth: baseW,
                    baseHeight: baseH,
                    width: newW,
                    height: newH,
                    x: Math.round(cx - newW / 2),
                    y: Math.round(cy - newH / 2),
                  },
                };
              },
              true
            );
            return next ? { project: next } : state;
          }),

        updateBackground: (partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => {
              if (!floor.background) return floor;
              return {
                ...floor,
                background: { ...floor.background, ...partial },
              };
            });
            return next ? { project: next } : state;
          }),

        removeBackground: () =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              background: undefined,
            }));
            return next ? { project: next } : state;
          }),

        addWall: (wallInput) => {
          const wall: Wall = { ...wallInput, id: generateId('wall') };
          const next = mutateActiveFloor(get().project, (floor) => ({
            ...floor,
            walls: [...floor.walls, wall],
          }));
          if (!next) return null;
          set({ project: next, lastWallThickness: wall.thickness });
          return wall;
        },

        updateWall: (id, partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              walls: floor.walls.map((w) => (w.id === id ? { ...w, ...partial } : w)),
            }));
            if (!next) return state;
            return {
              project: next,
              lastWallThickness:
                partial.thickness !== undefined &&
                Number.isFinite(partial.thickness) &&
                partial.thickness > 0
                  ? partial.thickness
                  : state.lastWallThickness,
            };
          }),

        deleteWall: (id) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              walls: floor.walls.filter((w) => w.id !== id),
            }));
            if (!next) return state;
            return {
              project: next,
              selectedEntity:
                state.selectedEntity?.type === 'wall' && state.selectedEntity.id === id
                  ? null
                  : state.selectedEntity,
            };
          }),

        addOpening: (openingInput) => {
          const opening: Opening = { ...openingInput, id: generateId('op') };
          const next = mutateActiveFloor(get().project, (floor) => ({
            ...floor,
            openings: [...floor.openings, opening],
          }));
          if (!next) return null;
          set({ project: next });
          return opening;
        },

        updateOpening: (id, partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              openings: floor.openings.map((o) =>
                o.id === id ? { ...o, ...partial } : o
              ),
            }));
            return next ? { project: next } : state;
          }),

        deleteOpening: (id) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              openings: floor.openings.filter((o) => o.id !== id),
            }));
            if (!next) return state;
            return {
              project: next,
              selectedEntity:
                state.selectedEntity?.type === 'opening' && state.selectedEntity.id === id
                  ? null
                  : state.selectedEntity,
            };
          }),

        addRevisionCloud: (cloudInput) => {
          const cloud: RevisionCloud = { ...cloudInput, id: generateId('cloud') };
          const next = mutateActiveFloor(get().project, (floor) => ({
            ...floor,
            revisionClouds: [...floor.revisionClouds, cloud],
          }));
          if (!next) return null;
          set({ project: next, selectedEntity: { type: 'cloud', id: cloud.id } });
          return cloud;
        },

        addRevisionCloudsBatch: (cloudsInput, replaceExisting = false) => {
          if (cloudsInput.length === 0) return [];
          const created: RevisionCloud[] = cloudsInput.map((c) => ({
            ...c,
            id: generateId('cloud'),
          }));
          const next = mutateActiveFloor(get().project, (floor) => ({
            ...floor,
            revisionClouds: replaceExisting
              ? created
              : [...floor.revisionClouds, ...created],
          }));
          if (!next) return [];
          set((state) => ({
            project: next,
            viewSettings: { ...state.viewSettings, showRevisionClouds: true },
            selectedEntity: { type: 'cloud', id: created[0].id },
          }));
          return created;
        },

        addRevisionCloudsAcrossFloors: (cloudsByFloor) => {
          let totalCreated = 0;
          let firstFloorWithCloud: string | null = null;
          let firstCloudId: string | null = null;

          const next = mutateActiveRevision(get().project, (rev) => ({
            ...rev,
            floors: rev.floors.map((floor) => {
              const incoming = cloudsByFloor[floor.id];
              if (!incoming || incoming.length === 0) return floor;
              const created: RevisionCloud[] = incoming.map((c) => ({
                ...c,
                id: generateId('cloud'),
              }));
              totalCreated += created.length;
              if (!firstFloorWithCloud) {
                firstFloorWithCloud = floor.id;
                firstCloudId = created[0].id;
              }
              return {
                ...floor,
                revisionClouds: [...floor.revisionClouds, ...created],
              };
            }),
          }));

          if (!next || totalCreated === 0) return 0;

          set((state) => ({
            project: {
              ...next,
              activeFloorId: firstFloorWithCloud || next.activeFloorId,
            },
            viewSettings: { ...state.viewSettings, showRevisionClouds: true },
            selectedEntity: firstCloudId ? { type: 'cloud', id: firstCloudId } : null,
          }));
          return totalCreated;
        },

        updateRevisionCloud: (id, partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              revisionClouds: floor.revisionClouds.map((c) =>
                c.id === id ? { ...c, ...partial } : c
              ),
            }));
            return next ? { project: next } : state;
          }),

        deleteRevisionCloud: (id) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              revisionClouds: floor.revisionClouds.filter((c) => c.id !== id),
            }));
            if (!next) return state;
            return {
              project: next,
              selectedEntity:
                state.selectedEntity?.type === 'cloud' && state.selectedEntity.id === id
                  ? null
                  : state.selectedEntity,
            };
          }),

        addTextNote: (noteInput) => {
          const note: TextNote = { ...noteInput, id: generateId('txt') };
          const state = get();
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            textNotes: [...(floor.textNotes || []), note],
          }));
          if (!next) return null;
          set({
            project: next,
            selectedEntity: { type: 'textNote', id: note.id },
            selectedSymbolIds: [],
            viewSettings: {
              ...state.viewSettings,
              showTextNotes: true,
            },
          });
          return note;
        },

        updateTextNote: (id, partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              textNotes: (floor.textNotes || []).map((t) =>
                t.id === id ? { ...t, ...partial } : t
              ),
            }));
            return next ? { project: next } : state;
          }),

        deleteTextNote: (id) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              textNotes: (floor.textNotes || []).filter((t) => t.id !== id),
            }));
            if (!next) return state;
            return {
              project: next,
              selectedEntity:
                state.selectedEntity?.type === 'textNote' &&
                state.selectedEntity.id === id
                  ? null
                  : state.selectedEntity,
            };
          }),

        addSymbol: (symbolInput) => {
          const state = get();
          const activeRevision = state.getActiveRevision();
          const activeFloor = state.getActiveFloor();
          let resolvedRoom = symbolInput.metadata.room;
          if (!resolvedRoom && activeFloor.rooms.length > 0) {
            const def = findSymbolDefinition(
              symbolInput.symbolTypeId,
              state.project.customSymbols
            );
            const matchedRoom = findRoomForSymbol(activeFloor.rooms, symbolInput, def);
            if (matchedRoom) resolvedRoom = matchedRoom.name;
          }

          let finalMeta: SymbolMetadata = {
            ...symbolInput.metadata,
            ...(resolvedRoom ? { room: resolvedRoom } : {}),
          };

          // Generisk firkantsymbol (åpen og skjult, f.eks. P1): arv forklaring, El-nr, montasjehøyde og notat uavhengig av variant!
          if (isGenericBoxSymbol(symbolInput.symbolTypeId)) {
            const code = normalizeGenericCode(
              symbolInput.metadata.customLetter ?? state.activeGenericLetter
            );
            if (code) {
              const donor = findGenericCodeDonor(activeRevision, code);
              finalMeta = {
                ...finalMeta,
                customLetter: code,
                ...(donor
                  ? {
                      customLabel:
                        finalMeta.customLabel !== undefined
                          ? finalMeta.customLabel
                          : donor.metadata.customLabel,
                      elNumber:
                        finalMeta.elNumber !== undefined
                          ? finalMeta.elNumber
                          : donor.metadata.elNumber,
                      heightCm:
                        donor.metadata.heightCm !== undefined
                          ? donor.metadata.heightCm
                          : finalMeta.heightCm,
                      notes:
                        finalMeta.notes !== undefined
                          ? finalMeta.notes
                          : donor.metadata.notes,
                    }
                  : {}),
              };
            }
          }

          const symbol: PlacedSymbol = {
            ...symbolInput,
            metadata: finalMeta,
            id: generateId('sym'),
          };
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            symbols: [...floor.symbols, symbol],
          }));
          if (!next) return null;
          set({
            project: next,
            selectedEntity: state.viewSettings.suppressInspectorOnPlace
              ? null
              : { type: 'symbol', id: symbol.id },
          });
          return symbol;
        },

        stackSymbolOutward: (
          sourceSymbolId,
          newSymbolTypeId,
          offsetPx,
          normalX,
          normalY,
          newRotation,
          defaultHeightCm
        ) => {
          const activeFloor = get().getActiveFloor();
          const source = activeFloor.symbols.find((s) => s.id === sourceSymbolId);
          if (!source) return null;

          let slotX = Math.round(source.x + normalX * offsetPx);
          let slotY = Math.round(source.y + normalY * offsetPx);
          for (let step = 1; step <= 8; step++) {
            const cx = Math.round(source.x + normalX * offsetPx * step);
            const cy = Math.round(source.y + normalY * offsetPx * step);
            const occupied = activeFloor.symbols.some(
              (s) => Math.hypot(s.x - cx, s.y - cy) < offsetPx * 0.65
            );
            if (!occupied) {
              slotX = cx;
              slotY = cy;
              break;
            }
          }

          return get().addSymbol({
            symbolTypeId: newSymbolTypeId,
            x: slotX,
            y: slotY,
            rotation: newRotation,
            scale: source.scale || 1,
            metadata: {
              circuit: source.metadata.circuit,
              room: source.metadata.room,
              heightCm:
                source.metadata.heightCm !== undefined
                  ? source.metadata.heightCm + 10
                  : defaultHeightCm,
            },
            inspection: { status: 'pending' },
            checklist: {},
          });
        },

        updateSymbol: (id, partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              symbols: floor.symbols.map((s) => {
                if (s.id !== id) return s;
                const updated = { ...s, ...partial };
                return syncMovedSymbolRoom(
                  s,
                  updated,
                  floor,
                  state.project.customSymbols
                );
              }),
            }));
            return next ? { project: next } : state;
          }),

        replaceSymbolType: (id, newSymbolTypeId, defaultDimensionsMm, defaultHeightCm) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              symbols: floor.symbols.map((s) => {
                if (s.id !== id) return s;
                const isNewBoard = newSymbolTypeId === 'distribution-board';
                return {
                  ...s,
                  symbolTypeId: newSymbolTypeId,
                  metadata: {
                    ...s.metadata,
                    heightCm: s.metadata.heightCm ?? defaultHeightCm,
                    dimensionsMm: isNewBoard
                      ? s.metadata.dimensionsMm ||
                        (defaultDimensionsMm ? { ...defaultDimensionsMm } : undefined)
                      : undefined,
                  },
                };
              }),
            }));
            return next ? { project: next } : state;
          }),

        updateSymbolMetadata: (id, partial) =>
          set((state) => {
            const activeRev = state.getActiveRevision();
            const activeFloor = state.getActiveFloor();
            const target = activeFloor.symbols.find((s) => s.id === id);

            // Standard ikke-generisk symbol
            if (!target || !isGenericBoxSymbol(target.symbolTypeId)) {
              const next = mutateActiveFloor(state.project, (floor) => ({
                ...floor,
                symbols: floor.symbols.map((s) =>
                  s.id === id ? { ...s, metadata: { ...s.metadata, ...partial } } : s
                ),
              }));
              return next ? { project: next } : state;
            }

            // Generisk firkantsymbol:
            // 1) Når bokstav/kode (f.eks. P1) settes/endres -> arv felles info hvis koden allerede finnes i prosjektet!
            // 2) Når felles info (forklaring, El-nr, montasjehøyde, notat) endres på P1 -> oppdater ALLE P1 på alle etasjer!
            const hasLetterChange = partial.customLetter !== undefined;
            const nextCode = hasLetterChange
              ? normalizeGenericCode(partial.customLetter)
              : normalizeGenericCode(target.metadata.customLetter);

            let targetNextMeta: SymbolMetadata = {
              ...target.metadata,
              ...partial,
              ...(hasLetterChange ? { customLetter: nextCode } : {}),
            };

            if (hasLetterChange && nextCode) {
              const donor = findGenericCodeDonor(activeRev, nextCode, id);
              if (donor) {
                targetNextMeta = {
                  ...targetNextMeta,
                  customLabel: donor.metadata.customLabel,
                  elNumber: donor.metadata.elNumber,
                  heightCm: donor.metadata.heightCm,
                  notes: donor.metadata.notes,
                };
              }
            }

            // Bygg synk-patch for felles type-egenskaper når brukeren redigerer en navngitt kode (f.eks. P1)
            const sharedSyncPatch: Partial<SymbolMetadata> = {};
            if (!hasLetterChange && nextCode) {
              if ('customLabel' in partial) sharedSyncPatch.customLabel = partial.customLabel;
              if ('elNumber' in partial) sharedSyncPatch.elNumber = partial.elNumber;
              if ('heightCm' in partial) sharedSyncPatch.heightCm = partial.heightCm;
              if ('notes' in partial) sharedSyncPatch.notes = partial.notes;
            }
            const shouldSyncPeers = Object.keys(sharedSyncPatch).length > 0;

            const next = mutateActiveRevision(state.project, (rev) => ({
              ...rev,
              floors: rev.floors.map((fl) => ({
                ...fl,
                symbols: fl.symbols.map((s) => {
                  if (fl.id === activeFloor.id && s.id === id) {
                    return { ...s, metadata: targetNextMeta };
                  }
                  if (
                    shouldSyncPeers &&
                    isGenericBoxSymbol(s.symbolTypeId) &&
                    normalizeGenericCode(s.metadata.customLetter) === nextCode
                  ) {
                    return {
                      ...s,
                      metadata: {
                        ...s.metadata,
                        ...sharedSyncPatch,
                      },
                    };
                  }
                  return s;
                }),
              })),
            }));

            if (!next) return state;
            return {
              project: next,
              ...(hasLetterChange ? { activeGenericLetter: nextCode } : {}),
            };
          }),

        updateSymbolInspection: (id, partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              symbols: floor.symbols.map((s) =>
                s.id === id ? { ...s, inspection: { ...s.inspection, ...partial } } : s
              ),
            }));
            return next ? { project: next } : state;
          }),

        toggleSymbolChecklist: (symbolId, stepId) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              symbols: floor.symbols.map((s) => {
                if (s.id !== symbolId) return s;
                const current = s.checklist[stepId]?.completed ?? false;
                return {
                  ...s,
                  checklist: {
                    ...s.checklist,
                    [stepId]: {
                      completed: !current,
                      completedAt: !current ? new Date().toISOString() : undefined,
                    },
                  },
                };
              }),
            }));
            return next ? { project: next } : state;
          }),

        rotateSymbol: (id, deltaDeg) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              symbols: floor.symbols.map((s) => {
                if (s.id !== id) return s;
                const rotated = { ...s, rotation: (s.rotation + deltaDeg + 360) % 360 };
                return syncMovedSymbolRoom(
                  s,
                  rotated,
                  floor,
                  state.project.customSymbols
                );
              }),
            }));
            return next ? { project: next } : state;
          }),

        deleteSymbol: (id) =>
          set((state) => {
            const activeFloorId = state.getActiveFloor().id;
            const next = mutateActiveRevision(state.project, (rev) => ({
              ...rev,
              floors: rev.floors.map((floor) => ({
                ...floor,
                symbols: floor.symbols
                  .filter((s) => !(floor.id === activeFloorId && s.id === id))
                  .map((s) =>
                    s.metadata.boardId === id
                      ? { ...s, metadata: { ...s.metadata, boardId: null } }
                      : s
                  ),
                connections:
                  floor.id === activeFloorId
                    ? floor.connections.filter(
                        (c) => c.fromSymbolId !== id && c.toSymbolId !== id
                      )
                    : floor.connections,
                circuitPointers: floor.circuitPointers.map((p) =>
                  p.targetBoardId === id ? { ...p, targetBoardId: null } : p
                ),
                risers: floor.risers.map((r) =>
                  r.boardId === id ? { ...r, boardId: null } : r
                ),
              })),
            }));
            if (!next) return state;
            return {
              project: next,
              selectedEntity:
                state.selectedEntity?.type === 'symbol' && state.selectedEntity.id === id
                  ? null
                  : state.selectedEntity,
            };
          }),

        addSymbolPhoto: (symbolId, photoInput) => {
          const photo: SymbolPhoto = {
            ...photoInput,
            id: generateId('photo'),
            takenAt: new Date().toISOString(),
          };
          const next = mutateActiveFloor(get().project, (floor) => ({
            ...floor,
            symbols: floor.symbols.map((s) =>
              s.id === symbolId ? { ...s, photos: [...(s.photos || []), photo] } : s
            ),
          }));
          if (!next) return null;
          set({ project: next });
          return photo;
        },

        updateSymbolPhoto: (symbolId, photoId, partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              symbols: floor.symbols.map((s) =>
                s.id === symbolId
                  ? {
                      ...s,
                      photos: (s.photos || []).map((p) =>
                        p.id === photoId ? { ...p, ...partial } : p
                      ),
                    }
                  : s
              ),
            }));
            return next ? { project: next } : state;
          }),

        deleteSymbolPhoto: (symbolId, photoId) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              symbols: floor.symbols.map((s) =>
                s.id === symbolId
                  ? {
                      ...s,
                      photos: (s.photos || []).filter((p) => p.id !== photoId),
                    }
                  : s
              ),
            }));
            return next ? { project: next } : state;
          }),

        addConnection: (connInput) => {
          if (connInput.fromSymbolId === connInput.toSymbolId) return null;
          const state = get();
          const conn: Connection = { ...connInput, id: generateId('conn') };
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            connections: [...floor.connections, conn],
          }));
          if (!next) return null;
          set({
            project: next,
            selectedEntity: state.viewSettings.suppressInspectorOnPlace
              ? null
              : { type: 'connection', id: conn.id },
          });
          return conn;
        },

        updateConnection: (id, partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              connections: floor.connections.map((c) =>
                c.id === id ? { ...c, ...partial } : c
              ),
            }));
            return next ? { project: next } : state;
          }),

        deleteConnection: (id) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              connections: floor.connections.filter((c) => c.id !== id),
            }));
            if (!next) return state;
            return {
              project: next,
              selectedEntity:
                state.selectedEntity?.type === 'connection' && state.selectedEntity.id === id
                  ? null
                  : state.selectedEntity,
            };
          }),

        propagateCircuitToConnected: (startNodeIds, circuit, excludeConnectionId) => {
          const state = get();
          const activeFloor = state.getActiveFloor();
          const group = findConnectedCircuitGroup(activeFloor, startNodeIds, {
            excludeConnectionId,
            targetCircuit: circuit,
          });

          const symSet = new Set(group.symbolIds);
          const ptrSet = new Set(group.pointerIds);
          const riserSet = new Set(group.riserIds);
          const connSet = new Set(group.connectionIds);
          if (excludeConnectionId) connSet.add(excludeConnectionId);

          const affectedPairIds = new Set(
            activeFloor.risers
              .filter((r) => riserSet.has(r.id))
              .map((r) => r.pairId)
          );

          const cleanCircuit = circuit.trim();
          const totalUpdated =
            symSet.size + ptrSet.size + riserSet.size + group.connectionIds.length;
          if (totalUpdated === 0) return 0;

          const next = mutateActiveRevision(state.project, (rev) => ({
            ...rev,
            floors: rev.floors.map((fl) => {
              if (fl.id === activeFloor.id) {
                return {
                  ...fl,
                  symbols: fl.symbols.map((s) =>
                    symSet.has(s.id)
                      ? { ...s, metadata: { ...s.metadata, circuit: cleanCircuit } }
                      : s
                  ),
                  circuitPointers: fl.circuitPointers.map((p) =>
                    ptrSet.has(p.id)
                      ? { ...p, circuit: cleanCircuit || p.circuit }
                      : p
                  ),
                  risers: fl.risers.map((r) =>
                    riserSet.has(r.id) ? { ...r, circuit: cleanCircuit } : r
                  ),
                  connections: fl.connections.map((c) =>
                    connSet.has(c.id) ? { ...c, circuit: cleanCircuit } : c
                  ),
                };
              }
              // Also sync circuit on mirrored risers on other floors
              if (affectedPairIds.size > 0) {
                return {
                  ...fl,
                  risers: fl.risers.map((r) =>
                    affectedPairIds.has(r.pairId) ? { ...r, circuit: cleanCircuit } : r
                  ),
                };
              }
              return fl;
            }),
          }));

          if (!next) return 0;
          set({ project: next });
          return totalUpdated;
        },

        addCircuitPointer: (ptrInput) => {
          const ptr: CircuitPointer = { ...ptrInput, id: generateId('ptr') };
          const state = get();
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            circuitPointers: [...floor.circuitPointers, ptr],
          }));
          if (!next) return null;
          set({
            project: next,
            selectedEntity: state.viewSettings.suppressInspectorOnPlace
              ? null
              : { type: 'circuitPointer', id: ptr.id },
          });
          return ptr;
        },

        updateCircuitPointer: (id, partial) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              circuitPointers: floor.circuitPointers.map((p) =>
                p.id === id ? { ...p, ...partial } : p
              ),
            }));
            return next ? { project: next } : state;
          }),

        deleteCircuitPointer: (id) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              circuitPointers: floor.circuitPointers.filter((p) => p.id !== id),
              connections: floor.connections.filter(
                (c) => c.fromSymbolId !== id && c.toSymbolId !== id
              ),
            }));
            if (!next) return state;
            return {
              project: next,
              selectedEntity:
                state.selectedEntity?.type === 'circuitPointer' &&
                state.selectedEntity.id === id
                  ? null
                  : state.selectedEntity,
            };
          }),

        addRiser: (riserInput, autoCreateMirror = true) => {
          const state = get();
          const rev = state.getActiveRevision();
          if (rev.status === 'approved') return null;

          const activeFloor = state.getActiveFloor();
          const pairId = generateId('rpair');
          const primaryId = generateId('riser');

          const targetDir =
            riserInput.direction === 'down' ? 'down' : 'up';
          const adjacentFloor =
            autoCreateMirror && riserInput.direction !== 'both'
              ? findAdjacentFloor(rev.floors, activeFloor, targetDir)
              : undefined;

          const primaryRiser: RiserPoint = {
            ...riserInput,
            id: primaryId,
            pairId,
            linkedFloorId: adjacentFloor?.id,
          };

          let mirroredRiser: RiserPoint | null = null;
          if (adjacentFloor) {
            const mapped = mapPointBetweenFloors(
              { x: primaryRiser.x, y: primaryRiser.y },
              activeFloor,
              adjacentFloor
            );
            mirroredRiser = {
              id: generateId('riser'),
              pairId,
              x: mapped.x,
              y: mapped.y,
              direction: targetDir === 'up' ? 'down' : 'up',
              label: primaryRiser.label,
              circuit: primaryRiser.circuit,
              note:
                targetDir === 'up'
                  ? `Fra ${activeFloor.name}`
                  : `Fra ${activeFloor.name}`,
              linkedFloorId: activeFloor.id,
              syncPosition: primaryRiser.syncPosition,
            };
          }

          const next = mutateActiveRevision(state.project, (r) => ({
            ...r,
            floors: r.floors.map((f) => {
              if (f.id === activeFloor.id) {
                return { ...f, risers: [...f.risers, primaryRiser] };
              }
              if (adjacentFloor && mirroredRiser && f.id === adjacentFloor.id) {
                return { ...f, risers: [...f.risers, mirroredRiser] };
              }
              return f;
            }),
          }));

          if (!next) return null;
          set({
            project: next,
            selectedEntity: state.viewSettings.suppressInspectorOnPlace
              ? null
              : { type: 'riser', id: primaryId },
          });
          return {
            created: primaryRiser,
            mirroredFloorName: adjacentFloor?.name,
          };
        },

        updateRiser: (id, partial) =>
          set((state) => {
            const activeFloor = state.getActiveFloor();
            const existing = activeFloor.risers.find((r) => r.id === id);
            if (!existing) return state;

            const updatedPrimary: RiserPoint = { ...existing, ...partial };
            const shouldSyncPos =
              updatedPrimary.syncPosition &&
              (partial.x !== undefined || partial.y !== undefined);
            const shouldSyncMeta =
              partial.label !== undefined ||
              partial.circuit !== undefined ||
              partial.boardId !== undefined;

            const next = mutateActiveRevision(state.project, (rev) => ({
              ...rev,
              floors: rev.floors.map((f) => {
                if (f.id === activeFloor.id) {
                  return {
                    ...f,
                    risers: f.risers.map((r) => (r.id === id ? updatedPrimary : r)),
                  };
                }
                // Sync paired risers on other floors when syncPosition or label/circuit/boardId changes
                if (!shouldSyncPos && !shouldSyncMeta) return f;
                const hasPair = f.risers.some((r) => r.pairId === existing.pairId);
                if (!hasPair) return f;

                return {
                  ...f,
                  risers: f.risers.map((r) => {
                    if (r.pairId !== existing.pairId) return r;
                    const mapped =
                      shouldSyncPos && r.syncPosition
                        ? mapPointBetweenFloors(
                            { x: updatedPrimary.x, y: updatedPrimary.y },
                            activeFloor,
                            f
                          )
                        : { x: r.x, y: r.y };
                    return {
                      ...r,
                      x: mapped.x,
                      y: mapped.y,
                      label: partial.label !== undefined ? updatedPrimary.label : r.label,
                      circuit:
                        partial.circuit !== undefined ? updatedPrimary.circuit : r.circuit,
                      boardId:
                        partial.boardId !== undefined ? updatedPrimary.boardId : r.boardId,
                    };
                  }),
                };
              }),
            }));

            return next ? { project: next } : state;
          }),

        createMirrorForRiser: (riserId, targetFloorId) => {
          const state = get();
          const rev = state.getActiveRevision();
          if (rev.status === 'approved') return null;

          const activeFloor = state.getActiveFloor();
          const source = activeFloor.risers.find((r) => r.id === riserId);
          const targetFloor = rev.floors.find((f) => f.id === targetFloorId);
          if (!source || !targetFloor || targetFloor.id === activeFloor.id) return null;

          const mapped = mapPointBetweenFloors(
            { x: source.x, y: source.y },
            activeFloor,
            targetFloor
          );
          const mirrorDir: RiserDirection =
            targetFloor.levelIndex > activeFloor.levelIndex ? 'down' : 'up';

          const mirror: RiserPoint = {
            id: generateId('riser'),
            pairId: source.pairId,
            x: mapped.x,
            y: mapped.y,
            direction: mirrorDir,
            label: source.label,
            circuit: source.circuit,
            note: `Fra ${activeFloor.name}`,
            linkedFloorId: activeFloor.id,
            syncPosition: source.syncPosition,
          };

          const next = mutateActiveRevision(state.project, (r) => ({
            ...r,
            floors: r.floors.map((f) => {
              if (f.id === activeFloor.id) {
                return {
                  ...f,
                  risers: f.risers.map((rs) =>
                    rs.id === riserId ? { ...rs, linkedFloorId: targetFloor.id } : rs
                  ),
                };
              }
              if (f.id === targetFloor.id) {
                return { ...f, risers: [...f.risers, mirror] };
              }
              return f;
            }),
          }));
          if (!next) return null;
          set({ project: next });
          return targetFloor.name;
        },

        deleteRiser: (id, deletePaired = false) =>
          set((state) => {
            const activeFloor = state.getActiveFloor();
            const target = activeFloor.risers.find((r) => r.id === id);
            if (!target) return state;

            const next = mutateActiveRevision(state.project, (rev) => ({
              ...rev,
              floors: rev.floors.map((f) => {
                const removedIds = new Set<string>();
                const keptRisers = f.risers.filter((r) => {
                  const shouldRemove =
                    r.id === id || (deletePaired && r.pairId === target.pairId);
                  if (shouldRemove) removedIds.add(r.id);
                  return !shouldRemove;
                });
                return {
                  ...f,
                  risers: keptRisers,
                  connections: f.connections.filter(
                    (c) =>
                      !removedIds.has(c.fromSymbolId) && !removedIds.has(c.toSymbolId)
                  ),
                };
              }),
            }));

            if (!next) return state;
            return {
              project: next,
              selectedEntity:
                state.selectedEntity?.type === 'riser' && state.selectedEntity.id === id
                  ? null
                  : state.selectedEntity,
            };
          }),

        updateTitleBlockPosition: (pos) =>
          set((state) => {
            const printSettings = resolvePrintSettings(state.project.settings);
            const approvedCount = state.project.revisions.filter(
              (r) => r.status === 'approved'
            ).length;
            const next = mutateActiveFloor(
              state.project,
              (floor) => {
                const ppm = floor.background?.pixelsPerMeter || 80;
                const frame = computePrintFrameMetrics(floor, printSettings, ppm, true);
                const clamped = snapTitleBlockInsideIfNearFrame(
                  pos,
                  frame,
                  approvedCount
                );
                return {
                  ...floor,
                  titleBlockPosition: clamped,
                };
              },
              true
            );
            return next ? { project: next } : state;
          }),

        updateSymbolLegendPosition: (pos) =>
          set((state) => {
            const next = mutateActiveFloor(
              state.project,
              (floor) => ({
                ...floor,
                symbolLegendPosition: { x: Math.round(pos.x), y: Math.round(pos.y) },
              }),
              true
            );
            return next ? { project: next } : state;
          }),

        addRoom: (roomInput, assignSymbolsInside = true) => {
          const state = get();
          const room: RoomZone = {
            ...roomInput,
            id: generateId('room'),
          };
          const next = mutateActiveFloor(state.project, (floor) => {
            const nextRooms = [...floor.rooms, room];
            const updatedSymbols = assignSymbolsInside
              ? floor.symbols.map((sym) => {
                  const def = findSymbolDefinition(
                    sym.symbolTypeId,
                    state.project.customSymbols
                  );
                  const hit = findRoomForSymbol([room], sym, def);
                  if (hit) {
                    return {
                      ...sym,
                      metadata: { ...sym.metadata, room: room.name },
                    };
                  }
                  return sym;
                })
              : floor.symbols;
            return {
              ...floor,
              rooms: nextRooms,
              symbols: updatedSymbols,
            };
          });
          if (!next) return null;
          set({
            project: next,
            selectedEntity: { type: 'room', id: room.id },
          });
          return room;
        },

        updateRoom: (id, partial, syncSymbolRoomNames = true) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => {
              const prev = floor.rooms.find((r) => r.id === id);
              const nextRooms = floor.rooms.map((r) =>
                r.id === id ? { ...r, ...partial } : r
              );
              const renamed =
                syncSymbolRoomNames &&
                prev &&
                partial.name !== undefined &&
                partial.name.trim() !== '' &&
                partial.name !== prev.name;
              const nextSymbols = renamed
                ? floor.symbols.map((sym) =>
                    sym.metadata.room === prev.name
                      ? { ...sym, metadata: { ...sym.metadata, room: partial.name } }
                      : sym
                  )
                : floor.symbols;
              return {
                ...floor,
                rooms: nextRooms,
                symbols: nextSymbols,
              };
            });
            return next ? { project: next } : state;
          }),

        assignRoomToSymbolsInside: (roomId) => {
          const state = get();
          const activeFloor = state.getActiveFloor();
          const targetRoom = activeFloor.rooms.find((r) => r.id === roomId);
          if (!targetRoom) return 0;

          let count = 0;
          const next = mutateActiveFloor(state.project, (floor) => ({
            ...floor,
            symbols: floor.symbols.map((sym) => {
              const def = findSymbolDefinition(
                sym.symbolTypeId,
                state.project.customSymbols
              );
              const hit = findRoomForSymbol([targetRoom], sym, def);
              if (hit) {
                count += 1;
                return {
                  ...sym,
                  metadata: { ...sym.metadata, room: targetRoom.name },
                };
              }
              return sym;
            }),
          }));
          if (!next) return 0;
          set({ project: next });
          return count;
        },

        deleteRoom: (id) =>
          set((state) => {
            const next = mutateActiveFloor(state.project, (floor) => ({
              ...floor,
              rooms: floor.rooms.filter((r) => r.id !== id),
            }));
            if (!next) return state;
            return {
              project: next,
              selectedEntity:
                state.selectedEntity?.type === 'room' && state.selectedEntity.id === id
                  ? null
                  : state.selectedEntity,
            };
          }),

        setPrintFramePosition: (pos) =>
          set((state) => {
            const next = mutateActiveFloor(
              state.project,
              (floor) => ({
                ...floor,
                printFramePosition: pos ? { x: Math.round(pos.x), y: Math.round(pos.y) } : undefined,
              }),
              true
            );
            return next ? { project: next } : state;
          }),

        centerPrintFrameOnFloor: () =>
          set((state) => {
            const printSettings = resolvePrintSettings(state.project.settings);
            const approvedCount = state.project.revisions.filter(
              (r) => r.status === 'approved'
            ).length;
            const next = mutateActiveFloor(
              state.project,
              (floor) => {
                const ppm = floor.background?.pixelsPerMeter || 80;
                const metrics = computePrintFrameMetrics(
                  { ...floor, printFramePosition: undefined },
                  printSettings,
                  ppm,
                  false
                );
                const bounds = getFloorContentBounds(floor, {
                  includeTitleBlock: false,
                  includeBackground: true,
                });
                const cx = (bounds.minX + bounds.maxX) / 2;
                const cy = (bounds.minY + bounds.maxY) / 2;
                const centeredPos = {
                  x: Math.round(cx - metrics.outerWidthPx / 2),
                  y: Math.round(cy - metrics.outerHeightPx / 2),
                };
                const nextFrame = computePrintFrameMetrics(
                  { ...floor, printFramePosition: centeredPos },
                  printSettings,
                  ppm,
                  false
                );
                const overlays = computeDefaultSheetOverlayPositions(
                  nextFrame,
                  approvedCount
                );
                return {
                  ...floor,
                  printFramePosition: centeredPos,
                  titleBlockPosition: overlays.titleBlockPosition,
                  symbolLegendPosition: overlays.symbolLegendPosition,
                };
              },
              true
            );
            return next ? { project: next } : state;
          }),

        snapTitleBlockToPrintFrame: () =>
          set((state) => {
            const printSettings = resolvePrintSettings(state.project.settings);
            const approvedCount = state.project.revisions.filter(
              (r) => r.status === 'approved'
            ).length;
            const next = mutateActiveFloor(
              state.project,
              (floor) => {
                const ppm = floor.background?.pixelsPerMeter || 80;
                const frame = computePrintFrameMetrics(
                  floor,
                  printSettings,
                  ppm,
                  state.viewSettings.showTitleBlock
                );
                const overlays = computeDefaultSheetOverlayPositions(
                  frame,
                  approvedCount
                );
                return {
                  ...floor,
                  titleBlockPosition: overlays.titleBlockPosition,
                  symbolLegendPosition: overlays.symbolLegendPosition,
                };
              },
              true
            );
            return next ? { project: next } : state;
          }),

        setActiveRevision: (revisionId) =>
          set((state) => {
            const rev = state.project.revisions.find((r) => r.id === revisionId);
            if (!rev) return state;
            const nextFloorId =
              rev.floors.find((f) => f.id === state.project.activeFloorId)?.id ||
              rev.floors[0].id;
            return {
              project: {
                ...state.project,
                activeRevisionId: revisionId,
                activeFloorId: nextFloorId,
              },
              selectedEntity: null,
              selectedSymbolIds: [],
              multiSelectMode: false,
              diffMode: { enabled: false, baseRevisionId: null, targetRevisionId: null },
            };
          }),

        lockActiveRevision: (changeDescription, approvedBy) =>
          set((state) => {
            const now = new Date().toISOString();
            const targetRev = state.project.revisions.find(
              (r) => r.id === state.project.activeRevisionId
            );
            if (!targetRev || targetRev.status === 'approved') return state;

            const printSettings = resolvePrintSettings(state.project.settings);
            const nextApprovedCount =
              state.project.revisions.filter((r) => r.status === 'approved').length + 1;

            // Når en ny revisjon låses, vokser revisjonstabellen i tittelfeltet nedover.
            // Klem/skyv tittelfeltet pent oppover innenfor utskriftsområdet så det aldri havner utenfor arket!
            const updatedRevisions = state.project.revisions.map((rev) => {
              const isTarget = rev.id === state.project.activeRevisionId;
              const adjustedFloors = rev.floors.map((fl) => {
                const ppm = fl.background?.pixelsPerMeter || 80;
                const frame = computePrintFrameMetrics(fl, printSettings, ppm, true);
                return {
                  ...fl,
                  titleBlockPosition: clampTitleBlockInsidePrintFrame(
                    fl.titleBlockPosition,
                    frame,
                    nextApprovedCount
                  ),
                };
              });

              if (!isTarget) {
                return { ...rev, floors: adjustedFloors };
              }
              return {
                ...rev,
                status: 'approved' as const,
                approvedAt: now,
                approvedBy: approvedBy || state.project.settings.drawnBy || 'Montør',
                changeDescription:
                  changeDescription.trim() || rev.changeDescription || 'Godkjent revisjon',
                floors: adjustedFloors,
              };
            });

            return {
              project: {
                ...state.project,
                revisions: updatedRevisions,
                updatedAt: now,
              },
              activeTool: 'select',
              selectedSymbolIds: [],
              multiSelectMode: false,
              quickCheckMode: false,
            };
          }),

        createNewRevision: () => {
          const state = get();
          const source = state.getActiveRevision();
          const newRevId = generateId('rev');

          const clonedFloors: FloorPlan[] = source.floors.map((fl) => ({
            id: fl.id, // Bevar fast etasje-ID for revisjonssammenligning på tvers av etasjer
            name: fl.name,
            levelIndex: fl.levelIndex,
            originPoint: { ...fl.originPoint },
            background: fl.background ? { ...fl.background } : undefined,
            walls: fl.walls.map((w) => ({
              ...w,
              points: [...w.points] as [number, number, number, number],
            })),
            openings: fl.openings.map((o) => ({ ...o })),
            rooms: (fl.rooms || []).map((r) => ({
              ...r,
              points: r.points ? [...r.points] : undefined,
            })),
            // Gamle revisjonsskyer hører til forrige revisjon og tømmes i ny revisjon
            revisionClouds: [],
            symbols: fl.symbols.map((s) => ({
              ...s,
              metadata: {
                ...s.metadata,
                dimensionsMm: s.metadata.dimensionsMm
                  ? { ...s.metadata.dimensionsMm }
                  : undefined,
                heatingCable: s.metadata.heatingCable
                  ? { ...s.metadata.heatingCable }
                  : undefined,
              },
              inspection: { ...s.inspection },
              checklist: Object.fromEntries(
                Object.entries(s.checklist).map(([k, v]) => [k, { ...v }])
              ),
              photos: s.photos ? s.photos.map((p) => ({ ...p })) : undefined,
            })),
            connections: fl.connections.map((c) => ({ ...c })),
            circuitPointers: fl.circuitPointers.map((p) => ({ ...p })),
            risers: fl.risers.map((rs) => ({ ...rs })),
            textNotes: (fl.textNotes || []).map((t) => ({ ...t })),
            titleBlockPosition: { ...fl.titleBlockPosition },
            symbolLegendPosition: fl.symbolLegendPosition
              ? { ...fl.symbolLegendPosition }
              : undefined,
            printFramePosition: fl.printFramePosition
              ? { ...fl.printFramePosition }
              : undefined,
          }));

          const cloned: Revision = {
            id: newRevId,
            versionLabel: nextVersionLabel(state.project.revisions),
            status: 'draft',
            createdAt: new Date().toISOString(),
            changeDescription: '',
            floors: clonedFloors,
          };

          set({
            project: {
              ...state.project,
              revisions: [...state.project.revisions, cloned],
              activeRevisionId: newRevId,
              updatedAt: new Date().toISOString(),
            },
            selectedEntity: null,
            selectedSymbolIds: [],
            multiSelectMode: false,
            diffMode: { enabled: false, baseRevisionId: null, targetRevisionId: null },
          });

          return cloned;
        },

        openDiffMode: (baseRevisionId, targetRevisionId) =>
          set((state) => {
            const revs = state.project.revisions;
            if (revs.length < 2) return state;
            const targetId = targetRevisionId || state.project.activeRevisionId;
            const targetIdx = revs.findIndex((r) => r.id === targetId);
            const fallbackBaseId = targetIdx > 0 ? revs[targetIdx - 1].id : revs[0].id;
            const baseId =
              baseRevisionId && baseRevisionId !== targetId
                ? baseRevisionId
                : fallbackBaseId === targetId
                ? revs[revs.length - 1].id
                : fallbackBaseId;

            return {
              diffMode: {
                enabled: true,
                baseRevisionId: baseId,
                targetRevisionId: targetId,
              },
              selectedEntity: null,
              selectedSymbolIds: [],
              multiSelectMode: false,
              activeTool: 'select',
              quickCheckMode: false,
            };
          }),

        closeDiffMode: () =>
          set({
            diffMode: { enabled: false, baseRevisionId: null, targetRevisionId: null },
          }),

        setDiffRevisions: (baseRevisionId, targetRevisionId) =>
          set({
            diffMode: {
              enabled: true,
              baseRevisionId,
              targetRevisionId,
            },
          }),

        loadProjectData: (data) => {
          const normalized = normalizeProjectData(data);
          set({
            project: normalized,
            selectedEntity: null,
            selectedSymbolIds: [],
            multiSelectMode: false,
            activeTool: 'select',
            quickCheckMode: false,
            diffMode: { enabled: false, baseRevisionId: null, targetRevisionId: null },
            viewSettings: {
              ...get().viewSettings,
              overlayFloorId: null,
            },
          });
          useProjectStore.temporal.getState().clear();
        },

        resetToBlankProject: () => {
          const blank = createBlankProject();
          set({
            project: blank,
            selectedEntity: null,
            selectedSymbolIds: [],
            multiSelectMode: false,
            activeTool: 'select',
            quickCheckMode: false,
            diffMode: { enabled: false, baseRevisionId: null, targetRevisionId: null },
            viewSettings: { ...DEFAULT_VIEW_SETTINGS },
          });
          useProjectStore.temporal.getState().clear();
        },

        loadDemoProject: () => {
          const demo = createDemoProject();
          set({
            project: demo,
            selectedEntity: null,
            selectedSymbolIds: [],
            multiSelectMode: false,
            activeTool: 'select',
            quickCheckMode: false,
            diffMode: { enabled: false, baseRevisionId: null, targetRevisionId: null },
            aiImportBackup: null,
            viewSettings: { ...DEFAULT_VIEW_SETTINGS },
          });
          useProjectStore.temporal.getState().clear();
        },

        applyAiFloorImport: (mergedFloor, options) => {
          const state = get();
          const activeRev = state.getActiveRevision();
          const mustCreateNewRev =
            options.mode === 'new-revision' || activeRev.status === 'approved';

          // Deep-clone entire project snapshot so user can always roll back 100 % cleanly
          const snapshotProject = JSON.parse(
            JSON.stringify(state.project)
          ) as ProjectData;
          const prevLockArchitecture = Boolean(state.viewSettings.lockArchitecture);

          const nextLockArchitecture =
            options.lockArchitecture !== undefined
              ? options.lockArchitecture
              : prevLockArchitecture;

          if (mustCreateNewRev) {
            const newRevId = generateId('rev');
            const newVersionLabel = nextVersionLabel(state.project.revisions);
            const clonedFloors: FloorPlan[] = activeRev.floors.map((fl) => {
              if (fl.id === mergedFloor.id) {
                return {
                  ...mergedFloor,
                  revisionClouds: [],
                };
              }
              return {
                ...fl,
                originPoint: { ...fl.originPoint },
                background: fl.background ? { ...fl.background } : undefined,
                walls: fl.walls.map((w) => ({
                  ...w,
                  points: [...w.points] as [number, number, number, number],
                })),
                openings: fl.openings.map((o) => ({ ...o })),
                rooms: (fl.rooms || []).map((r) => ({
                  ...r,
                  points: r.points ? [...r.points] : undefined,
                })),
                revisionClouds: [],
                symbols: fl.symbols.map((s) => ({
                  ...s,
                  metadata: {
                    ...s.metadata,
                    dimensionsMm: s.metadata.dimensionsMm
                      ? { ...s.metadata.dimensionsMm }
                      : undefined,
                    heatingCable: s.metadata.heatingCable
                      ? { ...s.metadata.heatingCable }
                      : undefined,
                  },
                  inspection: { ...s.inspection },
                  checklist: Object.fromEntries(
                    Object.entries(s.checklist).map(([k, v]) => [k, { ...v }])
                  ),
                  photos: s.photos ? s.photos.map((p) => ({ ...p })) : undefined,
                })),
                connections: fl.connections.map((c) => ({ ...c })),
                circuitPointers: fl.circuitPointers.map((p) => ({ ...p })),
                risers: fl.risers.map((rs) => ({ ...rs })),
                textNotes: (fl.textNotes || []).map((t) => ({ ...t })),
                titleBlockPosition: { ...fl.titleBlockPosition },
                symbolLegendPosition: fl.symbolLegendPosition
                  ? { ...fl.symbolLegendPosition }
                  : undefined,
                printFramePosition: fl.printFramePosition
                  ? { ...fl.printFramePosition }
                  : undefined,
              };
            });

            const newRev: Revision = {
              id: newRevId,
              versionLabel: newVersionLabel,
              status: 'draft',
              createdAt: new Date().toISOString(),
              changeDescription:
                options.changeDescription || `KI-forslag (${mergedFloor.name})`,
              floors: clonedFloors,
            };

            set({
              project: {
                ...state.project,
                revisions: [...state.project.revisions, newRev],
                activeRevisionId: newRevId,
                activeFloorId: mergedFloor.id,
                updatedAt: new Date().toISOString(),
              },
              viewSettings: {
                ...state.viewSettings,
                lockArchitecture: nextLockArchitecture,
              },
              selectedEntity: null,
              selectedSymbolIds: [],
              multiSelectMode: false,
              diffMode: { enabled: false, baseRevisionId: null, targetRevisionId: null },
              aiImportBackup: {
                project: snapshotProject,
                lockArchitecture: prevLockArchitecture,
                importedAt: new Date().toISOString(),
                summary: options.summary,
                targetRevisionLabel: newVersionLabel,
                floorName: mergedFloor.name,
                createdNewRevision: true,
              },
            });

            return {
              appliedRevisionLabel: newVersionLabel,
              createdNewRevision: true,
            };
          }

          // Update active draft revision atomically (supports BOTH Ctrl+Z AND 1-click undoLastAiImport!)
          const nextProject: ProjectData = {
            ...state.project,
            updatedAt: new Date().toISOString(),
            revisions: state.project.revisions.map((r) =>
              r.id === activeRev.id
                ? {
                    ...r,
                    floors: r.floors.map((fl) =>
                      fl.id === mergedFloor.id ? mergedFloor : fl
                    ),
                  }
                : r
            ),
          };

          set({
            project: nextProject,
            viewSettings: {
              ...state.viewSettings,
              lockArchitecture: nextLockArchitecture,
            },
            selectedEntity: null,
            selectedSymbolIds: [],
            multiSelectMode: false,
            diffMode: { enabled: false, baseRevisionId: null, targetRevisionId: null },
            aiImportBackup: {
              project: snapshotProject,
              lockArchitecture: prevLockArchitecture,
              importedAt: new Date().toISOString(),
              summary: options.summary,
              targetRevisionLabel: activeRev.versionLabel,
              floorName: mergedFloor.name,
              createdNewRevision: false,
            },
          });

          return {
            appliedRevisionLabel: activeRev.versionLabel,
            createdNewRevision: false,
          };
        },

        undoLastAiImport: () => {
          const backup = get().aiImportBackup;
          if (!backup) return null;
          const restoredRev =
            backup.project.revisions.find(
              (r) => r.id === backup.project.activeRevisionId
            ) || backup.project.revisions[backup.project.revisions.length - 1];

          set({
            project: backup.project,
            viewSettings: {
              ...get().viewSettings,
              lockArchitecture: backup.lockArchitecture,
            },
            selectedEntity: null,
            selectedSymbolIds: [],
            multiSelectMode: false,
            diffMode: { enabled: false, baseRevisionId: null, targetRevisionId: null },
            aiImportBackup: null,
          });

          return {
            restoredRevisionLabel: restoredRev.versionLabel,
            floorName: backup.floorName,
          };
        },

        dismissAiImportBackup: () => set({ aiImportBackup: null }),
      }),
      {
        partialize: (state) => ({
          project: state.project,
        }),
        limit: 60,
        equality: (past, current) => past.project === current.project,
      }
    ),
    {
      // Kun lette visningsinnstillinger lagres synkront i localStorage (< 1 kB).
      // Selve prosjektdataene (inkl. PDF-er og bilder) lagres asynkront i IndexedDB uten hakking!
      name: 'installasjonsplan-view-v1',
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        viewSettings: state.viewSettings,
      }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<ProjectStoreState> | undefined;
        return {
          ...currentState,
          viewSettings: {
            ...DEFAULT_VIEW_SETTINGS,
            ...(persisted?.viewSettings || {}),
          },
        };
      },
    }
  )
);

onStorageIssueCallback = (msg) => {
  const cur = useProjectStore.getState().storageWarning;
  if (cur !== msg) {
    useProjectStore.setState({ storageWarning: msg });
  }
};
