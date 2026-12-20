import {
  CircuitPointer,
  Connection,
  DEFAULT_CHECKLIST_STEPS,
  DEFAULT_PRINT_SETTINGS,
  FloorPlan,
  Opening,
  PlacedSymbol,
  ProjectData,
  Revision,
  RevisionCloud,
  RiserPoint,
  ROOM_COLORS,
  RoomZone,
  TextNote,
  Wall,
} from '../types/project';
import {
  computeDefaultSheetOverlayPositions,
  computePrintFrameMetrics,
} from '../utils/printUtils';

/**
 * Oppretter et enkelt, oversiktlig demoprosjekt som åpnes automatisk når brukeren
 * ikke har noe pågående prosjekt lagret i nettleseren.
 *
 * Dekker alle nøkkelfunksjoner på minst mulig plass:
 * - 2 etasjer (1. etasje + 2. etasje) med felles referansepunkt og stigepunkt (S1 ↑/↓)
 * - 2 skap: Inntaksskap + Hovedfordeling (begge med egen kurs K1 for å vise flerskap-støtte)
 * - Stikkontakter (skjult + åpen), belysning, bryter/dimmer, varmekabel m/termostat (CC & W/m²) og data
 * - Rørføringer (skjult bøyd IX + åpen rett IFLI) og kurspekere pekende mot riktig skap
 * - Romsoner med Bolignorm-kontroll, delvis utfylt sjekkliste og sluttkontrollverdier
 * - 2 revisjoner (Rev 1.0 Godkjent + Rev 1.1 Utkast med 1 tillegg og revisjonssky Δ1) for klar sammenligning
 */
export function createDemoProject(): ProjectData {
  const now = new Date().toISOString();
  const approvedDate = new Date(Date.now() - 1000 * 60 * 60 * 24 * 3).toISOString();

  const rev1Id = 'demo-rev-1-0';
  const rev2Id = 'demo-rev-1-1';
  const floor1Id = 'floor-1-etg';
  const floor2Id = 'floor-2-etg';
  const sharedOrigin = { x: 160, y: 120 }; // Øvre venstre ytterhjørne (8,0 m × 5,0 m bygg)

  // =========================================================================
  // 1. ETASJE – Kompakt plan (8,0 m × 5,0 m = 40 m²): Stue, Bad og Gang
  // =========================================================================
  const walls1: Wall[] = [
    // Yttervegger (200 mm = 16 px)
    { id: 'demo-f1-w1', points: [160, 120, 800, 120], thickness: 16 },
    { id: 'demo-f1-w2', points: [800, 120, 800, 520], thickness: 16 },
    { id: 'demo-f1-w3', points: [800, 520, 160, 520], thickness: 16 },
    { id: 'demo-f1-w4', points: [160, 520, 160, 120], thickness: 16 },
    // Innervegger (100 mm = 8 px)
    { id: 'demo-f1-w5', points: [480, 120, 480, 520], thickness: 8 },
    { id: 'demo-f1-w6', points: [480, 320, 800, 320], thickness: 8 },
  ];

  const openings1: Opening[] = [
    { id: 'demo-f1-d1', type: 'door', x: 640, y: 520, rotation: 0, width: 72 },
    { id: 'demo-f1-d2', type: 'door', x: 480, y: 420, rotation: 90, width: 64 },
    { id: 'demo-f1-d3', type: 'door', x: 580, y: 320, rotation: 0, width: 64 },
    { id: 'demo-f1-win1', type: 'window', x: 320, y: 120, rotation: 0, width: 112 },
    { id: 'demo-f1-win2', type: 'window', x: 160, y: 310, rotation: 90, width: 112 },
    { id: 'demo-f1-win3', type: 'window', x: 640, y: 120, rotation: 0, width: 64 },
  ];

  const rooms1: RoomZone[] = [
    {
      id: 'demo-f1-r-stue',
      name: 'Stue',
      description: 'Oppholdsrom med belysning og stikk',
      color: ROOM_COLORS[0],
      x: 168,
      y: 128,
      width: 308,
      height: 384,
    },
    {
      id: 'demo-f1-r-bad',
      name: 'Bad',
      description: 'Våtrom med gulvvarme og speilstikk',
      color: ROOM_COLORS[1],
      x: 484,
      y: 128,
      width: 308,
      height: 188,
    },
    {
      id: 'demo-f1-r-gang',
      name: 'Gang',
      description: 'Inntaksskap, hovedfordeling og stige til 2. etasje',
      color: ROOM_COLORS[2],
      x: 484,
      y: 324,
      width: 308,
      height: 188,
    },
  ];

  // Faste symbol-ID-er (samme på Rev 1.0 og Rev 1.1 slik at revisjonssammenligning fungerer med én gang!)
  const symInntakId = 'demo-sym-inntak';
  const symBoardId = 'demo-sym-hovedfordeling';
  const symInntakSockId = 'demo-sym-inntak-stikk';

  const symStueSock1Id = 'demo-sym-stue-s1';
  const symStueSock2Id = 'demo-sym-stue-s2';
  const symStueSock3Id = 'demo-sym-stue-s3';
  const symStueSock4Id = 'demo-sym-stue-s4';
  const symStueSockExtraId = 'demo-sym-stue-s5-tillegg';
  const symGangSockId = 'demo-sym-gang-s1';
  const symBadSockId = 'demo-sym-bad-s1';

  const symDimmerId = 'demo-sym-stue-dimmer';
  const symStueLightId = 'demo-sym-stue-lys';
  const symGangSwitchId = 'demo-sym-gang-bryter';
  const symGangDlId = 'demo-sym-gang-dl';
  const symBadDlId = 'demo-sym-bad-dl';

  const symBadThermoId = 'demo-sym-bad-termostat';
  const symBadHcId = 'demo-sym-bad-varmekabel';

  const baseSymbols1: PlacedSymbol[] = [
    // --- SKAP (Inntaksskap + Hovedfordeling) ---
    {
      id: symInntakId,
      symbolTypeId: 'distribution-board',
      x: 792,
      y: 455,
      rotation: 270,
      scale: 1,
      metadata: {
        boardName: 'Inntaksskap',
        elNumber: '1701100',
        room: 'Gang',
        heightCm: 150,
        notes: 'Inntak 3x63A m/OV og strømmåler',
        dimensionsMm: { widthMm: 400, depthMm: 200, heightMm: 600 },
      },
      inspection: {
        status: 'pass',
        continuityOhm: '0.08',
        ikMinAmp: '680',
        ikMaxAmp: '3400',
        insulationMOhm: '>200',
        rcdMs: '16',
      },
      checklist: {
        'step-skjultanlegg': { completed: true, completedAt: now },
        'step-tilforsel': { completed: true, completedAt: now },
        'step-komplettering': { completed: true, completedAt: now },
        'step-sluttkontroll': { completed: true, completedAt: now },
        'step-spenningsatt': { completed: true, completedAt: now },
      },
    },
    {
      id: symBoardId,
      symbolTypeId: 'distribution-board',
      x: 545,
      y: 512,
      rotation: 0,
      scale: 1,
      metadata: {
        boardName: 'Hovedfordeling',
        elNumber: '1701234',
        room: 'Gang',
        heightCm: 150,
        notes: 'Boligfordeling matet fra Inntaksskap',
        dimensionsMm: { widthMm: 600, depthMm: 220, heightMm: 1000 },
      },
      inspection: {
        status: 'pass',
        continuityOhm: '0.11',
        ikMinAmp: '520',
        ikMaxAmp: '2650',
        insulationMOhm: '>200',
        rcdMs: '18',
      },
      checklist: {
        'step-skjultanlegg': { completed: true, completedAt: now },
        'step-tilforsel': { completed: true, completedAt: now },
        'step-komplettering': { completed: true, completedAt: now },
        'step-sluttkontroll': { completed: true, completedAt: now },
      },
    },

    // --- EGEN KURS PÅ INNTAKSSKAP (K1 – Åpen føring IFLI) ---
    {
      id: symInntakSockId,
      symbolTypeId: 'double-socket',
      x: 792,
      y: 375,
      rotation: 180,
      scale: 1,
      metadata: {
        circuit: 'K1',
        elNumber: '1508011',
        room: 'Gang',
        heightCm: 110,
        notes: 'Åpen servicestikk direkte fra Inntaksskap (egen K1)',
      },
      inspection: {
        status: 'pass',
        continuityOhm: '0.14',
        ikMinAmp: '490',
        ikMaxAmp: '2400',
        insulationMOhm: '>200',
        rcdMs: '19',
      },
      checklist: {
        'step-skjultanlegg': { completed: true, completedAt: now },
        'step-tilforsel': { completed: true, completedAt: now },
        'step-komplettering': { completed: true, completedAt: now },
      },
    },

    // --- K1 (Hovedfordeling): Stikkontakter 1. etasje ---
    {
      id: symStueSock1Id,
      symbolTypeId: 'double-socket-concealed',
      x: 220,
      y: 124,
      rotation: 90,
      scale: 1,
      metadata: { circuit: 'K1', elNumber: '1508012', room: 'Stue', heightCm: 20 },
      inspection: {
        status: 'pass',
        continuityOhm: '0.19',
        ikMinAmp: '390',
        ikMaxAmp: '1920',
        insulationMOhm: '>200',
        rcdMs: '21',
      },
      checklist: {
        'step-skjultanlegg': { completed: true, completedAt: now },
        'step-tilforsel': { completed: true, completedAt: now },
      },
    },
    {
      id: symStueSock2Id,
      symbolTypeId: 'double-socket-concealed',
      x: 420,
      y: 124,
      rotation: 90,
      scale: 1,
      metadata: { circuit: 'K1', elNumber: '1508012', room: 'Stue', heightCm: 20 },
      inspection: { status: 'pending' },
      checklist: {
        'step-skjultanlegg': { completed: true, completedAt: now },
        'step-tilforsel': { completed: true, completedAt: now },
      },
    },
    {
      id: symStueSock3Id,
      symbolTypeId: 'double-socket-concealed',
      x: 164,
      y: 445,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K1', elNumber: '1508012', room: 'Stue', heightCm: 20 },
      inspection: { status: 'pending' },
      checklist: { 'step-skjultanlegg': { completed: true, completedAt: now } },
    },
    {
      id: symStueSock4Id,
      symbolTypeId: 'double-socket-concealed',
      x: 340,
      y: 516,
      rotation: 270,
      scale: 1,
      metadata: { circuit: 'K1', elNumber: '1508012', room: 'Stue', heightCm: 20 },
      inspection: { status: 'pending' },
      checklist: { 'step-skjultanlegg': { completed: true, completedAt: now } },
    },
    {
      id: symGangSockId,
      symbolTypeId: 'double-socket-concealed',
      x: 742,
      y: 516,
      rotation: 270,
      scale: 1,
      metadata: { circuit: 'K1', elNumber: '1508012', room: 'Gang', heightCm: 20 },
      inspection: { status: 'pending' },
      checklist: { 'step-skjultanlegg': { completed: true, completedAt: now } },
    },
    {
      id: symBadSockId,
      symbolTypeId: 'double-socket-concealed',
      x: 792,
      y: 220,
      rotation: 180,
      scale: 1,
      metadata: {
        circuit: 'K1',
        elNumber: '1508012',
        room: 'Bad',
        heightCm: 115,
        notes: 'Stikk ved speil/servant',
      },
      inspection: { status: 'pending' },
      checklist: { 'step-skjultanlegg': { completed: true, completedAt: now } },
    },

    // --- K2 (Hovedfordeling): Belysning 1. etasje ---
    {
      id: symDimmerId,
      symbolTypeId: 'dimmer',
      x: 476,
      y: 355,
      rotation: 270,
      scale: 1,
      metadata: { circuit: 'K2', elNumber: '1471444', room: 'Stue', heightCm: 100 },
      inspection: { status: 'pending' },
      checklist: { 'step-skjultanlegg': { completed: true, completedAt: now } },
    },
    {
      id: symStueLightId,
      symbolTypeId: 'ceiling-light',
      x: 320,
      y: 315,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K2', elNumber: '3201105', room: 'Stue', heightCm: 240 },
      inspection: { status: 'pending' },
      checklist: { 'step-skjultanlegg': { completed: true, completedAt: now } },
    },
    {
      id: symGangSwitchId,
      symbolTypeId: 'single-switch-concealed',
      x: 696,
      y: 516,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K2', elNumber: '1410701', room: 'Gang', heightCm: 100 },
      inspection: { status: 'pending' },
      checklist: {},
    },
    {
      id: symGangDlId,
      symbolTypeId: 'downlight',
      x: 640,
      y: 415,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K2', elNumber: '3204410', room: 'Gang', heightCm: 240 },
      inspection: { status: 'pending' },
      checklist: {},
    },
    {
      id: symBadDlId,
      symbolTypeId: 'downlight',
      x: 640,
      y: 190,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K2', elNumber: '3204410', room: 'Bad', heightCm: 240 },
      inspection: { status: 'pending' },
      checklist: {},
    },

    // --- K3 (Hovedfordeling): Gulvvarme Bad (viser CC og W/m² automatisk!) ---
    {
      id: symBadThermoId,
      symbolTypeId: 'thermostat-concealed',
      x: 525,
      y: 320,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K3', elNumber: '5430112', room: 'Bad', heightCm: 140 },
      inspection: { status: 'pending' },
      checklist: {},
    },
    {
      id: symBadHcId,
      symbolTypeId: 'heating-cable',
      x: 640,
      y: 255,
      rotation: 0,
      scale: 1,
      metadata: {
        circuit: 'K3',
        elNumber: '1034210',
        room: 'Bad',
        notes: 'Varmekabel på støpt badegulv',
        heatingCable: {
          useRoomArea: true,
          obstacleAreaM2: 1.05,
          cableLengthM: 72,
          totalWatt: 850,
          supplier: 'Nexans Millicable Flex 12W/m',
          supplierChecklistDone: true,
        },
      },
      inspection: { status: 'pending' },
      checklist: {},
    },
  ];

  // Ekstra stikkontakt lagt til i Rev 1.1 (gjør Stue 10/10 Bolignorm OK + viser revisjonssammenligning & Revisjonssky!)
  const extraSocketRev2: PlacedSymbol = {
    id: symStueSockExtraId,
    symbolTypeId: 'double-socket-concealed',
    x: 476,
    y: 235,
    rotation: 180,
    scale: 1,
    metadata: {
      circuit: 'K1',
      elNumber: '1508012',
      room: 'Stue',
      heightCm: 20,
      changeTag: 'Tillegg 1',
      notes: 'Ekstra dobbel stikk ved TV-vegg etter kundeønske',
    },
    inspection: { status: 'pending' },
    checklist: {},
  };

  // Kurspekere (plassert ved første punkt på hver kurs og pekende mot riktig skap!)
  const ptrInntakK1Id = 'demo-ptr-inntak-k1';
  const ptrBoardK1Id = 'demo-ptr-board-k1';
  const ptrBoardK2Id = 'demo-ptr-board-k2';
  const ptrBoardK3Id = 'demo-ptr-board-k3';

  const circuitPointers1: CircuitPointer[] = [
    {
      id: ptrInntakK1Id,
      x: 740,
      y: 385,
      angleDeg: 55,
      length: 25,
      circuit: 'K1',
      targetBoardId: symInntakId,
      note: 'Tilførsel fra Inntaksskap',
    },
    {
      id: ptrBoardK1Id,
      x: 395,
      y: 478,
      angleDeg: 12,
      length: 25,
      circuit: 'K1',
      targetBoardId: symBoardId,
      note: 'Tilførsel stikk 1. etg fra Hovedfordeling',
    },
    {
      id: ptrBoardK2Id,
      x: 430,
      y: 380,
      angleDeg: 45,
      length: 25,
      circuit: 'K2',
      targetBoardId: symBoardId,
      note: 'Tilførsel lys 1. etg fra Hovedfordeling',
    },
    {
      id: ptrBoardK3Id,
      x: 525,
      y: 365,
      angleDeg: 82,
      length: 25,
      circuit: 'K3',
      targetBoardId: symBoardId,
      note: 'Tilførsel varmekabel bad fra Hovedfordeling',
    },
  ];

  // Stigepunkt S1 (Før opp ↑ til 2. etasje)
  const riserPairId = 'demo-riser-pair-s1';
  const riser1UpId = 'demo-riser-f1-up';
  const riser2DownId = 'demo-riser-f2-down';

  const risers1: RiserPoint[] = [
    {
      id: riser1UpId,
      pairId: riserPairId,
      x: 515,
      y: 455,
      direction: 'up',
      label: 'S1',
      circuit: 'K4',
      boardId: symBoardId,
      note: 'Stigeledning til 2. etasje',
      linkedFloorId: floor2Id,
      syncPosition: true,
    },
  ];

  // Logiske, rene rørføringer på 1. etasje (korteste sløyfe, bryter mater kun lys!)
  const baseConnections1: Connection[] = [
    // Inntakskabel fra Inntaksskap -> Hovedfordeling (åpen 90°-føring)
    {
      id: 'demo-c-inntak',
      fromSymbolId: symInntakId,
      toSymbolId: symBoardId,
      installationType: 'surface',
      routingStyle: 'orthogonal',
      circuit: '',
      cableType: 'PFXP 4G10 (Inntakskabel)',
      note: 'Hovedtilførsel fra Inntaksskap til Hovedfordeling',
      showLabel: false,
    },
    // Åpen føring (IFLI) fra Inntaksskap kurspeker K1 -> servicestikk
    {
      id: 'demo-c-inntak-k1',
      fromSymbolId: ptrInntakK1Id,
      toSymbolId: symInntakSockId,
      installationType: 'surface',
      routingStyle: 'orthogonal',
      circuit: 'K1',
      cableType: 'IFLI 3G2,5',
      showLabel: false,
    },
    // Stigeledning K4 fra Hovedfordeling -> Stigepunkt S1 (↑)
    {
      id: 'demo-c-stige-k4',
      fromSymbolId: symBoardId,
      toSymbolId: riser1UpId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -20,
      circuit: 'K4',
      cableType: 'IX 3G2,5 i 20mm K-rør',
      showLabel: false,
    },
    // K1 stikk-sløyfe i Stue (skjult bøyd IX)
    {
      id: 'demo-c-k1-0',
      fromSymbolId: ptrBoardK1Id,
      toSymbolId: symStueSock4Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 16,
      circuit: 'K1',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k1-1',
      fromSymbolId: symStueSock4Id,
      toSymbolId: symStueSock3Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -26,
      circuit: 'K1',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k1-2',
      fromSymbolId: symStueSock3Id,
      toSymbolId: symStueSock1Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 30,
      circuit: 'K1',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k1-3',
      fromSymbolId: symStueSock1Id,
      toSymbolId: symStueSock2Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 28,
      circuit: 'K1',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k1-gang',
      fromSymbolId: ptrBoardK1Id,
      toSymbolId: symGangSockId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -24,
      circuit: 'K1',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k1-bad',
      fromSymbolId: symGangSockId,
      toSymbolId: symBadSockId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -36,
      circuit: 'K1',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
    // K2 belysning (kurspeker -> dimmer -> taklampe; kurspeker -> bryter -> downlights)
    {
      id: 'demo-c-k2-0',
      fromSymbolId: ptrBoardK2Id,
      toSymbolId: symDimmerId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 14,
      circuit: 'K2',
      cableType: 'IX 3G1,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k2-1',
      fromSymbolId: symDimmerId,
      toSymbolId: symStueLightId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -24,
      circuit: 'K2',
      cableType: 'IX 3G1,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k2-gang-feed',
      fromSymbolId: ptrBoardK2Id,
      toSymbolId: symGangSwitchId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 30,
      circuit: 'K2',
      cableType: 'IX 3G1,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k2-2',
      fromSymbolId: symGangSwitchId,
      toSymbolId: symGangDlId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 20,
      circuit: 'K2',
      cableType: 'IX 3G1,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k2-3',
      fromSymbolId: symGangDlId,
      toSymbolId: symBadDlId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -28,
      circuit: 'K2',
      cableType: 'PLS90 2x1,5',
      showLabel: false,
    },
    // K3 gulvvarme bad (kurspeker -> termostat -> varmekabel)
    {
      id: 'demo-c-k3-0',
      fromSymbolId: ptrBoardK3Id,
      toSymbolId: symBadThermoId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -14,
      circuit: 'K3',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c-k3-1',
      fromSymbolId: symBadThermoId,
      toSymbolId: symBadHcId,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 22,
      circuit: 'K3',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
  ];

  const extraConnRev2: Connection = {
    id: 'demo-c-k1-4-tillegg',
    fromSymbolId: symStueSock2Id,
    toSymbolId: symStueSockExtraId,
    installationType: 'concealed',
    routingStyle: 'curved',
    curveOffset: -20,
    circuit: 'K1',
    cableType: 'IX 3G2,5 i 16mm K-rør',
    showLabel: false,
  };

  const revisionCloudsRev2: RevisionCloud[] = [
    {
      id: 'demo-cloud-1',
      x: 444,
      y: 205,
      width: 62,
      height: 60,
      label: 'Δ1',
      note: 'Tillegg 1: Ekstra dobbel stikk ved TV-vegg',
    },
  ];

  const textNotes1: TextNote[] = [
    {
      id: 'demo-note-1',
      x: 160,
      y: 74,
      text: 'Demoprosjekt (2 etasjer · Inntak + Hovedfordeling) – klikk på symboler eller prøv Sammenlign',
      fontSize: 12,
      color: '#1e3a8a',
      background: 'white',
    },
  ];

  // =========================================================================
  // 2. ETASJE – Enkel, luftig plan med samme yttervegger & stigepunkt S1 (↓)
  // =========================================================================
  const walls2: Wall[] = [
    { id: 'demo-f2-w1', points: [160, 120, 800, 120], thickness: 16 },
    { id: 'demo-f2-w2', points: [800, 120, 800, 520], thickness: 16 },
    { id: 'demo-f2-w3', points: [800, 520, 160, 520], thickness: 16 },
    { id: 'demo-f2-w4', points: [160, 520, 160, 120], thickness: 16 },
    { id: 'demo-f2-w5', points: [480, 120, 480, 520], thickness: 8 },
  ];

  const openings2: Opening[] = [
    { id: 'demo-f2-d1', type: 'door', x: 480, y: 385, rotation: 90, width: 64 },
    { id: 'demo-f2-win1', type: 'window', x: 320, y: 120, rotation: 0, width: 112 },
    { id: 'demo-f2-win2', type: 'window', x: 640, y: 120, rotation: 0, width: 112 },
  ];

  const rooms2: RoomZone[] = [
    {
      id: 'demo-f2-r-sov1',
      name: 'Soverom 1',
      description: 'Hovedsoverom',
      color: ROOM_COLORS[3],
      x: 168,
      y: 128,
      width: 308,
      height: 384,
    },
    {
      id: 'demo-f2-r-kontor',
      name: 'Kontor / Gang',
      description: 'Hjemmekontor og trappegang',
      color: ROOM_COLORS[4],
      x: 484,
      y: 128,
      width: 308,
      height: 384,
    },
  ];

  const f2Sock1Id = 'demo-sym-f2-s1';
  const f2Sock2Id = 'demo-sym-f2-s2';
  const f2Switch1Id = 'demo-sym-f2-sw1';
  const f2Light1Id = 'demo-sym-f2-l1';
  const f2Sock3Id = 'demo-sym-f2-s3';
  const f2DataId = 'demo-sym-f2-data';
  const f2Switch2Id = 'demo-sym-f2-sw2';
  const f2Light2Id = 'demo-sym-f2-l2';

  const symbols2: PlacedSymbol[] = [
    {
      id: f2Sock1Id,
      symbolTypeId: 'double-socket-concealed',
      x: 164,
      y: 230,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K4', elNumber: '1508012', room: 'Soverom 1', heightCm: 20 },
      inspection: { status: 'pending' },
      checklist: { 'step-skjultanlegg': { completed: true, completedAt: now } },
    },
    {
      id: f2Sock2Id,
      symbolTypeId: 'double-socket-concealed',
      x: 164,
      y: 390,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K4', elNumber: '1508012', room: 'Soverom 1', heightCm: 20 },
      inspection: { status: 'pending' },
      checklist: { 'step-skjultanlegg': { completed: true, completedAt: now } },
    },
    {
      id: f2Switch1Id,
      symbolTypeId: 'single-switch-concealed',
      x: 476,
      y: 330,
      rotation: 270,
      scale: 1,
      metadata: { circuit: 'K4', elNumber: '1410701', room: 'Soverom 1', heightCm: 100 },
      inspection: { status: 'pending' },
      checklist: {},
    },
    {
      id: f2Light1Id,
      symbolTypeId: 'ceiling-light',
      x: 320,
      y: 305,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K4', elNumber: '3201105', room: 'Soverom 1', heightCm: 240 },
      inspection: { status: 'pending' },
      checklist: {},
    },
    {
      id: f2Sock3Id,
      symbolTypeId: 'double-socket-concealed',
      x: 792,
      y: 245,
      rotation: 180,
      scale: 1,
      metadata: { circuit: 'K4', elNumber: '1508012', room: 'Kontor / Gang', heightCm: 20 },
      inspection: { status: 'pending' },
      checklist: {},
    },
    {
      id: f2DataId,
      symbolTypeId: 'data-rj45',
      x: 792,
      y: 310,
      rotation: 180,
      scale: 1,
      metadata: {
        circuit: 'Data',
        boardId: symBoardId,
        elNumber: '6914210',
        room: 'Kontor / Gang',
        heightCm: 20,
        notes: 'Cat6A datapunkt ved skrivebord',
      },
      inspection: { status: 'pending' },
      checklist: {},
    },
    {
      id: f2Switch2Id,
      symbolTypeId: 'single-switch-concealed',
      x: 484,
      y: 330,
      rotation: 90,
      scale: 1,
      metadata: { circuit: 'K4', elNumber: '1410701', room: 'Kontor / Gang', heightCm: 100 },
      inspection: { status: 'pending' },
      checklist: {},
    },
    {
      id: f2Light2Id,
      symbolTypeId: 'ceiling-light',
      x: 640,
      y: 290,
      rotation: 0,
      scale: 1,
      metadata: { circuit: 'K4', elNumber: '3201105', room: 'Kontor / Gang', heightCm: 240 },
      inspection: { status: 'pending' },
      checklist: {},
    },
  ];

  const risers2: RiserPoint[] = [
    {
      id: riser2DownId,
      pairId: riserPairId,
      x: 515,
      y: 455,
      direction: 'down',
      label: 'S1',
      circuit: 'K4',
      boardId: symBoardId,
      note: 'Innkommende stigeledning fra Hovedfordeling (1. etasje)',
      linkedFloorId: floor1Id,
      syncPosition: true,
    },
  ];

  const connections2: Connection[] = [
    {
      id: 'demo-c2-1',
      fromSymbolId: riser2DownId,
      toSymbolId: f2Sock2Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 30,
      circuit: 'K4',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c2-2',
      fromSymbolId: f2Sock2Id,
      toSymbolId: f2Sock1Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 24,
      circuit: 'K4',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c2-3',
      fromSymbolId: riser2DownId,
      toSymbolId: f2Switch1Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -20,
      circuit: 'K4',
      cableType: 'IX 3G1,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c2-4',
      fromSymbolId: f2Switch1Id,
      toSymbolId: f2Light1Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -24,
      circuit: 'K4',
      cableType: 'IX 3G1,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c2-5',
      fromSymbolId: riser2DownId,
      toSymbolId: f2Switch2Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: 18,
      circuit: 'K4',
      cableType: 'IX 3G1,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c2-6',
      fromSymbolId: f2Switch2Id,
      toSymbolId: f2Light2Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -22,
      circuit: 'K4',
      cableType: 'IX 3G1,5 i 16mm K-rør',
      showLabel: false,
    },
    {
      id: 'demo-c2-7',
      fromSymbolId: riser2DownId,
      toSymbolId: f2Sock3Id,
      installationType: 'concealed',
      routingStyle: 'curved',
      curveOffset: -28,
      circuit: 'K4',
      cableType: 'IX 3G2,5 i 16mm K-rør',
      showLabel: false,
    },
  ];

  // Beregn perfekte plasseringer for tittelfelt og symbolliste innenfor utskriftsrammen
  const buildFloorWithOverlays = (draft: FloorPlan, approvedCount: number): FloorPlan => {
    const frame = computePrintFrameMetrics(draft, DEFAULT_PRINT_SETTINGS, 80, true);
    const overlays = computeDefaultSheetOverlayPositions(frame, approvedCount);
    return {
      ...draft,
      titleBlockPosition: overlays.titleBlockPosition,
      symbolLegendPosition: overlays.symbolLegendPosition,
    };
  };

  const floor1Rev1 = buildFloorWithOverlays(
    {
      id: floor1Id,
      name: '1. etasje',
      levelIndex: 0,
      originPoint: { ...sharedOrigin },
      walls: walls1.map((w) => ({ ...w, points: [...w.points] as [number, number, number, number] })),
      openings: openings1.map((o) => ({ ...o })),
      rooms: rooms1.map((r) => ({ ...r })),
      revisionClouds: [],
      symbols: baseSymbols1.map((s) => ({
        ...s,
        metadata: { ...s.metadata },
        inspection: { ...s.inspection },
        checklist: { ...s.checklist },
      })),
      connections: baseConnections1.map((c) => ({ ...c })),
      circuitPointers: circuitPointers1.map((p) => ({ ...p })),
      risers: risers1.map((r) => ({ ...r })),
      textNotes: [],
      titleBlockPosition: { x: 0, y: 0 },
      symbolLegendPosition: { x: 0, y: 0 },
    },
    1
  );

  const floor1Rev2 = buildFloorWithOverlays(
    {
      id: floor1Id,
      name: '1. etasje',
      levelIndex: 0,
      originPoint: { ...sharedOrigin },
      walls: walls1.map((w) => ({ ...w, points: [...w.points] as [number, number, number, number] })),
      openings: openings1.map((o) => ({ ...o })),
      rooms: rooms1.map((r) => ({ ...r })),
      revisionClouds: revisionCloudsRev2.map((c) => ({ ...c })),
      symbols: [...baseSymbols1, extraSocketRev2].map((s) => ({
        ...s,
        metadata: { ...s.metadata },
        inspection: { ...s.inspection },
        checklist: { ...s.checklist },
      })),
      connections: [...baseConnections1, extraConnRev2].map((c) => ({ ...c })),
      circuitPointers: circuitPointers1.map((p) => ({ ...p })),
      risers: risers1.map((r) => ({ ...r })),
      textNotes: textNotes1.map((t) => ({ ...t })),
      titleBlockPosition: { x: 0, y: 0 },
      symbolLegendPosition: { x: 0, y: 0 },
    },
    1
  );

  const floor2Base = buildFloorWithOverlays(
    {
      id: floor2Id,
      name: '2. etasje',
      levelIndex: 1,
      originPoint: { ...sharedOrigin },
      walls: walls2.map((w) => ({ ...w, points: [...w.points] as [number, number, number, number] })),
      openings: openings2.map((o) => ({ ...o })),
      rooms: rooms2.map((r) => ({ ...r })),
      revisionClouds: [],
      symbols: symbols2.map((s) => ({
        ...s,
        metadata: { ...s.metadata },
        inspection: { ...s.inspection },
        checklist: { ...s.checklist },
      })),
      connections: connections2.map((c) => ({ ...c })),
      circuitPointers: [],
      risers: risers2.map((r) => ({ ...r })),
      textNotes: [],
      titleBlockPosition: { x: 0, y: 0 },
      symbolLegendPosition: { x: 0, y: 0 },
    },
    1
  );

  const floor2Rev2: FloorPlan = {
    ...floor2Base,
    walls: floor2Base.walls.map((w) => ({
      ...w,
      points: [...w.points] as [number, number, number, number],
    })),
    openings: floor2Base.openings.map((o) => ({ ...o })),
    rooms: floor2Base.rooms.map((r) => ({ ...r })),
    symbols: floor2Base.symbols.map((s) => ({
      ...s,
      metadata: { ...s.metadata },
      inspection: { ...s.inspection },
      checklist: { ...s.checklist },
    })),
    connections: floor2Base.connections.map((c) => ({ ...c })),
    risers: floor2Base.risers.map((r) => ({ ...r })),
  };

  const rev1: Revision = {
    id: rev1Id,
    versionLabel: 'Rev 1.0',
    status: 'approved',
    createdAt: approvedDate,
    approvedAt: approvedDate,
    approvedBy: 'Ola Nordmann',
    changeDescription: 'Førstegangsprosjektering (grunnleveranse)',
    floors: [floor1Rev1, floor2Base],
  };

  const rev2: Revision = {
    id: rev2Id,
    versionLabel: 'Rev 1.1',
    status: 'draft',
    createdAt: now,
    changeDescription: 'Tillegg 1 – ekstra dobbel stikk ved TV-vegg i stue',
    floors: [floor1Rev2, floor2Rev2],
  };

  return {
    id: 'demo-installasjonsplan-project',
    settings: {
      companyName: 'Nordlys Elektro AS',
      projectName: 'Demoprosjekt – Enebolig Solbakken',
      projectNumber: '2026-0100',
      address: 'Solbakken 14, 0482 Oslo',
      customerName: 'Kari & Per Hansen',
      drawnBy: 'Ola Nordmann',
      checklistSteps: DEFAULT_CHECKLIST_STEPS.map((s) => ({ ...s })),
      printSettings: { ...DEFAULT_PRINT_SETTINGS },
    },
    revisions: [rev1, rev2],
    activeRevisionId: rev2Id,
    activeFloorId: floor1Id,
    customSymbols: [],
    updatedAt: now,
  };
}
