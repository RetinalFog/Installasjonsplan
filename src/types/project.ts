export interface ChecklistStep {
  id: string;
  label: string;
  color: string;
  order: number;
}

export type PaperSize = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
export type PaperOrientation = 'landscape' | 'portrait';

export interface PrintSettings {
  paperSize: PaperSize;
  orientation: PaperOrientation;
  scaleDenominator: number; // e.g. 50 => 1:50, 100 => 1:100
  marginMm: number;
  includeTitleBlock?: boolean;
  includeSymbolLegend?: boolean;
  includeBackground?: boolean;
  includeGrid?: boolean;
  includeBorder?: boolean;
  includePointListPage?: boolean;
}

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  paperSize: 'A3',
  orientation: 'landscape',
  scaleDenominator: 50,
  marginMm: 10,
  includeTitleBlock: true,
  includeSymbolLegend: true,
  includeBackground: true,
  includeGrid: false,
  includeBorder: true,
  includePointListPage: false,
};

export interface ProjectSettings {
  companyName: string;
  projectName: string;
  projectNumber: string;
  address: string;
  drawnBy: string;
  customerName?: string;
  companyLogoDataUrl?: string;
  coverImageDataUrl?: string;
  /** Prosjektspesifikk sekundærprompt som følger med ved eksport til valgfri KI-modell */
  aiPrompt?: string;
  /** Global skala for alle elektrosymboler i prosjektet (0.5–1.5, standard 1.0 = 100 %) */
  symbolScale?: number;
  checklistSteps: ChecklistStep[];
  printSettings?: PrintSettings;
}

export interface BackgroundPlan {
  dataUrl: string;
  width: number;
  height: number;
  baseWidth?: number;  // Opprinnelig bredde ved import (for % skalering)
  baseHeight?: number; // Opprinnelig høyde ved import (for % skalering)
  opacity: number;
  locked: boolean;
  pixelsPerMeter?: number;
  x?: number;
  y?: number;
  fileName?: string;
}

export interface Wall {
  id: string;
  points: [number, number, number, number];
  thickness: number;
  /** Valgfri pilhøyde (utbuling i px vinkelrett fra veggens midtpunkt) for buet vegg */
  curveOffset?: number;
}

export interface Opening {
  id: string;
  type: 'door' | 'window';
  x: number;
  y: number;
  rotation: number;
  width: number;
  /** Når true på type='door': tegner en ren veggåpning / gjennomgang uten dørblad og svingbue */
  noDoor?: boolean;
}

export interface RevisionCloud {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  note?: string;
}

export interface RoomZone {
  id: string;
  name: string;         // f.eks. "Stue", "Kjøkken", "Bad"
  description?: string; // f.eks. "Hovedstue med spiseplass"
  color: string;        // Pastell/aksentfarge for sonen
  x: number;
  y: number;
  width: number;
  height: number;
  /** Valgfri flerkant [x1, y1, x2, y2, ...] i verdenskoordinater for L-formede / komplekse rom */
  points?: number[];
}

export const ROOM_COLORS: string[] = [
  '#3b82f6', // Blå
  '#10b981', // Grønn
  '#f59e0b', // Gul/Rav
  '#8b5cf6', // Lilla
  '#06b6d4', // Turkis
  '#ec4899', // Rosa
  '#64748b', // Skifer
];

export interface PhysicalDimensionsMm {
  widthMm: number;  // Bredde (langs vegg)
  depthMm: number;  // Dybde / lengde ut fra vegg
  heightMm: number; // Høyde (vertikal skaphøyde)
}

export interface HeatingCableData {
  /** Hvis true (standard), arves bruttoarealet automatisk fra romsonen symbolet ligger i */
  useRoomArea?: boolean;
  /** Manuelt bruttoareal i m² (brukes når useRoomArea er false eller utenfor romsone) */
  grossAreaM2?: number;
  /** Hinderareal i m² (f.eks. badekar, innredning, kjøkkenøy, skap) som trekkes fra */
  obstacleAreaM2?: number;
  /** Total kabellengde i meter (fra kabeltrommel / produsent) */
  cableLengthM?: number;
  /** Total effekt på varmekabelen i Watt (W) */
  totalWatt?: number;
  /** Valgfri leverandør/kabeltype (f.eks. Nexans Millicable, Devi, Thermo-Floor) */
  supplier?: string;
  /** Avhuking på at leverandørens sjekkliste / garantiskjema er fylt ut */
  supplierChecklistDone?: boolean;
}

export interface SymbolMetadata {
  circuit?: string;
  /** Eksplisitt valgt sikringsskap/fordeling (UUID til et distribution-board). Tom/undefined = arves automatisk fra kurspeker/kabel */
  boardId?: string | null;
  /** Navn/merking på selve sikringsskapet når symbolTypeId === 'distribution-board' (f.eks. "Hovedfordeling", "Inntaksskap", "UF Garasje") */
  boardName?: string;
  elNumber?: string;
  room?: string;
  heightCm?: number;
  changeTag?: string;
  notes?: string;
  dimensionsMm?: PhysicalDimensionsMm;
  /** Egendefinert bokstav/kode (1–3 tegn) for generelt firkantsymbol (generic-box) */
  customLetter?: string;
  /** Forklaring / navn som vises i symbolliste, kursliste og bestillingsliste */
  customLabel?: string;
  /** Beregningsdata og dokumentasjonssjekk for varmekabel (heating-cable) */
  heatingCable?: HeatingCableData;
}

export type InspectionStatus = 'pending' | 'pass' | 'fail';

export interface SymbolInspection {
  status: InspectionStatus;
  continuityOhm?: string;
  ikMinAmp?: string;
  ikMaxAmp?: string;
  insulationMOhm?: string;
  rcdMs?: string;
}

export interface ChecklistItemState {
  completed: boolean;
  completedAt?: string;
}

export type SymbolPhotoCategory =
  | 'mounted'
  | 'concealed'
  | 'inspection'
  | 'equipment'
  | 'deviation'
  | 'other';

export interface SymbolPhoto {
  id: string;
  dataUrl: string;
  caption?: string;
  category: SymbolPhotoCategory;
  takenAt: string;
  fileName?: string;
}

export const SYMBOL_PHOTO_CATEGORIES: Array<{
  id: SymbolPhotoCategory;
  label: string;
  color: string;
}> = [
  { id: 'mounted', label: 'Ferdig montert', color: '#059669' },
  { id: 'concealed', label: 'Skjultanlegg / før lukking', color: '#2563eb' },
  { id: 'inspection', label: 'Sluttkontroll / måling', color: '#7c3aed' },
  { id: 'equipment', label: 'Utstyr / merkeskilt', color: '#0284c7' },
  { id: 'deviation', label: 'Avvik / merknad', color: '#dc2626' },
  { id: 'other', label: 'Annet', color: '#475569' },
];

export interface PlacedSymbol {
  id: string;
  symbolTypeId: string;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  metadata: SymbolMetadata;
  inspection: SymbolInspection;
  checklist: Record<string, ChecklistItemState>;
  photos?: SymbolPhoto[];
}

export type InstallationType = 'concealed' | 'surface'; // Skjult vs Åpent
export type RoutingStyle = 'curved' | 'orthogonal'; // Bøyd vs Rettvinklet (90°)
export type OrthogonalMode = 'hv' | 'vh' | 'hvh' | 'vhv';

export interface Connection {
  id: string;
  fromSymbolId: string; // Can reference PlacedSymbol, CircuitPointer, or RiserPoint
  toSymbolId: string;
  installationType: InstallationType;
  routingStyle: RoutingStyle;
  curveOffset?: number;
  orthogonalMode?: OrthogonalMode;
  elbowRatio?: number;
  circuit?: string;
  cableType?: string;
  note?: string;
  showLabel?: boolean; // Skjult som standard (false), kan slås på per kabel
}

export interface CircuitPointer {
  id: string;
  x: number;
  y: number;
  angleDeg: number; // Direction arrow points (used when targetBoardId is null/empty or manualAngle is true)
  length: number;   // Default 25 px
  circuit: string;
  note?: string;
  targetBoardId?: string | null;
  /** Hvis true, overstyres pilens vinkel manuelt mens koblingen til sikringsskapet (targetBoardId) beholdes for arv & kursliste */
  manualAngle?: boolean;
}

export type RiserDirection = 'up' | 'down' | 'both';

export interface RiserPoint {
  id: string;
  pairId: string; // Shared ID connecting paired risers across floors
  x: number;
  y: number;
  direction: RiserDirection;
  label: string; // e.g. "S1", "S2"
  circuit?: string;
  boardId?: string | null;
  note?: string;
  linkedFloorId?: string;
  syncPosition: boolean; // Auto-sync coordinates across floors via originPoint
}

export type TextNoteBackground = 'none' | 'white' | 'yellow';

export interface TextNote {
  id: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  color: string;
  background?: TextNoteBackground;
  bold?: boolean;
  rotation?: number;
}

export interface FloorPlan {
  id: string;
  name: string;       // e.g. "1. etasje", "2. etasje", "Kjeller"
  levelIndex: number; // Ordered bottom-to-top (-1 = Kjeller, 0 = 1. etg, 1 = 2. etg, ...)
  originPoint: { x: number; y: number }; // Referansepunkt ⊕ for nøyaktig innretting mellom etasjer
  background?: BackgroundPlan;
  walls: Wall[];
  openings: Opening[];
  rooms: RoomZone[];
  revisionClouds: RevisionCloud[];
  symbols: PlacedSymbol[];
  connections: Connection[];
  circuitPointers: CircuitPointer[];
  risers: RiserPoint[];
  textNotes?: TextNote[];
  titleBlockPosition: { x: number; y: number };
  symbolLegendPosition?: { x: number; y: number };
  printFramePosition?: { x: number; y: number };
}

export type RevisionStatus = 'draft' | 'approved';

export interface Revision {
  id: string;
  versionLabel: string;
  status: RevisionStatus;
  createdAt: string;
  approvedAt?: string;
  approvedBy?: string;
  changeDescription?: string;
  floors: FloorPlan[];
}

export interface CustomSymbol {
  id: string;
  name: string;
  category: string;
  dataUrl: string;
}

export type SymbolMountType = 'wall-flush' | 'wall-recessed' | 'ceiling' | 'board';

export interface SymbolDefinition {
  id: string;
  name: string;
  shortLabel: string;
  category: string;
  dataUrl: string;
  defaultHeightCm?: number;
  isCustom?: boolean;
  mountType?: SymbolMountType;
  anchorRatio?: { x: number; y: number };
  normalAngleDeg?: number;
  defaultDimensionsMm?: PhysicalDimensionsMm;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ViewSettings {
  themeMode?: ThemeMode;
  darkCanvas?: boolean;
  invertBackgroundInDarkCanvas?: boolean;
  showGrid: boolean;
  showBackground?: boolean;
  showCircuit: boolean;
  showElNumber: boolean;
  showInspection: boolean;
  showProgress: boolean;
  showTitleBlock: boolean;
  showRevisionClouds: boolean;
  showConnections: boolean;
  showConnectionCircuits: boolean;
  showOriginPoint: boolean;
  showPrintFrame: boolean;
  showRooms: boolean;
  showSymbolLegend: boolean;
  showSmartGuides?: boolean;
  showTextNotes?: boolean;
  lockArchitecture?: boolean;
  overlayFloorId: string | null;
  overlayOpacity: number;
  snapDistancePx: number;
  suppressInspectorOnPlace: boolean;
  activeProgressStepId: string | null;
}

export type ToolType =
  | 'select'
  | 'pan'
  | 'wall'
  | 'door'
  | 'window'
  | 'room'
  | 'symbol'
  | 'connection'
  | 'circuitPointer'
  | 'riser'
  | 'origin'
  | 'revisionCloud'
  | 'text'
  | 'measure'
  | 'scale';

export interface ProjectData {
  id: string;
  settings: ProjectSettings;
  revisions: Revision[];
  activeRevisionId: string;
  activeFloorId: string;
  customSymbols: CustomSymbol[];
  updatedAt: string;
}

export type DiffChangeKind = 'added' | 'removed' | 'modified' | 'moved';

export interface SymbolDiffItem {
  id: string;
  floorId: string;
  floorName: string;
  kind: DiffChangeKind;
  symbolTypeId: string;
  symbolName: string;
  baseSymbol?: PlacedSymbol;
  targetSymbol?: PlacedSymbol;
  changes: string[];
  x: number;
  y: number;
}

export interface SymbolTypeSummary {
  symbolTypeId: string;
  symbolName: string;
  added: number;
  removed: number;
  modified: number;
  netDelta: number;
}

export interface FloorDiffSummary {
  floorId: string;
  floorName: string;
  added: number;
  removed: number;
  modified: number;
  items: SymbolDiffItem[];
}

export interface RevisionDiffResult {
  baseRevision: Revision;
  targetRevision: Revision;
  items: SymbolDiffItem[];
  summaries: SymbolTypeSummary[];
  floorSummaries: FloorDiffSummary[];
}

export const DEFAULT_CHECKLIST_STEPS: ChecklistStep[] = [
  { id: 'step-skjultanlegg', label: 'Skjultanlegg', color: '#3b82f6', order: 0 },
  { id: 'step-tilforsel', label: 'Tilførsel', color: '#8b5cf6', order: 1 },
  { id: 'step-komplettering', label: 'Komplettering', color: '#f59e0b', order: 2 },
  { id: 'step-sluttkontroll', label: 'Sluttkontroll', color: '#10b981', order: 3 },
  { id: 'step-spenningsatt', label: 'Spenningsatt OK', color: '#22c55e', order: 4 },
];
