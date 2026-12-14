import { CustomSymbol, FloorPlan, RoomZone } from '../types/project';
import { findSymbolDefinition } from '../data/symbols';
import { computeRoomAreaPx2, findRoomForSymbol } from './geometryUtils';

export type BolignormRoomType =
  | 'living'
  | 'living_kitchen'
  | 'bedroom'
  | 'office'
  | 'kitchen'
  | 'laundry'
  | 'bathroom'
  | 'wc'
  | 'hallway'
  | 'storage'
  | 'unknown';

export interface RoomTypeClassification {
  type: BolignormRoomType;
  label: string;
}

export interface RoomSocketNormCheck {
  roomId: string;
  roomName: string;
  roomColor: string;
  areaM2: number;
  classification: RoomTypeClassification;
  singleCount: number;
  doubleCount: number;
  threePhaseCount: number;
  /** Totalt antall 1-fas uttak (enkel = 1, dobbel = 2) */
  actualOutlets: number;
  /** Minstekrav antall uttak iht. NEK 400-8-823 (null hvis ukjent romtype) */
  requiredOutlets: number | null;
  missingOutlets: number;
  status: 'ok' | 'missing' | 'unknown';
  ruleSummary: string;
  normNote?: string;
}

function matchRoomText(raw: string): RoomTypeClassification | null {
  const s = raw.toLowerCase().trim();
  if (!s) return null;

  const hasStue =
    /stue|oppholdsrom|allrom|dagligrom|vinterhage/.test(s);
  const hasKjokken = /kj[øo]kken/.test(s);

  // 1. Kombinert åpen stue / kjøkken
  if (hasStue && hasKjokken) {
    return { type: 'living_kitchen', label: 'Stue / Kjøkken' };
  }

  // 2. Stue (fanger også kjellerstue, loftstue, tv-stue, spisestue, peisestue m.m. FØR kjeller/loft!)
  if (hasStue) {
    return { type: 'living', label: 'Stue / Oppholdsrom' };
  }

  // 3. Soverom (fanger soverom 1, hovedsoverom, barnerom, gjesterom, sov 1, master, hybel)
  if (
    /soverom|barnerom|gjesterom|hybel|\bmaster\b|\bsov(\s|\d|$|-)/i.test(s)
  ) {
    return { type: 'bedroom', label: 'Soverom' };
  }

  // 4. Kontor / arbeidsrom / hobbyrom
  if (
    /kontor|arbeidsrom|hobbyrom|studie|leserom|spillrom|gaming/.test(s)
  ) {
    return { type: 'office', label: 'Kontor / Arbeidsrom' };
  }

  // 5. Kjøkken (fanger kjøkken, grovkjøkken, tekjøkken, kjøkkenkrok)
  if (hasKjokken) {
    return { type: 'kitchen', label: 'Kjøkken' };
  }

  // 6. Vaskerom (fanger vaskerom, vaskekjeller FØR kjeller!)
  if (/vaskerom|vaskekjeller/.test(s)) {
    return { type: 'laundry', label: 'Vaskerom' };
  }

  // 7. Bad / Våtrom (fanger bad, hovedbad, gjestebad, baderom, våtrom, dusjrom)
  if (/bad|v[åa]trom|dusjrom/.test(s)) {
    return { type: 'bathroom', label: 'Bad / Våtrom' };
  }

  // 8. Toalett / WC
  if (/\bwc\b|toalett|gjestetoalett/.test(s)) {
    return { type: 'wc', label: 'Toalett / WC' };
  }

  // 9. Gang / Entré / Vindfang / Hall / Korridor / Trapperom
  if (/gang|entr[eé]|vindfang|\bhall\b|korridor|trapperom|trappegang/.test(s)) {
    return { type: 'hallway', label: 'Gang / Entré' };
  }

  // 10. Bod / Garderobe / Teknisk rom / Garasje / Kjeller / Loft
  if (
    /bod|garderobe|walk-?in|teknisk|garasje|carport|verksted|kjeller|loft|spiskammer|fryserom|lager/.test(
      s
    )
  ) {
    return { type: 'storage', label: 'Bod / Teknisk / Garasje' };
  }

  return null;
}

/**
 * Gjenkjenner romtype automatisk fra romnavn (og beskrivelse som reserve).
 * Eksempler: "Kjellerstue" -> Stue, "Soverom 1" -> Soverom, "Hovedbad" -> Bad.
 */
export function classifyRoomTypeFromText(
  roomName: string,
  description?: string
): RoomTypeClassification {
  const fromName = matchRoomText(roomName);
  if (fromName) return fromName;
  if (description) {
    const fromDesc = matchRoomText(description);
    if (fromDesc) return fromDesc;
  }
  return { type: 'unknown', label: 'Ukjent romtype' };
}

function getRequiredOutletsForRoom(
  type: BolignormRoomType,
  areaM2: number
): { required: number | null; ruleSummary: string; normNote?: string } {
  const safeArea = Math.max(0.5, areaM2);
  switch (type) {
    case 'living': {
      const req = Math.max(2, Math.ceil(safeArea / 4) * 2);
      return {
        required: req,
        ruleSummary: 'Minst 2 uttak pr. påbegynt 4 m²',
        normNote:
          'I tillegg kreves minst 6 uttak samlet ved planlagt TV-/multimediaplass (NEK 400-8-823).',
      };
    }
    case 'living_kitchen': {
      const req = Math.max(6, Math.ceil(safeArea / 4) * 2);
      return {
        required: req,
        ruleSummary: 'Minst 2 uttak pr. påbegynt 4 m² + kjøkkenbenk/hvitevarer',
        normNote:
          'Husk minst 2 uttak pr. påbegynt 2 m kjøkkenbenk, 1 uttak pr. fast hvitevare og 6 uttak ved TV/multimedia.',
      };
    }
    case 'bedroom': {
      const req = Math.max(4, Math.ceil(safeArea / 4) * 2);
      return {
        required: req,
        ruleSummary: 'Minst 2 uttak pr. påbegynt 4 m² (min. 4 uttak)',
        normNote: 'Anbefales uttak på begge sider av seng og ved arbeidsplass.',
      };
    }
    case 'office': {
      const req = Math.max(4, Math.ceil(safeArea / 4) * 2);
      return {
        required: req,
        ruleSummary: 'Minst 2 uttak pr. påbegynt 4 m² (min. 4 uttak)',
        normNote: 'Ved PC-/arbeidsstasjon bør det være minst 6 uttak samlet.',
      };
    }
    case 'kitchen': {
      return {
        required: 4,
        ruleSummary: 'Minst 2 uttak pr. 2 m benk + 1 pr. fast hvitevare',
        normNote:
          'Sjekk at hver faste hvitevare (kjøl, ovn, oppvask, platetopp, ventilator) har eget uttak i tillegg til benkestikk.',
      };
    }
    case 'laundry': {
      return {
        required: 4,
        ruleSummary: 'Minst 4 uttak (vask/tørk + bruksuttak)',
        normNote:
          'Egne uttak til vaskemaskin og tørketrommel + bruksuttak ved benk. Husk 30 mA jordfeilvern.',
      };
    }
    case 'bathroom': {
      return {
        required: 2,
        ruleSummary: 'Minst 2 uttak (f.eks. ved servant + evt. vask/tørk)',
        normNote:
          'Alle uttak på bad skal beskyttes av 30 mA jordfeilvern og plasseres utenfor våtsone 0 og 1.',
      };
    }
    case 'wc': {
      return {
        required: 2,
        ruleSummary: 'Minst 2 uttak (tilpasset rommets bruk)',
      };
    }
    case 'hallway': {
      const req = Math.max(2, Math.ceil(safeArea / 6) * 2);
      return {
        required: req,
        ruleSummary: 'Minst 2 uttak pr. påbegynt 6 m²',
      };
    }
    case 'storage': {
      return {
        required: 2,
        ruleSummary: 'Minst 2 uttak (tilpasset rommets funksjon)',
      };
    }
    default:
      return {
        required: null,
        ruleSummary: 'Gi rommet et beskrivende navn (f.eks. Stue, Soverom 1, Bad, Gang)',
      };
  }
}

function getOutletCountForSymbolType(symbolTypeId: string): {
  outlets: number;
  kind: 'single' | 'double' | 'threePhase' | 'none';
} {
  if (
    symbolTypeId === 'single-socket' ||
    symbolTypeId === 'single-socket-concealed' ||
    symbolTypeId === 'single-socket-surface'
  ) {
    return { outlets: 1, kind: 'single' };
  }
  if (
    symbolTypeId === 'double-socket' ||
    symbolTypeId === 'double-socket-concealed' ||
    symbolTypeId === 'double-socket-surface'
  ) {
    return { outlets: 2, kind: 'double' };
  }
  if (symbolTypeId === 'three-phase-socket') {
    return { outlets: 0, kind: 'threePhase' };
  }
  return { outlets: 0, kind: 'none' };
}

/**
 * Kontrollerer stikkontakt-antall for én spesifikk romsone iht. Bolignormen (NEK 400-8-823).
 */
export function evaluateRoomSocketNorm(
  room: RoomZone,
  floor: FloorPlan,
  pixelsPerMeter: number,
  customSymbols: CustomSymbol[]
): RoomSocketNormCheck {
  const ppm = Math.max(5, pixelsPerMeter || 80);
  const areaM2 = Number((computeRoomAreaPx2(room) / (ppm * ppm)).toFixed(1));
  const classification = classifyRoomTypeFromText(room.name, room.description);
  const { required, ruleSummary, normNote } = getRequiredOutletsForRoom(
    classification.type,
    areaM2
  );

  let singleCount = 0;
  let doubleCount = 0;
  let threePhaseCount = 0;
  let actualOutlets = 0;

  const targetNameLower = room.name.trim().toLowerCase();

  for (const sym of floor.symbols) {
    const sock = getOutletCountForSymbolType(sym.symbolTypeId);
    if (sock.kind === 'none') continue;

    const def = findSymbolDefinition(sym.symbolTypeId, customSymbols);
    const geomRoom = findRoomForSymbol(floor.rooms || [], sym, def);
    const belongsToRoom = geomRoom
      ? geomRoom.id === room.id
      : Boolean(
          targetNameLower &&
            sym.metadata.room?.trim().toLowerCase() === targetNameLower
        );

    if (!belongsToRoom) continue;

    if (sock.kind === 'single') singleCount += 1;
    else if (sock.kind === 'double') doubleCount += 1;
    else if (sock.kind === 'threePhase') threePhaseCount += 1;
    actualOutlets += sock.outlets;
  }

  const missingOutlets =
    required !== null ? Math.max(0, required - actualOutlets) : 0;
  const status: 'ok' | 'missing' | 'unknown' =
    required === null ? 'unknown' : missingOutlets === 0 ? 'ok' : 'missing';

  return {
    roomId: room.id,
    roomName: room.name,
    roomColor: room.color,
    areaM2,
    classification,
    singleCount,
    doubleCount,
    threePhaseCount,
    actualOutlets,
    requiredOutlets: required,
    missingOutlets,
    status,
    ruleSummary,
    normNote,
  };
}

/**
 * Kontrollerer alle romsoner på aktiv etasje mot Bolignormen (NEK 400-8-823).
 */
export function evaluateFloorSocketNorms(
  floor: FloorPlan,
  pixelsPerMeter: number,
  customSymbols: CustomSymbol[]
): RoomSocketNormCheck[] {
  return (floor.rooms || []).map((room) =>
    evaluateRoomSocketNorm(room, floor, pixelsPerMeter, customSymbols)
  );
}
