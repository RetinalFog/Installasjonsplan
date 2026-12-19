import {
  ChecklistStep,
  CircuitPointer,
  Connection,
  CustomSymbol,
  FloorPlan,
  Opening,
  PlacedSymbol,
  ProjectSettings,
  Revision,
  ROOM_COLORS,
  RoomZone,
  TextNote,
  Wall,
} from '../types/project';
import { findSymbolDefinition, getAllSymbols } from '../data/symbols';
import {
  computePointsBounds,
  findRoomForSymbol,
  getRoomPolygonPoints,
  getWallBezierControlPoint,
  getWallLineCap,
  isCurvedWall,
  projectPointOntoNearestWall,
  sampleWallPolyline,
  snapSymbolToWall,
} from './geometryUtils';
import { evaluateFloorSocketNorms } from './bolignormUtils';

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface AiTaskScope {
  drawArchitecture: boolean;
  placeSocketsBolignorm: boolean;
  placeLightingAndSwitches: boolean;
  placeHeatingAndSafety: boolean;
  suggestCircuitsAndCables: boolean;
}

export const DEFAULT_AI_TASK_SCOPE: AiTaskScope = {
  drawArchitecture: true,
  placeSocketsBolignorm: true,
  placeLightingAndSwitches: true,
  placeHeatingAndSafety: false,
  suggestCircuitsAndCables: false,
};

export interface AiCoordinateBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  widthPx: number;
  heightPx: number;
  widthM: number;
  heightM: number;
}

export interface AiFloorExchangePackage {
  format: 'installasjonsplan-ai-floor-v1' | 'elektroplan-ai-floor-v1';
  version: 1;
  exportedAt: string;
  projectName: string;
  revisionLabel: string;
  floorId: string;
  floorName: string;
  coordinateSystem: {
    units: 'px';
    pixelsPerMeter: number;
    originPoint: { x: number; y: number };
    bounds: AiCoordinateBounds;
    note: string;
  };
  taskScope: AiTaskScope;
  projectAiPrompt: string;
  instructions: string;
  symbolCatalog: Array<{
    id: string;
    name: string;
    category: string;
    mountType: string;
    normalAngleDeg?: number;
    defaultHeightCm?: number;
  }>;
  formatExample: Record<string, unknown>;
  floor: {
    lockArchitecture: boolean;
    walls: Array<{
      id: string;
      points: [number, number, number, number];
      thickness: number;
      thicknessMm: number;
      curveOffset?: number;
      curveOffsetMm?: number;
    }>;
    openings: Array<{
      id: string;
      type: 'door' | 'window';
      x: number;
      y: number;
      rotation: number;
      width: number;
      widthMm: number;
      noDoor?: boolean;
    }>;
    rooms: Array<{
      id: string;
      name: string;
      description?: string;
      color?: string;
      x: number;
      y: number;
      width: number;
      height: number;
      points?: number[];
    }>;
    symbols: Array<{
      id: string;
      symbolTypeId: string;
      x: number;
      y: number;
      rotation: number;
      scale?: number;
      metadata: {
        circuit?: string;
        boardId?: string | null;
        boardName?: string;
        elNumber?: string;
        room?: string;
        heightCm?: number;
        changeTag?: string;
        notes?: string;
        customLetter?: string;
        customLabel?: string;
      };
    }>;
    connections: Array<{
      id: string;
      fromSymbolId: string;
      toSymbolId: string;
      installationType: 'concealed' | 'surface';
      routingStyle: 'curved' | 'orthogonal';
      circuit?: string;
      cableType?: string;
      note?: string;
    }>;
    circuitPointers: Array<{
      id: string;
      x: number;
      y: number;
      angleDeg: number;
      length: number;
      circuit: string;
      targetBoardId?: string | null;
      note?: string;
    }>;
    textNotes: Array<{
      id: string;
      x: number;
      y: number;
      text: string;
      fontSize?: number;
    }>;
  };
  aiNotes: string;
}

export interface AiImportPreviewResult {
  mergedFloor: FloorPlan;
  lockArchitecture: boolean;
  aiNotes: string;
  warnings: string[];
  summaryText: string;
  bolignormSummary: {
    okRooms: number;
    missingRooms: number;
    totalChecked: number;
  };
  stats: {
    walls: number;
    openings: number;
    rooms: number;
    symbols: number;
    connections: number;
    circuitPointers: number;
    textNotes: number;
    snappedSymbols: number;
    snappedOpenings: number;
    straightenedWalls: number;
    preservedExistingSymbols: number;
    skippedItems: number;
    invalidSwitchConnections: number;
    unconnectedPointers: number;
    clusteredPointers: boolean;
  };
}

function safeSlug(str: string): string {
  return (str || 'installasjonsplan')
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/gi, '-')
    .replace(/(^-|-$)/g, '');
}

/**
 * Beregner verdens-utsnittet som dekker bakgrunns-PDF + alle eksisterende vegger/rom/symboler.
 */
export function computeAiExportBounds(floor: FloorPlan): AiCoordinateBounds {
  const ppm = floor.background?.pixelsPerMeter || 80;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const expand = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  if (floor.background?.dataUrl && floor.background.width > 0 && floor.background.height > 0) {
    const bx = floor.background.x || 0;
    const by = floor.background.y || 0;
    expand(bx, by);
    expand(bx + floor.background.width, by + floor.background.height);
  }

  for (const w of floor.walls) {
    if (isCurvedWall(w)) {
      const pts = sampleWallPolyline(w, 16);
      for (let i = 0; i < pts.length; i += 2) {
        expand(pts[i], pts[i + 1]);
      }
    } else {
      expand(w.points[0], w.points[1]);
      expand(w.points[2], w.points[3]);
    }
  }
  for (const r of floor.rooms || []) {
    const pts = getRoomPolygonPoints(r);
    for (let i = 0; i < pts.length; i += 2) {
      expand(pts[i], pts[i + 1]);
    }
  }
  for (const s of floor.symbols) {
    expand(s.x - 30, s.y - 30);
    expand(s.x + 30, s.y + 30);
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 1200;
    maxY = 850;
  }

  // Round out cleanly to 40 px margin
  const pad = 40;
  minX = Math.floor((minX - pad) / 20) * 20;
  minY = Math.floor((minY - pad) / 20) * 20;
  maxX = Math.ceil((maxX + pad) / 20) * 20;
  maxY = Math.ceil((maxY + pad) / 20) * 20;

  const widthPx = Math.max(200, maxX - minX);
  const heightPx = Math.max(200, maxY - minY);

  return {
    minX,
    minY,
    maxX,
    maxY,
    widthPx,
    heightPx,
    widthM: Number((widthPx / ppm).toFixed(2)),
    heightM: Number((heightPx / ppm).toFixed(2)),
  };
}

/**
 * Bygger den innebygde grunnprompten (systeminstruksen) som forklarer KI nøyaktig hvordan
 * Installasjonsplan-formatet, koordinatnettet, vegger, rom, Bolignorm og symboler fungerer.
 */
export function buildBaseAiInstructions(
  floorName: string,
  pixelsPerMeter: number,
  bounds: AiCoordinateBounds,
  scope: AiTaskScope
): string {
  const scopeBullets: string[] = [];
  if (scope.drawArchitecture) {
    scopeBullets.push(
      '- OBLIGATORISK – TEGN BYGNING OVER BAKGRUNNSBILDET:\n' +
        '  * Bakgrunns-PDF-en er KUN et bildeunderlag (som brukeren ofte skjuler senere). Du MÅ derfor tegne ekte vektor-vegger i "floor.walls" over alle yttervegger (thicknessMm: 200–250) og innervegger (thicknessMm: 100–120) fra bildet!\n' +
        '  * BUEDE VEGGER: Har bygget buede vegger/karnapp, bruk ÉN vegg med "curveOffsetMm" (pilhøyde/utbuling i mm vinkelrett fra veggens midtpunkt, positivt/negativt fortegn) i stedet for mange små rette veggsegmenter! Det gir mindre fil og glattere bue.\n' +
        '  * Legg inn alle dører ("type": "door", widthMm: 800–1000) og vinduer ("type": "window", widthMm: 1000–1800) i "floor.openings". For åpne passasjer/gjennomganger uten dørblad (f.eks. mellom stue og kjøkken), sett "type": "door" og "noDoor": true.\n' +
        '  * Legg inn navngitte romsoner i "floor.rooms" for HVERT rom (f.eks. "Kjøkken", "Stue", "Bad", "Gang", "Vaskerom", "Soverom 1") med x, y, width, height (eller "points": [x1,y1,x2,y2,...] for L-form/flerkant). Romsoner er påkrevd for Bolignorm-sjekk, varmekabel-areal og kursfortegnelse!\n' +
        '  * Sett "floor.lockArchitecture": true når bygningen er tegnet inn.'
    );
  } else {
    scopeBullets.push(
      '- BEHOLD BYGNING: Ikke endre eksisterende vegger, dører, vinduer eller romsoner (behold dem uendret i JSON-en).'
    );
  }
  if (scope.placeSocketsBolignorm) {
    scopeBullets.push(
      '- STIKKONTAKTER (NEK 400-8-823 BOLIGNORM & INNREDNING): Bruk skjulte stikk ("double-socket-concealed" og "single-socket-concealed") som standard, tilpasset både Bolignormen og innredningen på tegningen:\n' +
        '  * Stue/oppholdsrom: minst 2 uttak per påbegynt 4 m² (fordelt ved sofa, TV-vegg, spiseplass, hjørner).\n' +
        '  * Kjøkken: minst 2 doble stikk (4 uttak) per 2 m kjøkkenbenk over hele arbeidsbenken (heightCm: 110), samt egne punkter for komfyr/induksjon ("three-phase-socket"), stekeovn, oppvaskmaskin, kjøl/frys og ventilator.\n' +
        '  * Soverom: minst 4 uttak (f.eks. dobbel stikk på begge sider av seng + 1 ved skrivebord/dør).\n' +
        '  * Bad/vaskerom: dobbel stikk ved speil/servant (heightCm: 110–120) + egne punkter til vaskemaskin/tørketrommel.\n' +
        '  * Gang/entré/bod: min. 2 uttak i gang og 2 i bod.\n' +
        '  * Unngå plassering bak dørslag eller midt i vinduer/dusj.'
    );
  }
  if (scope.placeLightingAndSwitches) {
    scopeBullets.push(
      '- BELYSNING & BRYTERE: Plasser belysning og betjening – taklamper ("ceiling-light") eller downlights ("downlight") symmetrisk og tilpasset innredning (over spisebord, kjøkkenøy, stue, bad, gang), og brytere ("single-switch-concealed") eller dimmere ("dimmer") på låsesiden rett innenfor dørene (heightCm: 100). I bod, vaskerom, entré eller gang kan bevegelsesdetektor i tak ("motion-detector") eller på vegg ("motion-detector-wall") benyttes der det er naturlig eller ønsket.'
    );
  }
  if (scope.placeHeatingAndSafety) {
    scopeBullets.push(
      '- VARME & BRANNVARSLING (VALGT EKSTRA): Legg inn varmekabel ("heating-cable") + skjult termostat ("thermostat-concealed") i våtrom/entré, panelovner ("panel-heater") under vinduer der det passer, og brannvarslere ("smoke-detector") i tak (sentralt i oppholdsrom/gang – aldri styrt over lysbryter!).'
    );
  } else {
    scopeBullets.push(
      '- BEGRENSNING – KUN LYS, STIKK OG BRYTERE: IKKE plasser varmekabel, termostat, panelovn eller brannvarsler med mindre det er eksplisitt bestilt i prosjektprompten. Hold planen ren med fokus på stikkontakter, belysning og brytere/dimmere.'
    );
  }
  if (scope.suggestCircuitsAndCables) {
    scopeBullets.push(
      '- KURSER, KURSPEKERE & KABLING (STRENGE ELEKTROFAGLIGE REGLER):\n' +
        '  * Plasser sikringsskap ("distribution-board" med "boardName": "Hovedfordeling") hvis det mangler. VIKTIG: Sikringsskapet skal IKKE ha noe kursnummer i "metadata.circuit" (aldri "K0"!).\n' +
        '  * REALISTISK NORSK KURSINNDELING: Lag et realistisk antall kurser for en boligetasje (typisk 8–14 kurser, ikke 25+ enkeltpunktskurser). Gi egne kurser til tunge laster (komfyr/induksjon, stekeovn, oppvaskmaskin, vaskemaskin, tørketrommel, evt. gulvvarme), men slå sammen lette rom (f.eks. WC + gang + bod lys/stikk) fornuftig.\n' +
        '  * LOGISK KABELREKKEFØLGE (MINST MULIG LENGDE): Trekk kabler i korteste naturlige rekkefølge langs vegger/tak fra punkt til nærmeste neste punkt på samme kurs – ALDRI kryss frem og tilbake på tvers av rommet.\n' +
        '  * TYNGSTE BELASTNING FØRST: Koble kurspeker → tyngste/faste belastning nærmest tilførsel først → deretter øvrige punkter i sløyfe.\n' +
        '  * FORBUDT KOBLING: En bryter/dimmer skal KUN mate belysning (taklampe / downlight) – trekk ALDRI kabel fra en bryter/dimmer videre til stikkontakt eller brannvarsler!\n' +
        '  * KURSPEKERE ("circuitPointers") – SVÆRT VIKTIG: Opprett ÉN kurspeker per kurs. Plasser HVER kurspeker rett ved siden av (ca. 35–55 px unna) FØRSTE PUNKT PÅ KURSEN – ALDRI samlet i en klynge/rutenett ved sikringsskapet! Sett "targetBoardId" til sikringsskapets id og "length": 25, og trekk en kabel ("connections") fra kurspekerens id til første punkt på kursen.\n' +
        '  * Kabeltype (NEK 400:2026 halogenfri): skjult = "IX 3G2,5 i 16mm K-rør" (installationType: "concealed", routingStyle: "curved"), åpent = "IFLI 3G2,5" (installationType: "surface", routingStyle: "orthogonal").'
    );
  }

  return [
    `DU ER EN NORSK ELEKTROPROSJEKTERENDE ASSISTENT FOR INSTALLASJONSPLAN (${floorName}).`,
    '',
    'KOORDINATSYSTEM OG BILDET MED RUTENETT:',
    `- Det vedlagte PNG-bildet viser plantegningen med påtegnet koordinatnett i piksler (px).`,
    `- X øker mot høyre (${bounds.minX} til ${bounds.maxX} px), Y øker nedover (${bounds.minY} til ${bounds.maxY} px).`,
    `- Målestokk: ${pixelsPerMeter} px = 1,00 meter (100 mm vegg = ${Math.round(0.1 * pixelsPerMeter)} px, 200 mm yttervegg = ${Math.round(0.2 * pixelsPerMeter)} px).`,
    '- Les av eksakte (x, y)-koordinater direkte fra tallene langs kantene på PNG-bildet.',
    '',
    'OPPDRAG:',
    ...scopeBullets,
    '',
    'EKSAKT ROTASJONSTABELL FOR VEGGMONTERTE SYMBOLER (SVÆRT VIKTIG!):',
    '• GRUPPE A – Stikkontakter & Data (normalAngleDeg = 0: single-socket-concealed, double-socket-concealed, single-socket, double-socket, three-phase-socket, data-rj45):',
    '  - Montert på NORDVEGG (peker NED inn i rommet): rotation = 90',
    '  - Montert på ØSTVEGG (peker VENSTRE inn i rommet): rotation = 180',
    '  - Montert på SØRVEGG (peker OPP inn i rommet): rotation = 270',
    '  - Montert på VESTVEGG (peker HØYRE inn i rommet): rotation = 0',
    '• GRUPPE B – Brytere, Dimmer, Termostat, Panelovn, Vegg-PIR, Skjult Firkant & Sikringsskap (normalAngleDeg = 270: single-switch-concealed, single-switch, double-pole-switch, series-switch, two-way-switch, dimmer, push-switch, thermostat, thermostat-concealed, panel-heater, motion-detector-wall, generic-box-concealed, distribution-board):',
    '  - Montert på NORDVEGG (peker NED inn i rommet): rotation = 180',
    '  - Montert på ØSTVEGG (peker VENSTRE inn i rommet): rotation = 270',
    '  - Montert på SØRVEGG (peker OPP inn i rommet): rotation = 0',
    '  - Montert på VESTVEGG (peker HØYRE inn i rommet): rotation = 90',
    '• Plasser veggmonterte symboler 8–15 px INN i rommet fra vegglinjen – da snapper Installasjonsplan dem automatisk helt presist inn mot riktig side av veggen!',
    '',
    'VIKTIGE TEKNISKE REGLER FOR GYLDIG INSTALLASJONSPLAN-JSON:',
    '1. Se feltet "formatExample" i JSON-filen for eksakt struktur på walls, openings, rooms, symbols, connections og circuitPointers.',
    '2. Bruk KUN gyldige "symbolTypeId" fra listen "symbolCatalog" i denne JSON-filen. Hvis prosjektprompten ber om spesialpunkter uten eget standardsymbol (f.eks. portåpner, elbillader, sentralstøvsuger), bruk "generic-box-concealed" (skjult) eller "generic-box" (åpen) med kort kode i "metadata.customLetter" (f.eks. "P1") og forklaring i "metadata.customLabel".',
    '3. Ikke lever tomme "walls": [] eller "rooms": [] når bygningstegning er valgt – tegn dem inn oppå bakgrunnsbildet!',
    '4. Behold eksisterende "id" på symboler/vegger/rom som du beholder eller bare flytter – da fungerer revisjonssammenligning (Diff) sømløst.',
    '5. Sett "floor.lockArchitecture": true når bygningen (vegger, dører, vinduer, rom) er lagt inn.',
    '6. Skriv en kort, faglig oppsummering av dine valg, kursforslag og eventuelle usikkerheter i underlaget (f.eks. utydelig innredning eller målestokk) i feltet "aiNotes".',
    '7. SVARFORMAT: Returner HELE JSON-objektet i nøyaktig format "installasjonsplan-ai-floor-v1" som gyldig JSON (uten kommentarer inne i JSON-en).',
  ].join('\n');
}

/**
 * Bygger den komplette, lettvekts JSON-pakken (helt uten base64-bilder) for opplasting til valgfri KI.
 */
export function buildAiFloorExchangePackage(params: {
  settings: ProjectSettings;
  revision: Revision;
  floor: FloorPlan;
  customSymbols: CustomSymbol[];
  lockArchitecture: boolean;
  scope: AiTaskScope;
}): AiFloorExchangePackage {
  const { settings, revision, floor, customSymbols, lockArchitecture, scope } = params;
  const ppm = floor.background?.pixelsPerMeter || 80;
  const bounds = computeAiExportBounds(floor);
  const allDefs = getAllSymbols(customSymbols);

  return {
    format: 'installasjonsplan-ai-floor-v1',
    version: 1,
    exportedAt: new Date().toISOString(),
    projectName: settings.projectName || 'Elektroprosjekt',
    revisionLabel: revision.versionLabel,
    floorId: floor.id,
    floorName: floor.name,
    coordinateSystem: {
      units: 'px',
      pixelsPerMeter: ppm,
      originPoint: { ...floor.originPoint },
      bounds,
      note: 'Les (x, y) direkte fra koordinatnettet på vedlagt PNG-bilde. 1 meter = pixelsPerMeter px.',
    },
    taskScope: { ...scope },
    projectAiPrompt: settings.aiPrompt?.trim() || '',
    instructions: buildBaseAiInstructions(floor.name, ppm, bounds, scope),
    symbolCatalog: allDefs.map((d) => ({
      id: d.id,
      name: d.name,
      category: d.category,
      mountType: d.mountType || 'ceiling',
      normalAngleDeg: d.normalAngleDeg,
      defaultHeightCm: d.defaultHeightCm,
    })),
    formatExample: {
      note: 'EKSEMPEL PÅ KORREKT STRUKTUR (ikke kopier disse koordinatene, bruk faktiske koordinater fra bildet!)',
      wall: { id: 'ai-w1', points: [100, 100, 500, 100], thicknessMm: 200 },
      curvedWall: { id: 'ai-w2', points: [500, 100, 500, 400], thicknessMm: 200, curveOffsetMm: 600 },
      opening: { id: 'ai-d1', type: 'door', x: 300, y: 100, rotation: 0, widthMm: 900 },
      openPassage: { id: 'ai-d2', type: 'door', x: 300, y: 260, rotation: 0, widthMm: 1400, noDoor: true },
      room: { id: 'ai-r1', name: 'Kjøkken', description: 'Kjøkken med benk mot nordvegg', x: 100, y: 100, width: 400, height: 300 },
      symbolOnNorthWall: { id: 'ai-s1', symbolTypeId: 'double-socket-concealed', x: 220, y: 112, rotation: 90, metadata: { circuit: 'K1', room: 'Kjøkken', heightCm: 110, notes: 'Over benk' } },
      switchOnSouthWall: { id: 'ai-sw1', symbolTypeId: 'single-switch-concealed', x: 260, y: 388, rotation: 0, metadata: { circuit: 'K2', room: 'Kjøkken', heightCm: 100 } },
      customGenericPoint: { id: 'ai-g1', symbolTypeId: 'generic-box-concealed', x: 140, y: 220, rotation: 90, metadata: { customLetter: 'P1', customLabel: 'Portåpner / spesialpunkt', room: 'Gang' } },
      board: { id: 'ai-board1', symbolTypeId: 'distribution-board', x: 140, y: 388, rotation: 0, metadata: { boardName: 'Hovedfordeling', room: 'Gang' } },
      circuitPointer: { id: 'ai-ptr1', x: 180, y: 150, angleDeg: 180, length: 25, circuit: 'K1', targetBoardId: 'ai-board1' },
      connection: { id: 'ai-c1', fromSymbolId: 'ai-ptr1', toSymbolId: 'ai-s1', installationType: 'concealed', routingStyle: 'curved', circuit: 'K1', cableType: 'IX 3G2,5 i 16mm K-rør' },
    },
    floor: {
      lockArchitecture,
      walls: floor.walls.map((w) => ({
        id: w.id,
        points: [...w.points] as [number, number, number, number],
        thickness: w.thickness,
        thicknessMm: Math.round((w.thickness / ppm) * 1000),
        ...(isCurvedWall(w)
          ? {
              curveOffset: Math.round(w.curveOffset || 0),
              curveOffsetMm: Math.round(((w.curveOffset || 0) / ppm) * 1000),
            }
          : {}),
      })),
      openings: floor.openings.map((o) => ({
        id: o.id,
        type: o.type,
        x: Math.round(o.x),
        y: Math.round(o.y),
        rotation: Math.round(o.rotation),
        width: Math.round(o.width),
        widthMm: Math.round((o.width / ppm) * 1000),
        ...(o.noDoor ? { noDoor: true } : {}),
      })),
      rooms: (floor.rooms || []).map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description || undefined,
        color: r.color,
        x: Math.round(r.x),
        y: Math.round(r.y),
        width: Math.round(r.width),
        height: Math.round(r.height),
        ...(r.points && r.points.length >= 6 ? { points: r.points.map(Math.round) } : {}),
      })),
      symbols: floor.symbols.map((s) => ({
        id: s.id,
        symbolTypeId: s.symbolTypeId,
        x: Math.round(s.x),
        y: Math.round(s.y),
        rotation: Math.round(s.rotation),
        ...(s.scale !== 1 ? { scale: s.scale } : {}),
        metadata: {
          ...(s.metadata.circuit ? { circuit: s.metadata.circuit } : {}),
          ...(s.metadata.boardId ? { boardId: s.metadata.boardId } : {}),
          ...(s.metadata.boardName ? { boardName: s.metadata.boardName } : {}),
          ...(s.metadata.elNumber ? { elNumber: s.metadata.elNumber } : {}),
          ...(s.metadata.room ? { room: s.metadata.room } : {}),
          ...(s.metadata.heightCm !== undefined ? { heightCm: s.metadata.heightCm } : {}),
          ...(s.metadata.changeTag ? { changeTag: s.metadata.changeTag } : {}),
          ...(s.metadata.notes ? { notes: s.metadata.notes } : {}),
          ...(s.metadata.customLetter ? { customLetter: s.metadata.customLetter } : {}),
          ...(s.metadata.customLabel ? { customLabel: s.metadata.customLabel } : {}),
        },
      })),
      connections: floor.connections.map((c) => ({
        id: c.id,
        fromSymbolId: c.fromSymbolId,
        toSymbolId: c.toSymbolId,
        installationType: c.installationType,
        routingStyle: c.routingStyle,
        ...(c.circuit ? { circuit: c.circuit } : {}),
        ...(c.cableType ? { cableType: c.cableType } : {}),
        ...(c.note ? { note: c.note } : {}),
      })),
      circuitPointers: floor.circuitPointers.map((p) => ({
        id: p.id,
        x: Math.round(p.x),
        y: Math.round(p.y),
        angleDeg: Math.round(p.angleDeg),
        length: Math.round(p.length),
        circuit: p.circuit,
        ...(p.targetBoardId ? { targetBoardId: p.targetBoardId } : {}),
        ...(p.note ? { note: p.note } : {}),
      })),
      textNotes: (floor.textNotes || []).map((t) => ({
        id: t.id,
        x: Math.round(t.x),
        y: Math.round(t.y),
        text: t.text,
        fontSize: t.fontSize,
      })),
    },
    aiNotes: '',
  };
}

/**
 * Lager en ferdig, ryddig tekstprompt som brukeren kopierer med 1 klikk og limer rett inn
 * i ChatGPT / Gemini / Claude sammen med de to eksporterte filene.
 */
export function buildCopyableAiPrompt(pkg: AiFloorExchangePackage): string {
  const parts: string[] = [
    `Jeg har lastet opp to filer fra Installasjonsplan for etasjen «${pkg.floorName}» (${pkg.projectName}, ${pkg.revisionLabel}):`,
    `1) Plantegningen som PNG-bilde med påtegnet koordinatnett (X: ${pkg.coordinateSystem.bounds.minX}–${pkg.coordinateSystem.bounds.maxX} px, Y: ${pkg.coordinateSystem.bounds.minY}–${pkg.coordinateSystem.bounds.maxY} px, skala ${pkg.coordinateSystem.pixelsPerMeter} px/m).`,
    `2) Prosjektfilen i formatet «installasjonsplan-ai-floor-v1» (JSON) med gjeldende tegning, grunnprompt og komplett symbolkatalog.`,
    '',
    'Følg instruksene i feltet "instructions" i JSON-filen nøye:',
  ];

  if (pkg.taskScope.drawArchitecture) {
    parts.push(
      '• OBLIGATORISK – TEGN BYGNING OVER BAKGRUNNEN: Tegn inn ekte vektor-vegger ("floor.walls" med thicknessMm 200–250 for yttervegg / 100–120 for innervegg – bruk "curveOffsetMm" for eventuelle buede vegger), dører/vinduer ("floor.openings", med "noDoor": true for åpne passasjer uten dørblad) og navngitte romsoner ("floor.rooms") for hvert rom over bakgrunnsbildet, og sett "lockArchitecture": true. Ikke la "walls" eller "rooms" være tomme!'
    );
  }
  if (pkg.taskScope.placeSocketsBolignorm) {
    parts.push(
      '• Plasser nok skjulte stikkontakter ("double-socket-concealed" / "single-socket-concealed") iht. NEK 400-8-823 Bolignorm og tilpasset innredningen (seng, sofa, TV, og rikelig med stikk over hele kjøkkenbenken + faste kjøkkenpunkter). Følg rotasjonstabellen i "instructions" slik at alle stikk og brytere vender INN i rommet fra veggen!'
    );
  }
  if (pkg.taskScope.placeLightingAndSwitches) {
    parts.push(
      '• Plasser belysning (lamper/downlights tilpasset innredning) og brytere/dimmere ved dører.'
    );
  }
  if (pkg.taskScope.placeHeatingAndSafety) {
    parts.push(
      '• Plasser også varme (varmekabel/termostat/panelovn) og brannvarslere der det passer.'
    );
  } else {
    parts.push(
      '• Hold tegningen ren – fokuser kun på lys, stikkontakter og brytere/dimmere (ikke legg til varmekabel, panelovn eller brannvarsler med mindre det står i prosjektprompten).'
    );
  }
  if (pkg.taskScope.suggestCircuitsAndCables) {
    parts.push(
      '• Foreslå realistisk kursinndeling (uten K0 på sikringsskapet), plasser én kurspeker ved FØRSTE PUNKT på hver kurs (koblet med kabel til første punkt og med targetBoardId mot sikringsskapet – aldri i en klynge ved skapet!), og trekk kabler (halogenfri IX/IFLI) i korteste logiske rekkefølge med tyngste last først. Bryter/dimmer skal KUN mate lys – aldri stikk eller brannvarsler!'
    );
  }

  if (pkg.projectAiPrompt.trim()) {
    parts.push('', 'PROSJEKTSPESIFIKKE KRAV OG ØNSKER:', pkg.projectAiPrompt.trim());
  }

  parts.push(
    '',
    'VIKTIG FOR SVARET:',
    '- Returner HELE den oppdaterte JSON-filen i samme «installasjonsplan-ai-floor-v1»-format (som én gyldig JSON-kodeblokk eller nedlastbar .json-fil) slik at jeg kan åpne den rett tilbake i Installasjonsplan.',
    '- Skriv gjerne en kort oppsummering av dine valg og eventuelle kursforslag i feltet "aiNotes".'
  );

  return parts.join('\n');
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Rendrer aktiv etasje (bakgrunns-PDF + eksisterende vegger, rom og symboler) til et skarpt
 * PNG-bilde med tydelig koordinatnett og aksetall langs alle 4 kanter, tilpasset multimodal KI.
 */
export async function renderAiReferenceGridPng(
  floor: FloorPlan,
  customSymbols: CustomSymbol[]
): Promise<{ dataUrl: string; fileName: string; bounds: AiCoordinateBounds }> {
  const ppm = floor.background?.pixelsPerMeter || 80;
  const bounds = computeAiExportBounds(floor);

  const marginLeft = 72;
  const marginRight = 72;
  const marginTop = 76;
  const marginBottom = 64;

  // Target crisp resolution (max ~2200 px wide so all AI models read text/details cleanly without downscaling loss)
  const maxInnerDim = 1850;
  const scale = Math.min(
    2.0,
    Math.max(0.75, maxInnerDim / Math.max(bounds.widthPx, bounds.heightPx))
  );

  const innerW = Math.round(bounds.widthPx * scale);
  const innerH = Math.round(bounds.heightPx * scale);
  const canvasW = innerW + marginLeft + marginRight;
  const canvasH = innerH + marginTop + marginBottom;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;

  // White sheet background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Header info strip for the AI
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvasW, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(
    `Installasjonsplan KI-koordinatunderlag · ${floor.name} · Skala: ${ppm} px/m · X: ${bounds.minX}..${bounds.maxX} px · Y: ${bounds.minY}..${bounds.maxY} px`,
    16,
    22
  );

  const toCanvasX = (wx: number) => marginLeft + (wx - bounds.minX) * scale;
  const toCanvasY = (wy: number) => marginTop + (wy - bounds.minY) * scale;

  // Clip inner drawing viewport
  ctx.save();
  ctx.beginPath();
  ctx.rect(marginLeft, marginTop, innerW, innerH);
  ctx.clip();

  // 1. Background PDF / floorplan image
  if (floor.background?.dataUrl && floor.background.width > 0 && floor.background.height > 0) {
    const bgImg = await loadImageElement(floor.background.dataUrl);
    if (bgImg) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.65, floor.background.opacity || 0.9);
      ctx.drawImage(
        bgImg,
        toCanvasX(floor.background.x || 0),
        toCanvasY(floor.background.y || 0),
        floor.background.width * scale,
        floor.background.height * scale
      );
      ctx.restore();
    }
  }

  // 2. Existing rooms (subtle fill + name)
  for (const room of floor.rooms || []) {
    const pts = getRoomPolygonPoints(room);
    if (pts.length < 6) continue;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(toCanvasX(pts[0]), toCanvasY(pts[1]));
    for (let i = 2; i < pts.length; i += 2) {
      ctx.lineTo(toCanvasX(pts[i]), toCanvasY(pts[i + 1]));
    }
    ctx.closePath();
    ctx.fillStyle = `${room.color || '#3b82f6'}18`;
    ctx.fill();
    ctx.strokeStyle = room.color || '#3b82f6';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(room.name, toCanvasX(room.x + 8), toCanvasY(room.y + 18));
    ctx.restore();
  }

  // 3. Existing walls (including curved walls)
  for (const w of floor.walls) {
    ctx.save();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(2, w.thickness * scale);
    ctx.lineCap = getWallLineCap(w, floor.walls);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(toCanvasX(w.points[0]), toCanvasY(w.points[1]));
    if (isCurvedWall(w)) {
      const cp = getWallBezierControlPoint(w);
      ctx.quadraticCurveTo(
        toCanvasX(cp.x),
        toCanvasY(cp.y),
        toCanvasX(w.points[2]),
        toCanvasY(w.points[3])
      );
    } else {
      ctx.lineTo(toCanvasX(w.points[2]), toCanvasY(w.points[3]));
    }
    ctx.stroke();
    ctx.restore();
  }

  // 4. Existing symbols (marker + short label so AI sees what is already placed)
  for (const sym of floor.symbols) {
    const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
    const sx = toCanvasX(sym.x);
    const sy = toCanvasY(sym.y);
    ctx.save();
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#1e3a8a';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(
      sym.metadata.boardName || sym.metadata.circuit || def?.shortLabel || sym.symbolTypeId,
      sx + 8,
      sy + 3
    );
    ctx.restore();
  }

  // 5. Coordinate grid lines (aligned nicely to 100 px or 1 meter steps)
  const stepPx = bounds.widthPx > 2000 || bounds.heightPx > 2000 ? 200 : 100;
  const minorStepPx = stepPx / 2;

  ctx.save();
  // Minor dashed lines
  ctx.strokeStyle = 'rgba(37, 99, 235, 0.14)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  for (let wx = Math.ceil(bounds.minX / minorStepPx) * minorStepPx; wx <= bounds.maxX; wx += minorStepPx) {
    if (wx % stepPx === 0) continue;
    const cx = toCanvasX(wx);
    ctx.beginPath();
    ctx.moveTo(cx, marginTop);
    ctx.lineTo(cx, marginTop + innerH);
    ctx.stroke();
  }
  for (let wy = Math.ceil(bounds.minY / minorStepPx) * minorStepPx; wy <= bounds.maxY; wy += minorStepPx) {
    if (wy % stepPx === 0) continue;
    const cy = toCanvasY(wy);
    ctx.beginPath();
    ctx.moveTo(marginLeft, cy);
    ctx.lineTo(marginLeft + innerW, cy);
    ctx.stroke();
  }

  // Major solid grid lines
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(37, 99, 235, 0.34)';
  ctx.lineWidth = 1.1;
  for (let wx = Math.ceil(bounds.minX / stepPx) * stepPx; wx <= bounds.maxX; wx += stepPx) {
    const cx = toCanvasX(wx);
    ctx.beginPath();
    ctx.moveTo(cx, marginTop);
    ctx.lineTo(cx, marginTop + innerH);
    ctx.stroke();
  }
  for (let wy = Math.ceil(bounds.minY / stepPx) * stepPx; wy <= bounds.maxY; wy += stepPx) {
    const cy = toCanvasY(wy);
    ctx.beginPath();
    ctx.moveTo(marginLeft, cy);
    ctx.lineTo(marginLeft + innerW, cy);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore(); // end inner clip

  // Outer frame border
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(marginLeft, marginTop, innerW, innerH);

  // Coordinate ruler labels on all 4 edges (px + meters)
  ctx.fillStyle = '#1e3a8a';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';

  for (let wx = Math.ceil(bounds.minX / stepPx) * stepPx; wx <= bounds.maxX; wx += stepPx) {
    const cx = toCanvasX(wx);
    const label = String(wx);
    // Top edge
    ctx.fillText(label, cx, marginTop - 10);
    ctx.fillRect(cx - 0.5, marginTop - 5, 1, 5);
    // Bottom edge
    ctx.fillText(label, cx, marginTop + innerH + 18);
    ctx.fillRect(cx - 0.5, marginTop + innerH, 1, 5);
  }

  ctx.textAlign = 'right';
  for (let wy = Math.ceil(bounds.minY / stepPx) * stepPx; wy <= bounds.maxY; wy += stepPx) {
    const cy = toCanvasY(wy);
    const label = String(wy);
    // Left edge
    ctx.fillText(label, marginLeft - 10, cy + 4);
    ctx.fillRect(marginLeft - 5, cy - 0.5, 5, 1);
  }

  ctx.textAlign = 'left';
  for (let wy = Math.ceil(bounds.minY / stepPx) * stepPx; wy <= bounds.maxY; wy += stepPx) {
    const cy = toCanvasY(wy);
    const label = String(wy);
    // Right edge
    ctx.fillText(label, marginLeft + innerW + 10, cy + 4);
    ctx.fillRect(marginLeft + innerW, cy - 0.5, 5, 1);
  }

  // Axis legend bottom left
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = '11px sans-serif';
  ctx.fillText(
    `Aksetall er eksakte verdenskoordinater i piksler (px). Rutenettsteg: ${stepPx} px (${(
      stepPx / ppm
    )
      .toFixed(2)
      .replace('.', ',')} m).`,
    marginLeft,
    canvasH - 14
  );

  const fileName = `plantegning-ki-rutenett-${safeSlug(floor.name)}.png`;
  return {
    dataUrl: canvas.toDataURL('image/png'),
    fileName,
    bounds,
  };
}

export function triggerFileDownload(dataUrlOrBlobUrl: string, fileName: string, revoke = false) {
  const link = document.createElement('a');
  link.href = dataUrlOrBlobUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (revoke) {
    window.setTimeout(() => URL.revokeObjectURL(dataUrlOrBlobUrl), 1000);
  }
}

export function downloadAiExchangeJson(pkg: AiFloorExchangePackage): string {
  const fileName = `installasjonsplan-ki-${safeSlug(pkg.projectName)}-${safeSlug(
    pkg.floorName
  )}.json`;
  const jsonText = JSON.stringify(pkg, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  triggerFileDownload(url, fileName, true);
  return fileName;
}

// ============================================================================
// SIKKER KI-IMPORT, PARSING, VALIDERING OG AUTOMATISK OPPRYDDING
// ============================================================================

const SYMBOL_ID_ALIASES: Record<string, string> = {
  // Common AI typos / snake_case / Norwegian names -> canonical ElektroPlan symbolTypeId
  single_socket: 'single-socket',
  enkel_stikk: 'single-socket',
  'enkel-stikk': 'single-socket',
  stikkontakt: 'double-socket',
  socket: 'double-socket',
  double_socket: 'double-socket',
  dobbel_stikk: 'double-socket',
  'dobbel-stikk': 'double-socket',
  double_socket_surface: 'double-socket-surface',
  single_socket_surface: 'single-socket-surface',
  three_phase_socket: 'three-phase-socket',
  '3-fas': 'three-phase-socket',
  komfyrstikk: 'three-phase-socket',
  ceiling_light: 'ceiling-light',
  taklampe: 'ceiling-light',
  lampepunkt: 'ceiling-light',
  light: 'ceiling-light',
  downlights: 'downlight',
  spot: 'downlight',
  single_switch: 'single-switch',
  bryter: 'single-switch',
  switch: 'single-switch',
  double_switch: 'double-switch',
  two_pole_switch: 'two-pole-switch',
  series_switch: 'series-switch',
  changeover_switch: 'changeover-switch',
  distribution_board: 'distribution-board',
  sikringsskap: 'distribution-board',
  fordeling: 'distribution-board',
  smoke_detector: 'smoke-detector',
  brannvarsler: 'smoke-detector',
  roykdetektor: 'smoke-detector',
  røykdetektor: 'smoke-detector',
  motion_detector: 'motion-detector',
  bevegelsesdetektor: 'motion-detector',
  pir: 'motion-detector',
  motion_detector_wall: 'motion-detector-wall',
  thermostat_concealed: 'thermostat-concealed',
  panel_heater: 'panel-heater',
  panelovn: 'panel-heater',
  heating_cable: 'heating-cable',
  varmekabel: 'heating-cable',
  data_rj45: 'data-rj45',
  datapunkt: 'data-rj45',
  rj45: 'data-rj45',
  generic_box: 'generic-box',
  generic_box_concealed: 'generic-box-concealed',
  firkantsymbol: 'generic-box',
};

/**
 * Henter ut JSON trygt selv om KI la ved forklarende tekst eller ```json ... ``` rundt svaret.
 */
function extractJsonObjectFromText(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Ingen tekst eller JSON-fil funnet. Lim inn KI-svaret eller last opp en .json-fil.');
  }

  // 1. Direct JSON parse
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try extracting fenced block or outer braces
  }

  // 2. Markdown ```json ... ``` block
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      const parsed = JSON.parse(fenceMatch[1].trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Fall through to brace scanning
    }
  }

  // 3. Outer { ... } scan
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch (err) {
      throw new Error(
        `Fant JSON-lignende tekst, men den har syntaksfeil: ${
          err instanceof Error ? err.message : 'ugyldig JSON'
        }. Be KI-en returnere ren, gyldig JSON uten kommentarer.`
      );
    }
  }

  throw new Error(
    'Fant ikke noe gyldig JSON-objekt i teksten. Be KI-en returnere svaret som gyldig JSON i formatet «installasjonsplan-ai-floor-v1».'
  );
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(',', '.').replace(/[^0-9.\-+]/g, '');
    const n = parseFloat(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Retter nesten-rette vegger (innen ±4°) til nøyaktig 0°/45°/90° og slår sammen nære endepunkter (< 12 px).
 */
function cleanAndSnapWalls(rawWalls: Wall[]): { walls: Wall[]; straightenedCount: number } {
  let straightenedCount = 0;

  // Step 1: snap near-0/45/90 straight walls (never alter intentionally curved walls!)
  const snapped = rawWalls.map((w) => {
    const [x1, y1, x2, y2] = w.points;
    if (isCurvedWall(w)) {
      return {
        ...w,
        points: [
          Math.round(x1),
          Math.round(y1),
          Math.round(x2),
          Math.round(y2),
        ] as [number, number, number, number],
      };
    }
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 6) return w;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const nearest45 = Math.round(deg / 45) * 45;
    if (Math.abs(deg - nearest45) > 0.2 && Math.abs(deg - nearest45) <= 4) {
      const rad = (nearest45 * Math.PI) / 180;
      straightenedCount += 1;
      return {
        ...w,
        points: [
          Math.round(x1),
          Math.round(y1),
          Math.round(x1 + Math.cos(rad) * len),
          Math.round(y1 + Math.sin(rad) * len),
        ] as [number, number, number, number],
      };
    }
    return {
      ...w,
      points: [
        Math.round(x1),
        Math.round(y1),
        Math.round(x2),
        Math.round(y2),
      ] as [number, number, number, number],
    };
  });

  // Step 2: weld very close wall endpoints (< 12 px) so corners close neatly
  const weldRadius = 12;
  const anchors: Array<{ x: number; y: number }> = [];
  const snapEndpoint = (x: number, y: number): [number, number] => {
    for (const a of anchors) {
      if (Math.hypot(a.x - x, a.y - y) <= weldRadius) {
        return [a.x, a.y];
      }
    }
    anchors.push({ x, y });
    return [x, y];
  };

  const welded = snapped.map((w) => {
    const [ax1, ay1] = snapEndpoint(w.points[0], w.points[1]);
    const [ax2, ay2] = snapEndpoint(w.points[2], w.points[3]);
    return {
      ...w,
      points: [ax1, ay1, ax2, ay2] as [number, number, number, number],
    };
  });

  return { walls: welded, straightenedCount };
}

/**
 * Parser, validerer, reparerer og rydder opp et KI-svar (`elektroplan-ai-floor-v1`)
 * trygt mot aktiv etasje – og bevarer 100 % av bakgrunns-PDF, bilder, sjekklister og sluttkontroll!
 */
export function parseAndValidateAiFloorImport(params: {
  rawText: string;
  currentFloor: FloorPlan;
  customSymbols: CustomSymbol[];
  checklistSteps: ChecklistStep[];
  autoSnapAndClean?: boolean;
}): AiImportPreviewResult {
  const {
    rawText,
    currentFloor,
    customSymbols,
    checklistSteps,
    autoSnapAndClean = true,
  } = params;

  const root = extractJsonObjectFromText(rawText);
  const floorObj = (
    root.floor && typeof root.floor === 'object' && !Array.isArray(root.floor)
      ? root.floor
      : root
  ) as Record<string, unknown>;

  const hasAnyKnownField =
    Array.isArray(floorObj.walls) ||
    Array.isArray(floorObj.openings) ||
    Array.isArray(floorObj.rooms) ||
    Array.isArray(floorObj.symbols) ||
    Array.isArray(floorObj.connections) ||
    Array.isArray(floorObj.circuitPointers) ||
    Array.isArray(floorObj.textNotes);

  if (!hasAnyKnownField) {
    throw new Error(
      'JSON-filen inneholder ingen kjente tegningslag (walls, openings, rooms, symbols, connections eller circuitPointers).'
    );
  }

  const ppm = currentFloor.background?.pixelsPerMeter || 80;
  const warnings: string[] = [];
  let skippedItems = 0;

  if (
    typeof root.floorId === 'string' &&
    root.floorId &&
    root.floorId !== currentFloor.id
  ) {
    const srcName = typeof root.floorName === 'string' ? root.floorName : root.floorId;
    warnings.push(
      `KI-filen ble opprinnelig laget for «${srcName}», men importeres nå inn i aktiv etasje «${currentFloor.name}».`
    );
  }

  const allDefs = getAllSymbols(customSymbols);
  const validSymbolIds = new Set(allDefs.map((d) => d.id));
  const resolveSymbolTypeId = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    const clean = raw.trim();
    if (validSymbolIds.has(clean)) return clean;
    const lower = clean.toLowerCase();
    if (validSymbolIds.has(lower)) return lower;
    const alias = SYMBOL_ID_ALIASES[lower];
    if (alias && validSymbolIds.has(alias)) return alias;
    return null;
  };

  // 1. WALLS (preserve current walls if AI omitted walls array)
  let walls: Wall[] = currentFloor.walls.map((w) => ({
    ...w,
    points: [...w.points] as [number, number, number, number],
  }));
  let straightenedWalls = 0;
  const usedWallIds = new Set<string>();

  if (Array.isArray(floorObj.walls)) {
    const parsedWalls: Wall[] = [];
    for (const item of floorObj.walls) {
      if (!item || typeof item !== 'object') {
        skippedItems += 1;
        continue;
      }
      const rec = item as Record<string, unknown>;
      const pts = rec.points;
      if (!Array.isArray(pts) || pts.length < 4) {
        skippedItems += 1;
        continue;
      }
      const x1 = toFiniteNumber(pts[0]);
      const y1 = toFiniteNumber(pts[1]);
      const x2 = toFiniteNumber(pts[2]);
      const y2 = toFiniteNumber(pts[3]);
      if (x1 === null || y1 === null || x2 === null || y2 === null) {
        skippedItems += 1;
        continue;
      }
      if (Math.hypot(x2 - x1, y2 - y1) < 6) {
        skippedItems += 1;
        continue;
      }

      const rawThickPx = toFiniteNumber(rec.thickness);
      const rawThickMm = toFiniteNumber(rec.thicknessMm);
      const thickness =
        rawThickPx !== null && rawThickPx >= 3 && rawThickPx <= 50
          ? Math.round(rawThickPx)
          : rawThickMm !== null && rawThickMm >= 40 && rawThickMm <= 600
          ? Math.max(3, Math.min(40, Math.round((rawThickMm / 1000) * ppm)))
          : 8;

      const rawCurvePx = toFiniteNumber(rec.curveOffset);
      const rawCurveMm = toFiniteNumber(rec.curveOffsetMm);
      const wallChordLen = Math.hypot(x2 - x1, y2 - y1);
      const maxCurve = Math.max(120, wallChordLen * 0.85);
      let curveOffset: number | undefined;
      if (rawCurvePx !== null && Math.abs(rawCurvePx) >= 2) {
        curveOffset = Math.round(Math.max(-maxCurve, Math.min(maxCurve, rawCurvePx)));
      } else if (rawCurveMm !== null && Math.abs(rawCurveMm) >= 20) {
        const pxVal = (rawCurveMm / 1000) * ppm;
        curveOffset = Math.round(Math.max(-maxCurve, Math.min(maxCurve, pxVal)));
      }

      let id =
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : generateId('wall');
      if (usedWallIds.has(id)) id = generateId('wall');
      usedWallIds.add(id);

      parsedWalls.push({
        id,
        points: [x1, y1, x2, y2],
        thickness,
        ...(curveOffset ? { curveOffset } : {}),
      });
    }
    if (autoSnapAndClean && parsedWalls.length > 0) {
      const cleaned = cleanAndSnapWalls(parsedWalls);
      walls = cleaned.walls;
      straightenedWalls = cleaned.straightenedCount;
    } else {
      walls = parsedWalls;
    }
  }

  // 2. OPENINGS (doors & windows)
  let openings: Opening[] = currentFloor.openings.map((o) => ({ ...o }));
  let snappedOpenings = 0;
  const usedOpeningIds = new Set<string>();

  if (Array.isArray(floorObj.openings)) {
    const parsedOpenings: Opening[] = [];
    for (const item of floorObj.openings) {
      if (!item || typeof item !== 'object') {
        skippedItems += 1;
        continue;
      }
      const rec = item as Record<string, unknown>;
      const rawType = String(rec.type || '').toLowerCase();
      const type: 'door' | 'window' =
        rawType === 'window' || rawType === 'vindu' ? 'window' : 'door';
      let x = toFiniteNumber(rec.x);
      let y = toFiniteNumber(rec.y);
      if (x === null || y === null) {
        skippedItems += 1;
        continue;
      }
      let rotation = toFiniteNumber(rec.rotation) ?? 0;
      const rawW = toFiniteNumber(rec.width);
      const rawWMm = toFiniteNumber(rec.widthMm);
      const width =
        rawW !== null && rawW >= 20 && rawW <= 500
          ? Math.round(rawW)
          : rawWMm !== null && rawWMm >= 300 && rawWMm <= 5000
          ? Math.round((rawWMm / 1000) * ppm)
          : Math.round((type === 'door' ? 0.9 : 1.2) * ppm);

      if (autoSnapAndClean && walls.length > 0) {
        const proj = projectPointOntoNearestWall(x, y, walls, 40);
        if (proj) {
          x = Math.round(proj.projX);
          y = Math.round(proj.projY);
          rotation = Math.round(proj.wallAngleDeg);
          snappedOpenings += 1;
        }
      }

      let id =
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : generateId('open');
      if (usedOpeningIds.has(id)) id = generateId('open');
      usedOpeningIds.add(id);

      const noDoor = type === 'door' && rec.noDoor === true ? true : undefined;

      parsedOpenings.push({
        id,
        type,
        x: Math.round(x),
        y: Math.round(y),
        rotation: ((Math.round(rotation) % 360) + 360) % 360,
        width,
        ...(noDoor ? { noDoor } : {}),
      });
    }
    openings = parsedOpenings;
  }

  // 3. ROOMS (supports both rectangular and polygon/L-shaped rooms!)
  let rooms: RoomZone[] = (currentFloor.rooms || []).map((r) => ({
    ...r,
    points: r.points ? [...r.points] : undefined,
  }));
  const usedRoomIds = new Set<string>();

  if (Array.isArray(floorObj.rooms)) {
    const parsedRooms: RoomZone[] = [];
    floorObj.rooms.forEach((item, idx) => {
      if (!item || typeof item !== 'object') {
        skippedItems += 1;
        return;
      }
      const rec = item as Record<string, unknown>;
      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim()
          : `Rom ${idx + 1}`;
      const description =
        typeof rec.description === 'string' ? rec.description.trim() : undefined;
      const color =
        typeof rec.color === 'string' && /^#[0-9a-f]{6}$/i.test(rec.color.trim())
          ? rec.color.trim()
          : ROOM_COLORS[idx % ROOM_COLORS.length];

      let id =
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : generateId('room');
      if (usedRoomIds.has(id)) id = generateId('room');
      usedRoomIds.add(id);

      // Polygon points?
      if (Array.isArray(rec.points) && rec.points.length >= 6) {
        const nums = rec.points
          .map(toFiniteNumber)
          .filter((n): n is number => n !== null);
        if (nums.length >= 6 && nums.length % 2 === 0) {
          const b = computePointsBounds(nums);
          if (b.width >= 15 && b.height >= 15) {
            parsedRooms.push({
              id,
              name,
              description,
              color,
              x: Math.round(b.x),
              y: Math.round(b.y),
              width: Math.round(b.width),
              height: Math.round(b.height),
              points: nums.map(Math.round),
            });
            return;
          }
        }
      }

      const x = toFiniteNumber(rec.x);
      const y = toFiniteNumber(rec.y);
      const width = toFiniteNumber(rec.width);
      const height = toFiniteNumber(rec.height);
      if (
        x === null ||
        y === null ||
        width === null ||
        height === null ||
        width < 15 ||
        height < 15
      ) {
        skippedItems += 1;
        return;
      }

      parsedRooms.push({
        id,
        name,
        description,
        color,
        x: Math.round(x),
        y: Math.round(y),
        width: Math.round(width),
        height: Math.round(height),
      });
    });
    rooms = parsedRooms;
  }

  // 4. SYMBOLS (preserve existing photos, checklist & inspection when IDs match!)
  const existingSymbolsById = new Map(currentFloor.symbols.map((s) => [s.id, s]));
  let symbols: PlacedSymbol[] = currentFloor.symbols.map((s) => ({ ...s }));
  let snappedSymbols = 0;
  let preservedExistingSymbols = 0;
  const usedSymbolIds = new Set<string>();
  const oldToNewIdMap = new Map<string, string>();

  if (Array.isArray(floorObj.symbols)) {
    const parsedSymbols: PlacedSymbol[] = [];
    for (const item of floorObj.symbols) {
      if (!item || typeof item !== 'object') {
        skippedItems += 1;
        continue;
      }
      const rec = item as Record<string, unknown>;
      const symTypeId = resolveSymbolTypeId(rec.symbolTypeId);
      if (!symTypeId) {
        skippedItems += 1;
        warnings.push(
          `Hoppet over ukjent symboltype «${String(rec.symbolTypeId || '?')}».`
        );
        continue;
      }
      let x = toFiniteNumber(rec.x);
      let y = toFiniteNumber(rec.y);
      if (x === null || y === null) {
        skippedItems += 1;
        continue;
      }

      const def = findSymbolDefinition(symTypeId, customSymbols);
      let rotation = toFiniteNumber(rec.rotation) ?? 0;
      const scale = Math.max(0.5, Math.min(2.5, toFiniteNumber(rec.scale) ?? 1));

      if (autoSnapAndClean && walls.length > 0 && def?.mountType && def.mountType !== 'ceiling') {
        // If AI placed the symbol almost dead-on the wall centerline, bias it slightly toward the nearest room center
        // so snapSymbolToWall automatically faces the symbol INTO the room!
        let snapInputX = x;
        let snapInputY = y;
        const rawProj = projectPointOntoNearestWall(x, y, walls, 56);
        if (rawProj && rawProj.dist < 6 && rooms.length > 0) {
          let bestRoom: RoomZone | null = null;
          let bestRoomDist = Infinity;
          for (const rm of rooms) {
            const rcx = rm.x + rm.width / 2;
            const rcy = rm.y + rm.height / 2;
            const d = Math.hypot(rcx - x, rcy - y);
            if (d < bestRoomDist) {
              bestRoomDist = d;
              bestRoom = rm;
            }
          }
          if (bestRoom) {
            const rcx = bestRoom.x + bestRoom.width / 2;
            const rcy = bestRoom.y + bestRoom.height / 2;
            const vx = rcx - x;
            const vy = rcy - y;
            const vLen = Math.hypot(vx, vy) || 1;
            snapInputX = x + (vx / vLen) * 10;
            snapInputY = y + (vy / vLen) * 10;
          }
        }
        const snapRes = snapSymbolToWall(snapInputX, snapInputY, walls, def, { maxDist: 56 });
        if (snapRes.snapped) {
          x = snapRes.x;
          y = snapRes.y;
          rotation = snapRes.rotation;
          snappedSymbols += 1;
        }
      }

      const rawId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
      let id = rawId || generateId('sym');
      if (usedSymbolIds.has(id)) {
        id = generateId('sym');
      }
      usedSymbolIds.add(id);
      if (rawId) oldToNewIdMap.set(rawId, id);

      const prevSym = existingSymbolsById.get(id);
      if (prevSym) preservedExistingSymbols += 1;

      const metaRec =
        rec.metadata && typeof rec.metadata === 'object'
          ? (rec.metadata as Record<string, unknown>)
          : {};

      const heightNum = toFiniteNumber(metaRec.heightCm);
      const explicitRoom =
        typeof metaRec.room === 'string' ? metaRec.room.trim() : '';

      const baseChecklist: PlacedSymbol['checklist'] = prevSym
        ? Object.fromEntries(
            Object.entries(prevSym.checklist).map(([k, v]) => [k, { ...v }])
          )
        : Object.fromEntries(
            checklistSteps.map((st) => [st.id, { completed: false }])
          );

      const candidateSymbol: PlacedSymbol = {
        id,
        symbolTypeId: symTypeId,
        x: Math.round(x),
        y: Math.round(y),
        rotation: ((Math.round(rotation) % 360) + 360) % 360,
        scale,
        metadata: {
          ...(prevSym?.metadata || {}),
          circuit:
            symTypeId === 'distribution-board'
              ? ''
              : typeof metaRec.circuit === 'string'
              ? metaRec.circuit.trim()
              : prevSym?.metadata.circuit || '',
          boardId:
            typeof metaRec.boardId === 'string'
              ? metaRec.boardId.trim() || null
              : metaRec.boardId === null
              ? null
              : prevSym?.metadata.boardId,
          boardName:
            typeof metaRec.boardName === 'string'
              ? metaRec.boardName.trim()
              : prevSym?.metadata.boardName,
          elNumber:
            typeof metaRec.elNumber === 'string'
              ? metaRec.elNumber.trim()
              : prevSym?.metadata.elNumber || '',
          room: explicitRoom,
          heightCm:
            heightNum !== null
              ? Math.round(heightNum)
              : prevSym?.metadata.heightCm ?? def?.defaultHeightCm,
          changeTag:
            typeof metaRec.changeTag === 'string'
              ? metaRec.changeTag.trim()
              : prevSym?.metadata.changeTag,
          notes:
            typeof metaRec.notes === 'string'
              ? metaRec.notes.trim()
              : prevSym?.metadata.notes,
          customLetter:
            typeof metaRec.customLetter === 'string'
              ? metaRec.customLetter.trim().toUpperCase().slice(0, 3)
              : prevSym?.metadata.customLetter,
          customLabel:
            typeof metaRec.customLabel === 'string'
              ? metaRec.customLabel.trim()
              : prevSym?.metadata.customLabel,
          dimensionsMm:
            symTypeId === 'distribution-board'
              ? prevSym?.metadata.dimensionsMm ||
                def?.defaultDimensionsMm || {
                  widthMm: 600,
                  depthMm: 220,
                  heightMm: 1000,
                }
              : prevSym?.metadata.dimensionsMm,
        },
        inspection: prevSym ? { ...prevSym.inspection } : { status: 'pending' },
        checklist: baseChecklist,
        photos: prevSym?.photos ? prevSym.photos.map((p) => ({ ...p })) : undefined,
      };

      // Auto-assign room name from room zones if empty or auto-clean is enabled
      if (rooms.length > 0 && (!candidateSymbol.metadata.room || autoSnapAndClean)) {
        const matchedRoom = findRoomForSymbol(rooms, candidateSymbol, def);
        if (matchedRoom) {
          candidateSymbol.metadata.room = matchedRoom.name;
        }
      }

      parsedSymbols.push(candidateSymbol);
    }
    symbols = parsedSymbols;
  }

  const validBoardIds = new Set(
    symbols.filter((s) => s.symbolTypeId === 'distribution-board').map((s) => s.id)
  );

  // 5. CIRCUIT POINTERS
  let circuitPointers: CircuitPointer[] = currentFloor.circuitPointers.map((p) => ({
    ...p,
  }));
  const usedPointerIds = new Set<string>();

  if (Array.isArray(floorObj.circuitPointers)) {
    const parsedPointers: CircuitPointer[] = [];
    for (const item of floorObj.circuitPointers) {
      if (!item || typeof item !== 'object') {
        skippedItems += 1;
        continue;
      }
      const rec = item as Record<string, unknown>;
      const x = toFiniteNumber(rec.x);
      const y = toFiniteNumber(rec.y);
      if (x === null || y === null) {
        skippedItems += 1;
        continue;
      }
      const rawId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
      let id = rawId || generateId('cptr');
      if (usedPointerIds.has(id)) id = generateId('cptr');
      usedPointerIds.add(id);
      if (rawId) oldToNewIdMap.set(rawId, id);

      const rawTarget =
        typeof rec.targetBoardId === 'string'
          ? oldToNewIdMap.get(rec.targetBoardId.trim()) || rec.targetBoardId.trim()
          : null;
      const targetBoardId = rawTarget && validBoardIds.has(rawTarget) ? rawTarget : null;

      parsedPointers.push({
        id,
        x: Math.round(x),
        y: Math.round(y),
        angleDeg: ((Math.round(toFiniteNumber(rec.angleDeg) ?? 135) % 360) + 360) % 360,
        length: Math.max(15, Math.min(200, Math.round(toFiniteNumber(rec.length) ?? 25))),
        circuit:
          typeof rec.circuit === 'string' && rec.circuit.trim()
            ? rec.circuit.trim()
            : 'K1',
        targetBoardId,
        note: typeof rec.note === 'string' ? rec.note.trim() : undefined,
      });
    }
    circuitPointers = parsedPointers;
  }

  // 6. CONNECTIONS (only keep connections whose both endpoints exist!)
  const validEndpointIds = new Set<string>([
    ...symbols.map((s) => s.id),
    ...circuitPointers.map((p) => p.id),
    ...currentFloor.risers.map((r) => r.id),
  ]);

  let connections: Connection[] = currentFloor.connections.filter(
    (c) => validEndpointIds.has(c.fromSymbolId) && validEndpointIds.has(c.toSymbolId)
  );
  const usedConnIds = new Set<string>();

  if (Array.isArray(floorObj.connections)) {
    const parsedConns: Connection[] = [];
    for (const item of floorObj.connections) {
      if (!item || typeof item !== 'object') {
        skippedItems += 1;
        continue;
      }
      const rec = item as Record<string, unknown>;
      const rawFrom = typeof rec.fromSymbolId === 'string' ? rec.fromSymbolId.trim() : '';
      const rawTo = typeof rec.toSymbolId === 'string' ? rec.toSymbolId.trim() : '';
      const fromId = oldToNewIdMap.get(rawFrom) || rawFrom;
      const toId = oldToNewIdMap.get(rawTo) || rawTo;
      if (!fromId || !toId || fromId === toId || !validEndpointIds.has(fromId) || !validEndpointIds.has(toId)) {
        skippedItems += 1;
        continue;
      }

      let id =
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : generateId('conn');
      if (usedConnIds.has(id)) id = generateId('conn');
      usedConnIds.add(id);

      const instType =
        rec.installationType === 'surface' ? 'surface' : 'concealed';
      const routing =
        rec.routingStyle === 'orthogonal'
          ? 'orthogonal'
          : rec.routingStyle === 'curved'
          ? 'curved'
          : instType === 'surface'
          ? 'orthogonal'
          : 'curved';

      parsedConns.push({
        id,
        fromSymbolId: fromId,
        toSymbolId: toId,
        installationType: instType,
        routingStyle: routing,
        circuit: typeof rec.circuit === 'string' ? rec.circuit.trim() : '',
        cableType:
          typeof rec.cableType === 'string' && rec.cableType.trim()
            ? rec.cableType.trim()
            : instType === 'concealed'
            ? 'IX 3G2,5 i 16mm K-rør'
            : 'IFLI 3G2,5',
        note: typeof rec.note === 'string' ? rec.note.trim() : undefined,
        showLabel: false,
      });
    }
    connections = parsedConns;
  }

  // 7. TEXT NOTES
  let textNotes: TextNote[] = (currentFloor.textNotes || []).map((t) => ({ ...t }));
  const usedNoteIds = new Set<string>();
  if (Array.isArray(floorObj.textNotes)) {
    const parsedNotes: TextNote[] = [];
    for (const item of floorObj.textNotes) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const x = toFiniteNumber(rec.x);
      const y = toFiniteNumber(rec.y);
      const text = typeof rec.text === 'string' ? rec.text.trim() : '';
      if (x === null || y === null || !text) continue;
      let id =
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : generateId('note');
      if (usedNoteIds.has(id)) id = generateId('note');
      usedNoteIds.add(id);
      parsedNotes.push({
        id,
        x: Math.round(x),
        y: Math.round(y),
        text,
        fontSize: Math.max(10, Math.min(36, Math.round(toFiniteNumber(rec.fontSize) ?? 14))),
        color: '#0f172a',
        background: 'white',
      });
    }
    textNotes = parsedNotes;
  }

  // Lock architecture if AI requested it (or if AI added/updated walls/rooms)
  const lockArchitecture =
    typeof floorObj.lockArchitecture === 'boolean'
      ? floorObj.lockArchitecture
      : Array.isArray(floorObj.walls) || Array.isArray(floorObj.rooms);

  const aiNotes =
    typeof root.aiNotes === 'string'
      ? root.aiNotes.trim()
      : typeof floorObj.aiNotes === 'string'
      ? floorObj.aiNotes.trim()
      : '';

  // Build final merged floor preserving background PDF, originPoint, risers, titleBlock, legend & printFrame!
  const mergedFloor: FloorPlan = {
    ...currentFloor,
    walls,
    openings,
    rooms,
    symbols,
    connections,
    circuitPointers,
    textNotes,
  };

  // Run Bolignorm socket evaluation on the previewed floor
  const normChecks = evaluateFloorSocketNorms(mergedFloor, ppm, customSymbols);
  const knownChecks = normChecks.filter((c) => c.status !== 'unknown');
  const okRooms = knownChecks.filter((c) => c.status === 'ok').length;
  const missingRooms = knownChecks.filter((c) => c.status === 'missing').length;

  // Actionable quality checks so user immediately sees if the AI skipped walls, rooms, circuits, or made wiring mistakes!
  const symbolById = new Map(symbols.map((s) => [s.id, s]));
  const isSwitchSymbol = (sym: PlacedSymbol | undefined): boolean => {
    if (!sym) return false;
    if (
      sym.symbolTypeId.includes('switch') ||
      sym.symbolTypeId.includes('dimmer')
    ) {
      return true;
    }
    const d = findSymbolDefinition(sym.symbolTypeId, customSymbols);
    const cat = (d?.category || '').toLowerCase();
    return cat.includes('bryter') || cat.includes('dimmer');
  };
  const isSocketOrSmokeSymbol = (sym: PlacedSymbol | undefined): boolean => {
    if (!sym) return false;
    if (
      sym.symbolTypeId === 'smoke-detector' ||
      sym.symbolTypeId.includes('socket')
    ) {
      return true;
    }
    const d = findSymbolDefinition(sym.symbolTypeId, customSymbols);
    const cat = (d?.category || '').toLowerCase();
    return cat.includes('stikk') || cat.includes('brann');
  };

  let invalidSwitchConnections = 0;
  for (const conn of connections) {
    const a = symbolById.get(conn.fromSymbolId);
    const b = symbolById.get(conn.toSymbolId);
    if (
      (isSwitchSymbol(a) && isSocketOrSmokeSymbol(b)) ||
      (isSwitchSymbol(b) && isSocketOrSmokeSymbol(a))
    ) {
      invalidSwitchConnections += 1;
    }
  }

  const connectedEndpointIds = new Set<string>();
  for (const conn of connections) {
    connectedEndpointIds.add(conn.fromSymbolId);
    connectedEndpointIds.add(conn.toSymbolId);
  }
  const unconnectedPointers = circuitPointers.filter(
    (p) => !connectedEndpointIds.has(p.id)
  ).length;

  let clusteredPointers = false;
  if (circuitPointers.length >= 4) {
    let closeNeighbors = 0;
    for (let i = 0; i < circuitPointers.length; i++) {
      let minDist = Infinity;
      for (let j = 0; j < circuitPointers.length; j++) {
        if (i === j) continue;
        const d = Math.hypot(
          circuitPointers[i].x - circuitPointers[j].x,
          circuitPointers[i].y - circuitPointers[j].y
        );
        if (d < minDist) minDist = d;
      }
      if (minDist < 42) closeNeighbors += 1;
    }
    if (closeNeighbors >= Math.ceil(circuitPointers.length * 0.6)) {
      clusteredPointers = true;
    }
  }

  if (walls.length === 0) {
    warnings.push(
      'KI-svaret inneholder 0 vegger! Uten vektor-vegger kan ikke Installasjonsplan rotere/snappe veggmonterte stikk og brytere automatisk. Bruk «Kopier oppfølgingsprompt» under for å be KI tegne veggene over bakgrunnsbildet.'
    );
  }
  if (rooms.length === 0) {
    warnings.push(
      'KI-svaret inneholder 0 romsoner! Uten romsoner får ikke varmekabler areal, Bolignorm-sjekken kan ikke kjøre og kurslisten viser «Uten rom».'
    );
  }
  if (invalidSwitchConnections > 0) {
    warnings.push(
      `Kabelvarsel: ${invalidSwitchConnections} kabelstrekk kobler bryter/dimmer mot stikkontakt eller brannvarsler (brytere skal kun mate belysning).`
    );
  }
  if (clusteredPointers) {
    warnings.push(
      `Kurspekere: ${circuitPointers.length} kurspekere ligger samlet i en klynge. Hver kurspeker skal plasseres ved første punkt på kursen sin og kobles med kabel.`
    );
  } else if (unconnectedPointers > 0) {
    warnings.push(
      `Kurspekere: ${unconnectedPointers} av ${circuitPointers.length} kurspeker(e) er ikke koblet med kabel til noe punkt.`
    );
  } else if (connections.length > 0 && circuitPointers.length === 0) {
    warnings.push(
      'KI-svaret har kabler, men 0 kurspekere. Legg gjerne inn kurspekere ved første punkt på hver kurs.'
    );
  }

  const nonBoardSymbols = symbols.filter((s) => s.symbolTypeId !== 'distribution-board');
  const symbolsWithoutCircuit = nonBoardSymbols.filter(
    (s) => !s.metadata.circuit?.trim()
  ).length;
  if (nonBoardSymbols.length > 0 && symbolsWithoutCircuit === nonBoardSymbols.length && connections.length > 0) {
    warnings.push(
      'Ingen symboler har fått kursnummer (metadata.circuit). Kurslisten vil samle alt under «Uten kurs» inntil kursnummer legges inn.'
    );
  }

  if (missingRooms > 0) {
    warnings.push(
      `Bolignorm-sjekk (NEK 400-8-823): ${missingRooms} av ${knownChecks.length} rom mangler fortsatt stikkontakter etter KI-forslaget.`
    );
  }

  const summaryParts: string[] = [];
  if (walls.length > 0) summaryParts.push(`${walls.length} vegger`);
  if (openings.length > 0) summaryParts.push(`${openings.length} dør/vindu`);
  if (rooms.length > 0) summaryParts.push(`${rooms.length} rom`);
  if (symbols.length > 0) summaryParts.push(`${symbols.length} symboler`);
  if (connections.length > 0) summaryParts.push(`${connections.length} kabler`);
  if (circuitPointers.length > 0) summaryParts.push(`${circuitPointers.length} kurspekere`);

  return {
    mergedFloor,
    lockArchitecture,
    aiNotes,
    warnings,
    summaryText: summaryParts.join(', ') || 'Ingen elementer',
    bolignormSummary: {
      okRooms,
      missingRooms,
      totalChecked: knownChecks.length,
    },
    stats: {
      walls: walls.length,
      openings: openings.length,
      rooms: rooms.length,
      symbols: symbols.length,
      connections: connections.length,
      circuitPointers: circuitPointers.length,
      textNotes: textNotes.length,
      snappedSymbols,
      snappedOpenings,
      straightenedWalls,
      preservedExistingSymbols,
      skippedItems,
      invalidSwitchConnections,
      unconnectedPointers,
      clusteredPointers,
    },
  };
}

/**
 * Lager en konkret oppfølgings-/korrigeringsprompt som brukeren kan kopiere med 1 klikk
 * tilbake til KI-chatten dersom første utkast manglet vegger, romsoner, hadde klyngete kurspekere eller feil kabling.
 */
export function buildAiFollowUpPrompt(
  preview: AiImportPreviewResult,
  floorName: string
): string {
  const missing: string[] = [];
  let idx = 1;
  if (preview.stats.walls === 0) {
    missing.push(
      `${idx++}) TEGN VEGGER OVER BAKGRUNNEN ("floor.walls"): Du returnerte 0 vegger! Tegn alle yttervegger (thicknessMm: 200–250) og innervegger (thicknessMm: 100–120) som vektorlinjer [x1, y1, x2, y2] oppå veggene i koordinatbildet, og legg inn dører/vinduer i "floor.openings". Sett "lockArchitecture": true.`
    );
  }
  if (preview.stats.rooms === 0) {
    missing.push(
      `${idx++}) DEFINER ROMSONER ("floor.rooms"): Du returnerte 0 romsoner! Legg inn én navngitt romsone per rom (f.eks. Kjøkken, Stue, Bad, Vaskerom, Gang) med riktige x, y, width, height (eller "points" ved L-form), og sett "metadata.room" på symbolene.`
    );
  }
  if (preview.stats.invalidSwitchConnections > 0) {
    missing.push(
      `${idx++}) RETT KABELKOBLINGER: Det er ${preview.stats.invalidSwitchConnections} kabelstrekk som kobler bryter/dimmer mot stikkontakt eller brannvarsler. En bryter/dimmer skal KUN mate belysning (taklamper/downlights). Trekk kablene i korteste logiske rekkefølge med tyngste belastning først.`
    );
  }
  if (preview.stats.clusteredPointers || preview.stats.unconnectedPointers > 0) {
    missing.push(
      `${idx++}) RETT KURSPEKERE ("floor.circuitPointers"): Ikke plasser kurspekere samlet ved sikringsskapet! Plasser én kurspeker ca. 40 px fra FØRSTE punkt på hver kurs, sett "targetBoardId" til sikringsskapets id, og koble kurspekeren til første punkt med en kabel i "floor.connections". Sikringsskapet selv skal ikke ha kursnummer ("K0").`
    );
  }
  const nonBoard = preview.mergedFloor.symbols.filter(
    (s) => s.symbolTypeId !== 'distribution-board'
  );
  const missingCircuits = nonBoard.filter((s) => !s.metadata.circuit?.trim()).length;
  if (
    preview.stats.connections > 0 &&
    nonBoard.length > 0 &&
    missingCircuits > nonBoard.length * 0.5
  ) {
    missing.push(
      `${idx++}) KURSNUMMER ("metadata.circuit"): Legg inn fornuftige kursnummer ("K1", "K2", "K3"...) på alle symboler og kabler, og koble kurspekere (targetBoardId) til sikringsskapet.`
    );
  }
  missing.push(
    `${idx++}) ROTASJON PÅ VEGGSYMBOLER: Sjekk at alle veggmonterte symboler er rotert etter tabellen i "instructions" slik at de peker INN i rommet fra veggen de står på (stikkontakter: Nordvegg=90, Østvegg=180, Sørvegg=270, Vestvegg=0; brytere/dimmer/skap: Nordvegg=180, Østvegg=270, Sørvegg=0, Vestvegg=90).`
  );

  return [
    `Takk for utkastet for «${floorName}» (${preview.stats.symbols} punkter)! Før jeg tar det inn i Installasjonsplan, vennligst oppdater den samme JSON-filen med disse rettelsene:`,
    '',
    ...missing,
    '',
    'Behold de gode plasseringene dine, men returner hele den oppdaterte «installasjonsplan-ai-floor-v1» JSON-filen komplett og gyldig.',
  ].join('\n');
}
