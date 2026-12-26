import React, { useMemo, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  ArrowUpRight,
  BookOpen,
  Box,
  BoxSelect,
  Camera,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Cloud,
  DoorOpen,
  ExternalLink,
  FileImage,
  Flame,
  FlipHorizontal2,
  ImagePlus,
  Info,
  Layers,
  LayoutGrid,
  ListChecks,
  Loader2,
  Package,
  PanelRight,
  PenLine,
  Plug,
  Plus,
  RotateCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  collectGenericPresets,
  getActiveFloorFromRevision,
  normalizeGenericCode,
  useProjectStore,
} from '../../store/useProjectStore';
import {
  findSymbolDefinition,
  getAllSymbols,
  isGenericBoxSymbol,
} from '../../data/symbols';
import {
  InspectionStatus,
  InstallationType,
  OrthogonalMode,
  RiserDirection,
  ROOM_COLORS,
  RoutingStyle,
  SYMBOL_PHOTO_CATEGORIES,
  SymbolPhoto,
  SymbolPhotoCategory,
  TextNoteBackground,
} from '../../types/project';
import {
  computeRoomAreaPx2,
  computeRoomPerimeterPx,
  computeWallArcLengthPx,
  findConnectedCircuitGroup,
  findRoomForSymbol,
  formatNorwegianDateTime,
  getRoomPolygonPoints,
  getSymbolOutwardNormal,
  getSymbolStackStepPx,
  resizeWallLength,
} from '../../utils/geometryUtils';
import { compressPhotoFile, getPhotoCategoryMeta } from '../../utils/photoReportUtils';
import {
  AlignMode,
  findCommonRoomForSymbols,
  formatMetersShort,
} from '../../utils/alignmentUtils';
import {
  computeHeatingCableMetrics,
  formatNoDecimal,
} from '../../utils/heatingCableUtils';
import {
  evaluateFloorSocketNorms,
  evaluateRoomSocketNorm,
} from '../../utils/bolignormUtils';
import {
  collectRevisionBoards,
  resolveRevisionBoardAssignments,
} from '../../utils/boardUtils';

type SymbolTab = 'details' | 'checklist' | 'inspection' | 'photos';

interface InspectorPanelProps {
  onOpenPhotoReport?: () => void;
  onOpenCircuitSchedule?: () => void;
  onOpenProductOrderList?: () => void;
  onOpenCompleteDoc?: () => void;
  onOpenAiWorkflow?: (tab?: 'export' | 'import') => void;
  onNotify?: (msg: string) => void;
  hiddenOnDesktop?: boolean;
  onHideDesktop?: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  onOpenPhotoReport,
  onOpenCircuitSchedule,
  onOpenProductOrderList,
  onOpenCompleteDoc,
  onOpenAiWorkflow,
  onNotify,
  hiddenOnDesktop = false,
  onHideDesktop,
}) => {
  const project = useProjectStore((s) => s.project);
  const selectedEntity = useProjectStore((s) => s.selectedEntity);
  const selectedSymbolIds = useProjectStore((s) => s.selectedSymbolIds);
  const viewSettings = useProjectStore((s) => s.viewSettings);
  const quickCheckMode = useProjectStore((s) => s.quickCheckMode);
  const diffMode = useProjectStore((s) => s.diffMode);

  const setSelectedEntity = useProjectStore((s) => s.setSelectedEntity);
  const setSelectedSymbolIds = useProjectStore((s) => s.setSelectedSymbolIds);
  const setActiveSymbolTypeId = useProjectStore((s) => s.setActiveSymbolTypeId);
  const startPlacingGenericCode = useProjectStore((s) => s.startPlacingGenericCode);
  const clearMultiSelection = useProjectStore((s) => s.clearMultiSelection);
  const alignSelectedSymbols = useProjectStore((s) => s.alignSelectedSymbols);
  const distributeSelectedSymbols = useProjectStore((s) => s.distributeSelectedSymbols);
  const distributeSelectedSymbolsInRoom = useProjectStore(
    (s) => s.distributeSelectedSymbolsInRoom
  );
  const batchUpdateSelectedSymbolsMetadata = useProjectStore(
    (s) => s.batchUpdateSelectedSymbolsMetadata
  );
  const deleteSelectedSymbols = useProjectStore((s) => s.deleteSelectedSymbols);
  const updateSymbol = useProjectStore((s) => s.updateSymbol);
  const replaceSymbolType = useProjectStore((s) => s.replaceSymbolType);
  const stackSymbolOutward = useProjectStore((s) => s.stackSymbolOutward);
  const updateSymbolMetadata = useProjectStore((s) => s.updateSymbolMetadata);
  const updateSymbolInspection = useProjectStore((s) => s.updateSymbolInspection);
  const toggleSymbolChecklist = useProjectStore((s) => s.toggleSymbolChecklist);
  const addSymbolPhoto = useProjectStore((s) => s.addSymbolPhoto);
  const updateSymbolPhoto = useProjectStore((s) => s.updateSymbolPhoto);
  const deleteSymbolPhoto = useProjectStore((s) => s.deleteSymbolPhoto);
  const rotateSymbol = useProjectStore((s) => s.rotateSymbol);
  const deleteSymbol = useProjectStore((s) => s.deleteSymbol);

  const updateWall = useProjectStore((s) => s.updateWall);
  const deleteWall = useProjectStore((s) => s.deleteWall);
  const updateOpening = useProjectStore((s) => s.updateOpening);
  const deleteOpening = useProjectStore((s) => s.deleteOpening);
  const updateRoom = useProjectStore((s) => s.updateRoom);
  const assignRoomToSymbolsInside = useProjectStore((s) => s.assignRoomToSymbolsInside);
  const deleteRoom = useProjectStore((s) => s.deleteRoom);
  const updateRevisionCloud = useProjectStore((s) => s.updateRevisionCloud);
  const deleteRevisionCloud = useProjectStore((s) => s.deleteRevisionCloud);
  const updateTextNote = useProjectStore((s) => s.updateTextNote);
  const deleteTextNote = useProjectStore((s) => s.deleteTextNote);
  const updateConnection = useProjectStore((s) => s.updateConnection);
  const deleteConnection = useProjectStore((s) => s.deleteConnection);
  const propagateCircuitToConnected = useProjectStore(
    (s) => s.propagateCircuitToConnected
  );
  const updateCircuitPointer = useProjectStore((s) => s.updateCircuitPointer);
  const deleteCircuitPointer = useProjectStore((s) => s.deleteCircuitPointer);
  const updateRiser = useProjectStore((s) => s.updateRiser);
  const deleteRiser = useProjectStore((s) => s.deleteRiser);
  const createMirrorForRiser = useProjectStore((s) => s.createMirrorForRiser);
  const setActiveFloor = useProjectStore((s) => s.setActiveFloor);
  const requestStageFocus = useProjectStore((s) => s.requestStageFocus);

  const setActiveProgressStep = useProjectStore((s) => s.setActiveProgressStep);
  const setQuickCheckMode = useProjectStore((s) => s.setQuickCheckMode);
  const updateViewSettings = useProjectStore((s) => s.updateViewSettings);

  const [activeTab, setActiveTab] = useState<SymbolTab>('details');
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [stackTargetSymbolId, setStackTargetSymbolId] = useState<string>('same');
  const [mirrorTargetFloorId, setMirrorTargetFloorId] = useState<string>('');
  const [photoUploadCategory, setPhotoUploadCategory] =
    useState<SymbolPhotoCategory>('mounted');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<SymbolPhoto | null>(null);
  const [swapPickerOpen, setSwapPickerOpen] = useState(false);
  const [swapSearch, setSwapSearch] = useState('');
  const [circuitPrompt, setCircuitPrompt] = useState<{
    entityId: string;
    startNodeIds: string[];
    excludeNodeId?: string;
    excludeConnectionId?: string;
    circuit: string;
    differingCount: number;
  } | null>(null);

  const activeRevision = useMemo(
    () =>
      project.revisions.find((r) => r.id === project.activeRevisionId) ||
      project.revisions[project.revisions.length - 1],
    [project.revisions, project.activeRevisionId]
  );

  const activeFloor = useMemo(
    () => getActiveFloorFromRevision(activeRevision, project.activeFloorId),
    [activeRevision, project.activeFloorId]
  );

  const revisionBoards = useMemo(
    () => collectRevisionBoards(activeRevision),
    [activeRevision]
  );

  const boardAssignments = useMemo(
    () => resolveRevisionBoardAssignments(activeRevision),
    [activeRevision]
  );

  const [batchBoardId, setBatchBoardId] = useState<string>('__KEEP__');
  const [batchCircuit, setBatchCircuit] = useState('');
  const [batchElNumber, setBatchElNumber] = useState('');
  const [batchRoom, setBatchRoom] = useState('');
  const [batchHeightCm, setBatchHeightCm] = useState('');
  const [batchChangeTag, setBatchChangeTag] = useState('');
  const [batchAllFloorsSameType, setBatchAllFloorsSameType] = useState(false);

  const multiSelectedSymbols = useMemo(
    () =>
      selectedSymbolIds.length >= 2
        ? activeFloor.symbols.filter((s) => selectedSymbolIds.includes(s.id))
        : [],
    [activeFloor.symbols, selectedSymbolIds]
  );

  const commonMultiRoom = useMemo(
    () =>
      multiSelectedSymbols.length >= 2
        ? findCommonRoomForSymbols(multiSelectedSymbols, activeFloor.rooms || [])
        : null,
    [multiSelectedSymbols, activeFloor.rooms]
  );

  const sameTypeMultiInfo = useMemo(() => {
    if (multiSelectedSymbols.length < 2) return null;
    const firstTypeId = multiSelectedSymbols[0].symbolTypeId;
    if (!multiSelectedSymbols.every((s) => s.symbolTypeId === firstTypeId)) return null;
    const firstCode = isGenericBoxSymbol(firstTypeId)
      ? normalizeGenericCode(multiSelectedSymbols[0].metadata.customLetter)
      : '';
    const allSameCode =
      isGenericBoxSymbol(firstTypeId) &&
      Boolean(firstCode) &&
      multiSelectedSymbols.every(
        (s) => normalizeGenericCode(s.metadata.customLetter) === firstCode
      );
    const matchesSym = (s: { symbolTypeId: string; metadata: { customLetter?: string } }) =>
      s.symbolTypeId === firstTypeId &&
      (!allSameCode || normalizeGenericCode(s.metadata.customLetter) === firstCode);

    const floorMatching = activeFloor.symbols.filter(matchesSym);
    const allFloorsCount = activeRevision.floors.reduce(
      (sum, fl) => sum + fl.symbols.filter(matchesSym).length,
      0
    );
    const def = findSymbolDefinition(firstTypeId, project.customSymbols);
    const typeName = allSameCode
      ? `[${firstCode}] ${multiSelectedSymbols[0].metadata.customLabel || 'Firkantsymbol'}`
      : def?.name || firstTypeId;

    return {
      symbolTypeId: firstTypeId,
      typeName,
      floorMatchingIds: floorMatching.map((s) => s.id),
      floorCount: floorMatching.length,
      allFloorsCount,
      canExpandOnFloor: floorMatching.length > multiSelectedSymbols.length,
    };
  }, [multiSelectedSymbols, activeFloor.symbols, activeRevision.floors, project.customSymbols]);

  if (diffMode.enabled) return null;

  const isReadOnly = activeRevision.status === 'approved';
  const pixelsPerMeter = activeFloor.background?.pixelsPerMeter || 80;

  const selectedSymbol =
    selectedEntity?.type === 'symbol'
      ? activeFloor.symbols.find((s) => s.id === selectedEntity.id)
      : undefined;
  const selectedWall =
    selectedEntity?.type === 'wall'
      ? activeFloor.walls.find((w) => w.id === selectedEntity.id)
      : undefined;
  const selectedOpening =
    selectedEntity?.type === 'opening'
      ? activeFloor.openings.find((o) => o.id === selectedEntity.id)
      : undefined;
  const selectedRoom =
    selectedEntity?.type === 'room'
      ? (activeFloor.rooms || []).find((r) => r.id === selectedEntity.id)
      : undefined;
  const selectedCloud =
    selectedEntity?.type === 'cloud'
      ? activeFloor.revisionClouds.find((c) => c.id === selectedEntity.id)
      : undefined;
  const selectedConnection =
    selectedEntity?.type === 'connection'
      ? activeFloor.connections.find((c) => c.id === selectedEntity.id)
      : undefined;
  const selectedPointer =
    selectedEntity?.type === 'circuitPointer'
      ? activeFloor.circuitPointers.find((p) => p.id === selectedEntity.id)
      : undefined;
  const selectedRiser =
    selectedEntity?.type === 'riser'
      ? activeFloor.risers.find((r) => r.id === selectedEntity.id)
      : undefined;
  const selectedTextNote =
    selectedEntity?.type === 'textNote'
      ? (activeFloor.textNotes || []).find((t) => t.id === selectedEntity.id)
      : undefined;

  const hasSelection = Boolean(
    selectedSymbol ||
      selectedWall ||
      selectedOpening ||
      selectedRoom ||
      selectedCloud ||
      selectedConnection ||
      selectedPointer ||
      selectedRiser ||
      selectedTextNote
  );

  const totalSymbols = activeFloor.symbols.length;
  const passCount = activeFloor.symbols.filter((s) => s.inspection.status === 'pass').length;
  const failCount = activeFloor.symbols.filter((s) => s.inspection.status === 'fail').length;
  const pendingCount = totalSymbols - passCount - failCount;

  const triggerCircuitPropagateCheck = (
    entityId: string,
    startNodeIds: string[],
    nextCircuit: string,
    opts?: { excludeNodeId?: string; excludeConnectionId?: string }
  ) => {
    const group = findConnectedCircuitGroup(activeFloor, startNodeIds, {
      excludeNodeId: opts?.excludeNodeId,
      excludeConnectionId: opts?.excludeConnectionId,
      targetCircuit: nextCircuit,
    });
    if (group.differingElementCount > 0) {
      setCircuitPrompt({
        entityId,
        startNodeIds,
        excludeNodeId: opts?.excludeNodeId,
        excludeConnectionId: opts?.excludeConnectionId,
        circuit: nextCircuit,
        differingCount: group.differingElementCount,
      });
    } else if (circuitPrompt?.entityId === entityId) {
      setCircuitPrompt(null);
    }
  };

  const renderCircuitPropagateBanner = (entityId: string) => {
    if (!circuitPrompt || circuitPrompt.entityId !== entityId || isReadOnly) {
      return null;
    }
    const labelCircuit = circuitPrompt.circuit.trim() || '(tom)';
    return (
      <div className="p-3 rounded-xl bg-blue-50 border border-blue-300 space-y-2 shadow-sm">
        <div className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
          <Spline className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          Endre kurs på sammenkoblede komponenter?
        </div>
        <p className="text-[11px] text-blue-900/90 leading-snug">
          Fant <strong>{circuitPrompt.differingCount}</strong>{' '}
          {circuitPrompt.differingCount === 1
            ? 'sammenkoblet komponent/kabel'
            : 'sammenkoblede komponenter og kabler'}
          . Vil du sette kurs <strong>«{labelCircuit}»</strong> på alle sammenkoblede?{' '}
          <span className="text-blue-700/80">(Tilkoblinger via sikringsskap ignoreres.)</span>
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const updated = propagateCircuitToConnected(
                circuitPrompt.startNodeIds,
                circuitPrompt.circuit,
                circuitPrompt.excludeConnectionId
              );
              setCircuitPrompt(null);
              onNotify?.(
                `Oppdaterte kurs til «${labelCircuit}» på ${updated} sammenkoblede komponenter og kabler (sikringsskap ignorert).`
              );
            }}
            className="flex-1 py-1.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition"
          >
            Ja, oppdater alle ({circuitPrompt.differingCount})
          </button>
          <button
            type="button"
            onClick={() => setCircuitPrompt(null)}
            className="py-1.5 px-2.5 rounded-lg border border-blue-200 bg-white hover:bg-blue-100/50 text-blue-900 text-xs font-semibold transition"
          >
            Kun denne
          </button>
        </div>
      </div>
    );
  };
  const totalRevisionPhotos = activeRevision.floors.reduce(
    (sum, fl) =>
      sum + fl.symbols.reduce((sSum, sym) => sSum + (sym.photos?.length || 0), 0),
    0
  );

  const handlePhotoFilesSelected = async (
    symbolId: string,
    files: FileList | null
  ) => {
    if (!files || files.length === 0 || isReadOnly) return;
    setPhotoUploading(true);
    try {
      for (const file of Array.from(files)) {
        const compressed = await compressPhotoFile(file, 1200, 0.76);
        addSymbolPhoto(symbolId, {
          dataUrl: compressed,
          category: photoUploadCategory,
          caption: '',
          fileName: file.name,
        });
      }
    } finally {
      setPhotoUploading(false);
    }
  };

  if (multiSelectedSymbols.length >= 2 && !diffMode.enabled) {
    const runAlign = (mode: AlignMode, label: string) => {
      const n = alignSelectedSymbols(mode);
      if (n > 0) onNotify?.(`Justerte ${n} symboler (${label}).`);
    };

    const runDistribute = (axis: 'horizontal' | 'vertical') => {
      const res = distributeSelectedSymbols(axis);
      if (res) {
        onNotify?.(
          `Fordelte ${res.count} symboler ${
            axis === 'horizontal' ? 'vannrett' : 'loddrett'
          } (${formatMetersShort(res.spacingPx, pixelsPerMeter)} c/c).`
        );
      }
    };

    const runRoomSym = (axis: 'horizontal' | 'vertical') => {
      const res = distributeSelectedSymbolsInRoom(axis);
      if (res) {
        onNotify?.(
          `Symmetrisk i «${res.roomName}» ${
            axis === 'horizontal' ? 'vannrett' : 'loddrett'
          }: ${formatMetersShort(res.edgePx, pixelsPerMeter)} fra vegg, ${formatMetersShort(
            res.spacingPx,
            pixelsPerMeter
          )} c/c.`
        );
      }
    };

    const applyBatchMeta = () => {
      const partial: Record<string, string | number | null | undefined> = {};
      if (batchElNumber.trim()) partial.elNumber = batchElNumber.trim();
      if (batchCircuit.trim()) partial.circuit = batchCircuit.trim();
      if (batchRoom.trim()) partial.room = batchRoom.trim();
      if (batchHeightCm.trim()) {
        const h = Number(batchHeightCm);
        if (Number.isFinite(h) && h >= 0) partial.heightCm = Math.round(h);
      }
      if (batchChangeTag.trim()) partial.changeTag = batchChangeTag.trim();
      if (batchBoardId === '__AUTO__') partial.boardId = null;
      else if (batchBoardId !== '__KEEP__') partial.boardId = batchBoardId;

      if (Object.keys(partial).length === 0) return;
      const useAllFloors = Boolean(
        batchAllFloorsSameType &&
          sameTypeMultiInfo &&
          sameTypeMultiInfo.allFloorsCount > sameTypeMultiInfo.floorCount
      );
      const n = batchUpdateSelectedSymbolsMetadata(partial, {
        applyToAllFloorsSameType: useAllFloors,
      });
      if (n > 0) {
        setBatchElNumber('');
        setBatchCircuit('');
        setBatchRoom('');
        setBatchHeightCm('');
        setBatchChangeTag('');
        setBatchBoardId('__KEEP__');
        setBatchAllFloorsSameType(false);
        onNotify?.(
          useAllFloors
            ? `Oppdaterte felles verdier på alle ${n} stk «${sameTypeMultiInfo?.typeName}» på tvers av alle etasjer.`
            : `Oppdaterte felles verdier på ${n} merkede symboler.`
        );
      }
    };

    return (
      <aside
        className={`${
          hiddenOnDesktop ? 'hidden' : 'hidden lg:flex'
        } lg:w-80 bg-white/90 backdrop-blur-md border-l border-slate-200/80 flex-col h-full shrink-0`}
      >
        <div className="px-4 py-3 border-b border-slate-200/80 bg-blue-50/50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-100/80 text-blue-600 flex items-center justify-center shrink-0">
              <BoxSelect className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-slate-900">
                {multiSelectedSymbols.length} symboler valgt
              </h2>
              <p className="text-[11px] text-slate-500">
                Dra gruppen samlet eller juster under
              </p>
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            {onHideDesktop && (
              <button
                type="button"
                onClick={onHideDesktop}
                className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 transition"
                title="Skjul høyre panel"
                aria-label="Skjul høyre panel"
              >
                <PanelRight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => clearMultiSelection()}
              className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 transition"
              title="Avslutt flervalg (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 1-klikks «Merk alle av samme sort» når 2+ av samme symboltype er valgt */}
          {sameTypeMultiInfo && (
            <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200 space-y-2">
              <div className="text-xs font-bold text-blue-950 flex items-center justify-between gap-1.5">
                <span className="truncate">Samme type: {sameTypeMultiInfo.typeName}</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-800 shrink-0">
                  {multiSelectedSymbols.length}/{sameTypeMultiInfo.floorCount}
                </span>
              </div>
              {sameTypeMultiInfo.canExpandOnFloor ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSymbolIds(sameTypeMultiInfo.floorMatchingIds);
                    onNotify?.(
                      `Merket alle ${sameTypeMultiInfo.floorCount} stk «${sameTypeMultiInfo.typeName}» på ${activeFloor.name}.`
                    );
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
                >
                  <BoxSelect className="w-3.5 h-3.5" />
                  Merk alle av samme sort ({sameTypeMultiInfo.floorCount} stk)
                </button>
              ) : (
                <p className="text-[11px] text-blue-900/80 leading-snug">
                  Alle {sameTypeMultiInfo.floorCount} stk på {activeFloor.name} er merket. Du kan nå
                  endre f.eks. El-nr eller høyde samlet nedenfor.
                </p>
              )}
            </div>
          )}

          {/* Juster på linje (6-veis) */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Juster på linje
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => runAlign('left', 'venstre')}
                className="py-2 px-2 rounded-xl border border-slate-200 bg-white hover:bg-blue-50/70 hover:border-blue-300 text-slate-700 hover:text-blue-900 text-xs font-semibold flex flex-col items-center gap-1 transition disabled:opacity-40"
                title="Juster langs venstre kant (min X)"
              >
                <AlignStartVertical className="w-4 h-4 text-blue-600" />
                <span>Venstre</span>
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => runAlign('centerX', 'loddrett linje')}
                className="py-2 px-2 rounded-xl border border-blue-200 bg-blue-50/60 hover:bg-blue-100/70 text-blue-900 text-xs font-bold flex flex-col items-center gap-1 transition disabled:opacity-40"
                title="Juster på felles loddrett midtlinje (X)"
              >
                <AlignCenterVertical className="w-4 h-4 text-blue-600" />
                <span>Midt ↕</span>
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => runAlign('right', 'høyre')}
                className="py-2 px-2 rounded-xl border border-slate-200 bg-white hover:bg-blue-50/70 hover:border-blue-300 text-slate-700 hover:text-blue-900 text-xs font-semibold flex flex-col items-center gap-1 transition disabled:opacity-40"
                title="Juster langs høyre kant (maks X)"
              >
                <AlignEndVertical className="w-4 h-4 text-blue-600" />
                <span>Høyre</span>
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => runAlign('top', 'topp')}
                className="py-2 px-2 rounded-xl border border-slate-200 bg-white hover:bg-blue-50/70 hover:border-blue-300 text-slate-700 hover:text-blue-900 text-xs font-semibold flex flex-col items-center gap-1 transition disabled:opacity-40"
                title="Juster langs øvre linje (min Y)"
              >
                <AlignStartHorizontal className="w-4 h-4 text-blue-600" />
                <span>Topp</span>
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => runAlign('centerY', 'vannrett linje')}
                className="py-2 px-2 rounded-xl border border-blue-200 bg-blue-50/60 hover:bg-blue-100/70 text-blue-900 text-xs font-bold flex flex-col items-center gap-1 transition disabled:opacity-40"
                title="Juster på felles vannrett midtlinje (Y)"
              >
                <AlignCenterHorizontal className="w-4 h-4 text-blue-600" />
                <span>Midt ↔</span>
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => runAlign('bottom', 'bunn')}
                className="py-2 px-2 rounded-xl border border-slate-200 bg-white hover:bg-blue-50/70 hover:border-blue-300 text-slate-700 hover:text-blue-900 text-xs font-semibold flex flex-col items-center gap-1 transition disabled:opacity-40"
                title="Juster langs nedre linje (maks Y)"
              >
                <AlignEndHorizontal className="w-4 h-4 text-blue-600" />
                <span>Bunn</span>
              </button>
            </div>
          </div>

          {/* Symmetrisk fordeling */}
          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Symmetrisk fordeling (lik c/c)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isReadOnly || multiSelectedSymbols.length < 3}
                onClick={() => runDistribute('horizontal')}
                className="py-2 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-blue-50/70 hover:border-blue-300 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed"
                title="Fordel med eksakt lik avstand vannrett (krever minst 3 symboler)"
              >
                <AlignHorizontalDistributeCenter className="w-4 h-4 text-blue-600" />
                <span>Fordel ↔</span>
              </button>
              <button
                type="button"
                disabled={isReadOnly || multiSelectedSymbols.length < 3}
                onClick={() => runDistribute('vertical')}
                className="py-2 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-blue-50/70 hover:border-blue-300 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed"
                title="Fordel med eksakt lik avstand loddrett (krever minst 3 symboler)"
              >
                <AlignVerticalDistributeCenter className="w-4 h-4 text-blue-600" />
                <span>Fordel ↕</span>
              </button>
            </div>
            {multiSelectedSymbols.length < 3 && (
              <p className="text-[11px] text-slate-500">
                Velg minst 3 symboler for å fordele lik avstand mellom ytterpunktene.
              </p>
            )}

            {commonMultiRoom && (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  Symmetri i «{commonMultiRoom.name}»
                </div>
                <p className="text-[11px] text-slate-600 leading-snug">
                  Plasserer punktene med <strong>½ c/c fra vegg</strong> og{' '}
                  <strong>1 c/c mellom punktene</strong>.
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => runRoomSym('horizontal')}
                    className="py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
                  >
                    Rom ↔
                  </button>
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => runRoomSym('vertical')}
                    className="py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
                  >
                    Rom ↕
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Masseendring av felles verdier */}
          <div className="space-y-2.5 border-t border-slate-200 pt-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Endre felles verdier på alle ({multiSelectedSymbols.length})
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Varenummer (El-nr)
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={batchElNumber}
                onChange={(e) => setBatchElNumber(e.target.value)}
                placeholder="f.eks. 1508012"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Kurs
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={batchCircuit}
                  onChange={(e) => setBatchCircuit(e.target.value)}
                  placeholder="f.eks. K1"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Høyde (cm)
                </label>
                <input
                  type="number"
                  disabled={isReadOnly}
                  value={batchHeightCm}
                  onChange={(e) => setBatchHeightCm(e.target.value)}
                  placeholder="f.eks. 240"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Rom
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={batchRoom}
                  onChange={(e) => setBatchRoom(e.target.value)}
                  placeholder="f.eks. Stue"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tilleggsmerking
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={batchChangeTag}
                  onChange={(e) => setBatchChangeTag(e.target.value)}
                  placeholder="f.eks. Tillegg 1"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            {revisionBoards.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sikringsskap / Fordeling
                </label>
                <select
                  disabled={isReadOnly}
                  value={batchBoardId}
                  onChange={(e) => setBatchBoardId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="__KEEP__">– Ikke endre skap –</option>
                  <option value="__AUTO__">Automatisk (arves fra kurspeker / kabel)</option>
                  {revisionBoards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.floorName})
                    </option>
                  ))}
                </select>
              </div>
            )}
            {sameTypeMultiInfo &&
              sameTypeMultiInfo.allFloorsCount > sameTypeMultiInfo.floorCount && (
                <label className="flex items-start gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isReadOnly}
                    checked={batchAllFloorsSameType}
                    onChange={(e) => setBatchAllFloorsSameType(e.target.checked)}
                    className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 shrink-0"
                  />
                  <span>
                    Oppdater alle <strong>{sameTypeMultiInfo.allFloorsCount} stk</strong> av denne
                    typen på tvers av <strong>alle etasjer</strong>
                  </span>
                </label>
              )}
            <button
              type="button"
              disabled={
                isReadOnly ||
                (!batchElNumber.trim() &&
                  !batchCircuit.trim() &&
                  !batchRoom.trim() &&
                  !batchHeightCm.trim() &&
                  !batchChangeTag.trim() &&
                  batchBoardId === '__KEEP__')
              }
              onClick={applyBatchMeta}
              className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-40"
            >
              {batchAllFloorsSameType &&
              sameTypeMultiInfo &&
              sameTypeMultiInfo.allFloorsCount > sameTypeMultiInfo.floorCount
                ? `Bruk på alle ${sameTypeMultiInfo.allFloorsCount} stk (alle etasjer)`
                : `Bruk på alle ${multiSelectedSymbols.length} symboler`}
            </button>
          </div>

          <div className="border-t border-slate-200 pt-3">
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                const removed = deleteSelectedSymbols();
                if (removed > 0) {
                  onNotify?.(
                    `Slettet ${removed} merkede symboler (Ctrl+Z for å angre).`
                  );
                }
              }}
              className="w-full py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <Trash2 className="w-4 h-4" />
              Slett alle {multiSelectedSymbols.length} valgte
            </button>
          </div>
        </div>
      </aside>
    );
  }

  if (!hasSelection) {
    return (
      <aside
        className={`${
          hiddenOnDesktop ? 'hidden' : 'hidden lg:flex'
        } flex-col w-80 bg-white/90 backdrop-blur-md border-l border-slate-200/80 shrink-0 z-20 overflow-y-auto`}
      >
        <div className="px-4 py-3 border-b border-slate-200/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-slate-500 shrink-0" />
            <h2 className="font-bold text-sm text-slate-900">Prosjektstatus</h2>
          </div>
          {onHideDesktop && (
            <button
              type="button"
              onClick={onHideDesktop}
              className="p-1 -mr-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
              title="Skjul høyre panel"
              aria-label="Skjul høyre panel"
            >
              <PanelRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-4 space-y-5">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              {activeFloor.name} ({totalSymbols} pkt · {activeFloor.connections.length} kabler)
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 py-2">
                <div className="text-lg font-bold text-emerald-700">{passCount}</div>
                <div className="text-[10px] font-medium text-emerald-800">Godkjent</div>
              </div>
              <div className="rounded-lg bg-red-50 border border-red-200 py-2">
                <div className="text-lg font-bold text-red-700">{failCount}</div>
                <div className="text-[10px] font-medium text-red-800">Avvik</div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 py-2">
                <div className="text-lg font-bold text-slate-700">{pendingCount}</div>
                <div className="text-[10px] font-medium text-slate-600">Ikke målt</div>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Fremdrift per sjekklistepunkt
              </span>
            </div>
            <div className="space-y-2">
              {project.settings.checklistSteps.map((step) => {
                const done = activeFloor.symbols.filter(
                  (s) => s.checklist[step.id]?.completed
                ).length;
                const pct = totalSymbols > 0 ? Math.round((done / totalSymbols) * 100) : 0;
                const isActiveStep =
                  viewSettings.showProgress &&
                  viewSettings.activeProgressStepId === step.id;

                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => {
                      if (isActiveStep) {
                        setActiveProgressStep(null);
                      } else {
                        setActiveProgressStep(step.id);
                      }
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border transition ${
                      isActiveStep
                        ? 'border-blue-400 bg-blue-50/70 shadow-sm'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: step.color }}
                        />
                        {step.label}
                      </span>
                      <span className="text-slate-600 font-medium tabular-nums">
                        {done}/{totalSymbols} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: step.color,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {viewSettings.activeProgressStepId && !isReadOnly && (
              <button
                type="button"
                onClick={() => setQuickCheckMode(!quickCheckMode)}
                className={`mt-3 w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  quickCheckMode
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {quickCheckMode
                  ? 'Hurtigavkryssing PÅ (klikk for å slå av)'
                  : 'Aktiver Hurtigavkryssing på tegning'}
              </button>
            )}
          </div>

          {/* Bolignorm-sjekk (NEK 400-8-823) – Stikkontakter per romsone */}
          {(() => {
            const roomChecks = evaluateFloorSocketNorms(
              activeFloor,
              pixelsPerMeter,
              project.customSymbols
            );
            const knownChecks = roomChecks.filter((r) => r.status !== 'unknown');
            const okCount = knownChecks.filter((r) => r.status === 'ok').length;
            const missingTotal = knownChecks.filter((r) => r.status === 'missing').length;
            const allOk = knownChecks.length > 0 && missingTotal === 0;

            return (
              <div
                className={`rounded-xl border p-3 space-y-2 ${
                  allOk
                    ? 'bg-emerald-50/60 border-emerald-200'
                    : missingTotal > 0
                    ? 'bg-amber-50/70 border-amber-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Plug
                      className={`w-3.5 h-3.5 shrink-0 ${
                        allOk
                          ? 'text-emerald-600'
                          : missingTotal > 0
                          ? 'text-amber-600'
                          : 'text-slate-500'
                      }`}
                    />
                    <span>Bolignorm-sjekk (NEK 400)</span>
                  </div>
                  {knownChecks.length > 0 && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                        allOk
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-200/90 text-amber-950'
                      }`}
                    >
                      {allOk
                        ? `✓ ${okCount}/${knownChecks.length} rom OK`
                        : `${okCount}/${knownChecks.length} rom OK`}
                    </span>
                  )}
                </div>

                {roomChecks.length === 0 ? (
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Tegn romsoner (<strong>Rom · B</strong>) og gi dem navn (f.eks.{' '}
                    <em>Stue</em>, <em>Soverom 1</em>, <em>Kjøkken</em>, <em>Bad</em>) for
                    automatisk kontroll av stikkontakter iht. NEK 400-8-823.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {roomChecks.map((rc) => {
                      const roomObj = (activeFloor.rooms || []).find(
                        (r) => r.id === rc.roomId
                      );
                      return (
                        <button
                          key={rc.roomId}
                          type="button"
                          onClick={() => {
                            if (roomObj) {
                              requestStageFocus(
                                roomObj.x + roomObj.width / 2,
                                roomObj.y + roomObj.height / 2,
                                1.0
                              );
                              if (!viewSettings.lockArchitecture) {
                                setSelectedEntity({ type: 'room', id: roomObj.id });
                              }
                            }
                          }}
                          className="w-full text-left px-2.5 py-2 rounded-lg bg-white border border-slate-200/90 hover:border-blue-300 transition flex items-center justify-between gap-2"
                          title={`${rc.classification.label}: ${rc.ruleSummary}`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 truncate">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: rc.roomColor }}
                              />
                              <span className="truncate">{rc.roomName}</span>
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {rc.classification.label} ·{' '}
                              {rc.areaM2.toFixed(1).replace('.', ',')} m²
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            {rc.requiredOutlets !== null ? (
                              <>
                                <div className="text-xs font-bold tabular-nums text-slate-900">
                                  {rc.actualOutlets} / {rc.requiredOutlets} uttak
                                </div>
                                <div
                                  className={`text-[10px] font-bold ${
                                    rc.status === 'ok'
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {rc.status === 'ok'
                                    ? '✓ OK'
                                    : `Mangler ${rc.missingOutlets}`}
                                </div>
                              </>
                            ) : (
                              <div className="text-[10px] font-semibold text-slate-400">
                                {rc.actualOutlets} uttak · Ukjent type
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                    <div className="text-[10px] text-slate-500 leading-snug pt-0.5">
                      Dobbel stikk = 2 uttak, enkel = 1 uttak. Minstekrav iht. NEK 400-8-823.
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Schedules & Order Lists quick cards */}
          {(onOpenCircuitSchedule || onOpenProductOrderList) && (
            <div className="rounded-xl bg-slate-50/80 border border-slate-200/90 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <ListChecks className="w-3.5 h-3.5 text-blue-600" />
                Lister &amp; Dokumentasjon
              </div>
              {onOpenCompleteDoc && (
                <button
                  type="button"
                  onClick={onOpenCompleteDoc}
                  className="w-full py-2 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Samlet dokumentasjon (PDF)
                </button>
              )}
              <div className="grid grid-cols-2 gap-1.5">
                {onOpenCircuitSchedule && (
                  <button
                    type="button"
                    onClick={onOpenCircuitSchedule}
                    className="py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100/80 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1 transition"
                  >
                    <ListChecks className="w-3.5 h-3.5 text-slate-500" />
                    Kursliste
                  </button>
                )}
                {onOpenProductOrderList && (
                  <button
                    type="button"
                    onClick={onOpenProductOrderList}
                    className="py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100/80 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1 transition"
                  >
                    <Package className="w-3.5 h-3.5 text-slate-500" />
                    Bestilling
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  updateViewSettings({ showSymbolLegend: !viewSettings.showSymbolLegend })
                }
                className={`w-full py-1.5 px-2 rounded-lg border text-xs font-semibold transition ${
                  viewSettings.showSymbolLegend
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100/80'
                }`}
              >
                {viewSettings.showSymbolLegend
                  ? '✓ Symbolliste vises på tegning'
                  : 'Legg til symbolliste på tegning'}
              </button>
              {onOpenAiWorkflow && (
                <button
                  type="button"
                  onClick={() => onOpenAiWorkflow('export')}
                  className="w-full py-1.5 px-2 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100/80 text-blue-900 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  KI-assistent (Eksporter / Importer)
                </button>
              )}
            </div>
          )}

          {/* Photo documentation summary card */}
          {onOpenPhotoReport && (
            <div className="rounded-xl bg-slate-50/80 border border-slate-200/90 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-slate-500" />
                  Bildedokumentasjon
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                  {totalRevisionPhotos} bilder
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">
                {totalRevisionPhotos > 0
                  ? 'Hent ut komplett bilderapport (PDF/utskrift) med byggskisse og plassering for hvert bilde.'
                  : 'Klikk på et symbol i tegningen og åpne Bilder-fanen for å legge inn foto av montering eller målinger.'}
              </p>
              <button
                type="button"
                onClick={onOpenPhotoReport}
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100/80 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <FileImage className="w-3.5 h-3.5 text-slate-500" />
                Åpne bilderapport
              </button>
            </div>
          )}

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-blue-600" />
              Tips på byggeplass
            </div>
            <p className="leading-relaxed">
              Hurtigtaster: <kbd className="px-1 py-0.5 bg-white border rounded text-[10px]">V</kbd> Velg,{' '}
              <kbd className="px-1 py-0.5 bg-white border rounded text-[10px]">K</kbd> Kabling,{' '}
              <kbd className="px-1 py-0.5 bg-white border rounded text-[10px]">P</kbd> Kurspeker,{' '}
              <kbd className="px-1 py-0.5 bg-white border rounded text-[10px]">S</kbd> Rev.sky,{' '}
              <kbd className="px-1 py-0.5 bg-white border rounded text-[10px]">R</kbd> Roter,{' '}
              <kbd className="px-1 py-0.5 bg-white border rounded text-[10px]">F</kbd> Snu 180°. Trykk{' '}
              <kbd className="px-1 py-0.5 bg-white border rounded text-[10px]">?</kbd> for alle snarveier.
            </p>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside
      className={`fixed inset-x-0 bottom-0 safe-bottom-sheet ${
        mobileExpanded
          ? 'max-h-[76vh] [@media(max-height:640px)]:max-h-[84dvh]'
          : 'max-h-[45vh] [@media(max-height:640px)]:max-h-[62dvh]'
      } lg:max-h-none lg:[@media(max-height:640px)]:max-h-none lg:static lg:h-full lg:w-80 bg-white/80 backdrop-blur-[2px] lg:bg-white/90 lg:backdrop-blur-md border-t lg:border-t-0 lg:border-l border-slate-200/80 ${
        hiddenOnDesktop ? 'flex lg:hidden' : 'flex'
      } flex-col [@media(max-height:640px)]:overflow-y-auto overscroll-contain z-30 shadow-2xl lg:shadow-none rounded-t-2xl lg:rounded-none shrink-0 transition-[max-height] duration-200`}
    >
      {/* Mobile drag bar + 1-tap height toggle (Halv skjerm <-> Utvid) so user can always see the drawing behind/above */}
      <button
        type="button"
        onClick={() => setMobileExpanded((v) => !v)}
        className="lg:hidden w-full flex items-center justify-center gap-2 pt-2 pb-1.5 px-4 text-[11px] font-semibold text-slate-500 active:bg-slate-100/60 rounded-t-2xl shrink-0"
        title={mobileExpanded ? 'Reduser til halv skjerm' : 'Utvid meny for mer plass'}
      >
        <span className="w-9 h-1 rounded-full bg-slate-300" />
        <span className="text-[10px] text-slate-500">
          {mobileExpanded ? '▼ Halv skjerm' : '▲ Utvid'}
        </span>
      </button>

      {/* Top quick toggle: suppress auto-opening inspector on placement + desktop hide panel button */}
      {(selectedSymbol ||
        selectedOpening ||
        selectedConnection ||
        selectedPointer ||
        selectedRiser) ? (
        <div className="px-4 py-1.5 border-b border-slate-200/80 bg-blue-50/70 flex items-center justify-between gap-2 shrink-0">
          <label className="flex items-center gap-2 cursor-pointer min-w-0">
            <input
              type="checkbox"
              checked={Boolean(viewSettings.suppressInspectorOnPlace)}
              onChange={(e) =>
                updateViewSettings({
                  suppressInspectorOnPlace: e.target.checked,
                })
              }
              className="w-4 h-4 rounded accent-blue-600 shrink-0"
            />
            <span className="text-xs font-medium text-slate-800 leading-snug">
              Ikke vis automatisk ved plassering
            </span>
          </label>
          {onHideDesktop && (
            <button
              type="button"
              onClick={onHideDesktop}
              className="hidden lg:inline-flex p-1 -mr-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/80 transition shrink-0"
              title="Skjul høyre panel"
              aria-label="Skjul høyre panel"
            >
              <PanelRight className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        onHideDesktop && (
          <div className="hidden lg:flex items-center justify-between px-4 py-1.5 border-b border-slate-200/80 bg-slate-50/70 shrink-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Inspektør
            </span>
            <button
              type="button"
              onClick={onHideDesktop}
              className="p-1 -mr-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
              title="Skjul høyre panel"
              aria-label="Skjul høyre panel"
            >
              <PanelRight className="w-4 h-4" />
            </button>
          </div>
        )
      )}

      {/* SYMBOL INSPECTOR */}
      {selectedSymbol && (
        <>
          {(() => {
            const def = findSymbolDefinition(
              selectedSymbol.symbolTypeId,
              project.customSymbols
            );
            const isBoard = selectedSymbol.symbolTypeId === 'distribution-board';
            const boardDims = selectedSymbol.metadata.dimensionsMm ||
              def?.defaultDimensionsMm || {
                widthMm: 600,
                depthMm: 220,
                heightMm: 1000,
              };

            return (
              <>
                {/* Header */}
                <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {def && (
                      <img
                        src={def.dataUrl}
                        alt={def.name}
                        className="w-8 h-8 rounded-lg border border-slate-200 p-0.5 bg-slate-50 symbol-preview-chip shrink-0 object-contain"
                      />
                    )}
                    <div className="min-w-0">
                      <h2 className="font-bold text-sm text-slate-900 truncate">
                        {def?.name || selectedSymbol.symbolTypeId}
                      </h2>
                      <p className="text-[11px] text-slate-500 truncate">
                        {selectedSymbol.metadata.room || 'Uten rom'}
                        {selectedSymbol.metadata.circuit
                          ? ` · Kurs ${selectedSymbol.metadata.circuit}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => rotateSymbol(selectedSymbol.id, 90)}
                      className="p-2 rounded-lg hover:bg-slate-100 text-slate-700 disabled:opacity-40"
                      title="Roter 90° (R)"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => rotateSymbol(selectedSymbol.id, 180)}
                      className="p-2 rounded-lg hover:bg-slate-100 text-slate-700 disabled:opacity-40"
                      title="Snu 180° (F)"
                    >
                      <FlipHorizontal2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedEntity(null)}
                      className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"
                      title="Lukk panel"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Tabs */}
                <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 px-1.5 pt-2 gap-0.5 shrink-0">
                  {[
                    {
                      id: 'details' as SymbolTab,
                      label: 'Detaljer',
                      icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'checklist' as SymbolTab,
                      label: 'Sjekk',
                      icon: <CheckSquare className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'inspection' as SymbolTab,
                      label: 'Kontroll',
                      icon: <ClipboardCheck className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'photos' as SymbolTab,
                      label: 'Bilder',
                      badge: selectedSymbol.photos?.length || 0,
                      icon: <Camera className="w-3.5 h-3.5" />,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center justify-center gap-1 py-2 px-1 text-[11px] font-semibold rounded-t-lg border-b-2 transition ${
                        activeTab === tab.id
                          ? 'bg-white text-blue-700 border-blue-600'
                          : 'text-slate-600 border-transparent hover:text-slate-900'
                      }`}
                    >
                      {tab.icon}
                      <span className="truncate">{tab.label}</span>
                      {'badge' in tab && tab.badge ? (
                        <span className="px-1 py-0.2 rounded-full bg-sky-600 text-white text-[9px] font-bold leading-tight">
                          {tab.badge}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>

                {/* Tab Content */}
                <div className="flex-1 overflow-y-auto overscroll-contain [@media(max-height:640px)]:overflow-visible [@media(max-height:640px)]:flex-none p-4 space-y-3.5">
                  {activeTab === 'details' && (
                    <>
                      {/* 1-klikks knapp: Plasser flere like av gjeldende symbol */}
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isGenericBoxSymbol(selectedSymbol.symbolTypeId)) {
                              const code = normalizeGenericCode(
                                selectedSymbol.metadata.customLetter
                              );
                              const isConcealed =
                                selectedSymbol.symbolTypeId === 'generic-box-concealed';
                              startPlacingGenericCode(code, isConcealed);
                              setSelectedEntity(null);
                              onNotify?.(
                                `Klar til å plassere flere «${code}»${
                                  isConcealed ? ' (skjult)' : ''
                                } – klikk/trykk på tegningen.`
                              );
                            } else {
                              setActiveSymbolTypeId(selectedSymbol.symbolTypeId);
                              setSelectedEntity(null);
                              onNotify?.(
                                `Klar til å plassere flere «${
                                  def?.name || selectedSymbol.symbolTypeId
                                }» – klikk/trykk på tegningen.`
                              );
                            }
                          }}
                          className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
                          title="Aktiver plasseringsverktøy med samme symboltype"
                        >
                          <Plus className="w-4 h-4 shrink-0" />
                          <span>Plasser flere like</span>
                        </button>
                      )}

                      {/* Varmekabel-beregner (CC, W/m², hinderareal, arv fra romsone + påminnelser) */}
                      {selectedSymbol.symbolTypeId === 'heating-cable' && (() => {
                        const hcData = selectedSymbol.metadata.heatingCable || {};
                        const calc = computeHeatingCableMetrics(
                          selectedSymbol,
                          activeFloor,
                          pixelsPerMeter
                        );
                        const photoCount = selectedSymbol.photos?.length || 0;
                        const checklistDone = Boolean(hcData.supplierChecklistDone);
                        const docsComplete = photoCount > 0 && checklistDone;

                        const patchHc = (partial: Partial<typeof hcData>) => {
                          updateSymbolMetadata(selectedSymbol.id, {
                            heatingCable: {
                              ...hcData,
                              ...partial,
                            },
                          });
                        };

                        return (
                          <div className="space-y-2.5">
                            <div className="p-3 rounded-xl bg-orange-50/90 border border-orange-300 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-orange-950">
                                  <Flame className="w-4 h-4 text-orange-600 shrink-0" />
                                  <span>Varmekabel-beregner</span>
                                </div>
                                {calc.isInheritingRoomArea && calc.roomName ? (
                                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 text-[10px] font-bold truncate max-w-[140px]">
                                    Arvet: {calc.roomName}
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded-full bg-orange-100 border border-orange-200 text-orange-900 text-[10px] font-semibold">
                                    Manuelt areal
                                  </span>
                                )}
                              </div>

                              {/* Bruttoareal + Hinderareal */}
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="text-[11px] font-semibold text-orange-950">
                                      Romareal (m²)
                                    </label>
                                    {!calc.isInheritingRoomArea &&
                                      calc.roomAreaM2 !== null &&
                                      !isReadOnly && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            patchHc({
                                              useRoomArea: true,
                                              grossAreaM2: undefined,
                                            })
                                          }
                                          className="text-[10px] font-bold text-blue-700 hover:underline"
                                          title={`Arv areal automatisk fra ${calc.roomName}`}
                                        >
                                          Hent ({formatNoDecimal(calc.roomAreaM2, 1)})
                                        </button>
                                      )}
                                  </div>
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.1}
                                    disabled={isReadOnly}
                                    value={
                                      calc.isInheritingRoomArea
                                        ? calc.grossAreaM2
                                        : hcData.grossAreaM2 ?? ''
                                    }
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      if (raw === '') {
                                        patchHc({
                                          useRoomArea: false,
                                          grossAreaM2: undefined,
                                        });
                                        return;
                                      }
                                      const v = Number(raw);
                                      if (Number.isFinite(v) && v >= 0) {
                                        patchHc({
                                          useRoomArea: false,
                                          grossAreaM2: v,
                                        });
                                      }
                                    }}
                                    placeholder="f.eks. 6.5"
                                    className="w-full px-2.5 py-1.5 text-sm font-semibold border border-orange-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[11px] font-semibold text-orange-950 mb-1">
                                    Hinderareal (m²)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.1}
                                    disabled={isReadOnly}
                                    value={hcData.obstacleAreaM2 ?? ''}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      if (raw === '') {
                                        patchHc({ obstacleAreaM2: undefined });
                                        return;
                                      }
                                      const v = Number(raw);
                                      if (Number.isFinite(v) && v >= 0) {
                                        patchHc({ obstacleAreaM2: v });
                                      }
                                    }}
                                    placeholder="f.eks. 1.5"
                                    className="w-full px-2.5 py-1.5 text-sm font-semibold border border-orange-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                                  />
                                </div>
                              </div>

                              {/* Netto oppvarmet areal */}
                              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/90 border border-orange-200 text-xs">
                                <span className="text-slate-600 font-medium">
                                  Netto oppvarmet areal:
                                </span>
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {formatNoDecimal(calc.heatedAreaM2, 2)} m²
                                </span>
                              </div>

                              {/* Kabellengde & Total effekt */}
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[11px] font-semibold text-orange-950 mb-1">
                                    Kabellengde (m)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step={1}
                                    disabled={isReadOnly}
                                    value={hcData.cableLengthM ?? ''}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      if (raw === '') {
                                        patchHc({ cableLengthM: undefined });
                                        return;
                                      }
                                      const v = Number(raw);
                                      if (Number.isFinite(v) && v >= 0) {
                                        patchHc({ cableLengthM: v });
                                      }
                                    }}
                                    placeholder="f.eks. 50"
                                    className="w-full px-2.5 py-1.5 text-sm font-semibold border border-orange-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[11px] font-semibold text-orange-950 mb-1">
                                    Total effekt (W)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step={10}
                                    disabled={isReadOnly}
                                    value={hcData.totalWatt ?? ''}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      if (raw === '') {
                                        patchHc({ totalWatt: undefined });
                                        return;
                                      }
                                      const v = Number(raw);
                                      if (Number.isFinite(v) && v >= 0) {
                                        patchHc({ totalWatt: v });
                                      }
                                    }}
                                    placeholder="f.eks. 650"
                                    className="w-full px-2.5 py-1.5 text-sm font-semibold border border-orange-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                                  />
                                </div>
                              </div>

                              {/* Hurtigvalg W/m når lengde er fylt ut */}
                              {calc.cableLengthM > 0 && !isReadOnly && (
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className="text-[10px] font-semibold text-orange-900/75 mr-0.5">
                                    Sett W ut fra W/m:
                                  </span>
                                  {[10, 12, 17, 18].map((wPerM) => (
                                    <button
                                      key={wPerM}
                                      type="button"
                                      onClick={() =>
                                        patchHc({
                                          totalWatt: Math.round(
                                            calc.cableLengthM * wPerM
                                          ),
                                        })
                                      }
                                      className="px-1.5 py-0.5 rounded bg-white hover:bg-orange-100 border border-orange-300 text-[10px] font-bold text-orange-900 transition"
                                    >
                                      {wPerM} W/m
                                    </button>
                                  ))}
                                </div>
                              )}

                              {/* Beregnede nøkkeltall: CC + W/m² */}
                              <div className="grid grid-cols-2 gap-2">
                                <div className="p-2.5 rounded-xl border bg-white border-orange-200 text-center">
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    C/C-avstand
                                  </div>
                                  <div className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">
                                    {calc.ccCm !== null
                                      ? `${formatNoDecimal(calc.ccCm, 1)} cm`
                                      : '–'}
                                  </div>
                                </div>
                                <div className="p-2.5 rounded-xl border bg-white border-orange-200 text-center">
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    Effekt per m²
                                  </div>
                                  <div className="text-lg font-extrabold text-orange-700 tabular-nums mt-0.5">
                                    {calc.wattPerM2 !== null
                                      ? `${formatNoDecimal(calc.wattPerM2, 0)} W/m²`
                                      : '–'}
                                  </div>
                                </div>
                              </div>

                              {/* Ekstra teknisk info (W/m + teoretisk R ved 230V for sluttkontroll) */}
                              {(calc.wattPerM !== null ||
                                calc.nominalResistanceOhm !== null) && (
                                <div className="text-[11px] text-orange-950/90 bg-white/80 rounded-lg px-2.5 py-1.5 border border-orange-200 flex flex-wrap items-center justify-between gap-1">
                                  {calc.wattPerM !== null && (
                                    <span>
                                      Kabel:{' '}
                                      <strong>
                                        {formatNoDecimal(calc.wattPerM, 1)} W/m
                                      </strong>
                                    </span>
                                  )}
                                  {calc.nominalResistanceOhm !== null &&
                                    calc.resistanceRangeOhm && (
                                      <span title="Teoretisk motstand ved 230 V (−5 % / +10 %)">
                                        R ≈{' '}
                                        <strong>
                                          {formatNoDecimal(
                                            calc.nominalResistanceOhm,
                                            1
                                          )}{' '}
                                          Ω
                                        </strong>{' '}
                                        <span className="text-slate-500">
                                          (
                                          {formatNoDecimal(
                                            calc.resistanceRangeOhm.min,
                                            0
                                          )}
                                          –
                                          {formatNoDecimal(
                                            calc.resistanceRangeOhm.max,
                                            0
                                          )}{' '}
                                          Ω)
                                        </span>
                                      </span>
                                    )}
                                </div>
                              )}

                              <div className="text-[11px] text-slate-600 leading-snug">
                                Kontroller tillatt C/C-avstand og maks effekt per m² mot
                                kabel- og gulvleverandørens anvisning.
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-orange-950 mb-1">
                                  Leverandør / kabeltype (valgfritt)
                                </label>
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={hcData.supplier || ''}
                                  onChange={(e) =>
                                    patchHc({ supplier: e.target.value })
                                  }
                                  placeholder="f.eks. Nexans Millicable / Devi / Thermo-Floor"
                                  className="w-full px-2.5 py-1.5 text-xs border border-orange-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                                />
                              </div>
                            </div>

                            {/* PÅMINNELSE: Bilder før støp + Leverandørens sjekkliste / garantiskjema */}
                            <div
                              className={`p-3 rounded-xl border space-y-2.5 ${
                                docsComplete
                                  ? 'bg-emerald-50 border-emerald-300'
                                  : 'bg-amber-50 border-amber-300'
                              }`}
                            >
                              <div
                                className={`text-xs font-bold flex items-center gap-1.5 ${
                                  docsComplete
                                    ? 'text-emerald-900'
                                    : 'text-amber-950'
                                }`}
                              >
                                {docsComplete ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                )}
                                <span>
                                  {docsComplete
                                    ? 'Dokumentasjon klar (bilder + leverandørsjekkliste)'
                                    : 'Påminnelse – dokumentasjon av varmekabel'}
                                </span>
                              </div>

                              {/* 1. Bilder før støp */}
                              <div className="flex items-start justify-between gap-2 bg-white/80 rounded-lg p-2 border border-amber-200/80">
                                <div className="text-[11px] text-slate-700 leading-snug">
                                  <div className="font-semibold text-slate-900 flex items-center gap-1">
                                    <Camera className="w-3.5 h-3.5 text-blue-600" />
                                    {photoCount > 0
                                      ? `${photoCount} bilde${photoCount > 1 ? 'r' : ''} lagt til`
                                      : 'Husk å legge inn bilder før støp!'}
                                  </div>
                                  <p className="text-slate-600 mt-0.5">
                                    Dokumenter ferdig lagt kabel med tommestokk (C/C) og følerrør før avretting/støping.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('photos')}
                                  className="px-2 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shrink-0 shadow-sm transition"
                                >
                                  {photoCount > 0 ? 'Se bilder' : 'Legg til'}
                                </button>
                              </div>

                              {/* 2. Leverandørens sjekkliste */}
                              <label className="flex items-start gap-2 bg-white/80 rounded-lg p-2 border border-amber-200/80 cursor-pointer">
                                <input
                                  type="checkbox"
                                  disabled={isReadOnly}
                                  checked={checklistDone}
                                  onChange={(e) =>
                                    patchHc({
                                      supplierChecklistDone: e.target.checked,
                                    })
                                  }
                                  className="mt-0.5 w-4 h-4 rounded accent-emerald-600 shrink-0"
                                />
                                <div className="text-[11px] leading-snug">
                                  <div className="font-semibold text-slate-900">
                                    Bruk leverandørens sjekkliste / garantiskjema
                                  </div>
                                  <p className="text-slate-600 mt-0.5">
                                    Husk isolasjons- og resistansmåling før, under og etter støp i leverandørens eget skjema for gyldig garanti.
                                  </p>
                                </div>
                              </label>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Generelt symbol (Firkant m/bokstav – åpen og skjult) – bokstav/kode, arv & synkronisering på tvers av alle med samme kode */}
                      {isGenericBoxSymbol(selectedSymbol.symbolTypeId) && (() => {
                        const isConcealedGeneric =
                          selectedSymbol.symbolTypeId === 'generic-box-concealed';
                        const currentCode = normalizeGenericCode(
                          selectedSymbol.metadata.customLetter
                        );
                        const allPresets = collectGenericPresets(activeRevision);
                        const currentPreset = currentCode
                          ? allPresets.find((p) => p.code === currentCode)
                          : undefined;
                        const peerCount = currentPreset?.count || 0;

                        return (
                          <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-300 space-y-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded border-2 border-slate-900 bg-white flex flex-col items-center justify-center font-bold text-slate-900 text-sm shrink-0 relative">
                                <span>{currentCode || '?'}</span>
                                {isConcealedGeneric && (
                                  <span
                                    className="w-2 h-2 rounded-full border-[1.5px] border-slate-900 bg-white absolute -bottom-1.5"
                                    title="Skjult med veggboks"
                                  />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-amber-950 flex items-center justify-between gap-1">
                                  <span>
                                    Egendefinert firkantsymbol
                                    {isConcealedGeneric ? ' (skjult)' : ''}
                                  </span>
                                  {peerCount >= 2 && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-amber-200/90 text-amber-950 text-[10px] font-bold shrink-0">
                                      {peerCount} stk synkronisert
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-amber-900/80 leading-snug">
                                  {peerCount >= 2
                                    ? `Alle ${peerCount} symboler med «${currentCode}» deler forklaring, El-nr, høyde og notat (både åpen og skjult).`
                                    : 'Nye symboler med samme kode arver info (uavhengig av åpen/skjult), og endringer oppdaterer alle likt.'}
                                </div>
                              </div>
                            </div>

                            {!isReadOnly && (
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isConcealedGeneric) {
                                      replaceSymbolType(selectedSymbol.id, 'generic-box');
                                    }
                                  }}
                                  className={`py-1 px-2 rounded-lg border text-[11px] font-semibold transition ${
                                    !isConcealedGeneric
                                      ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                                      : 'bg-white text-amber-950 border-amber-300 hover:bg-amber-100'
                                  }`}
                                >
                                  Åpen / tak
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!isConcealedGeneric) {
                                      replaceSymbolType(
                                        selectedSymbol.id,
                                        'generic-box-concealed'
                                      );
                                    }
                                  }}
                                  className={`py-1 px-2 rounded-lg border text-[11px] font-semibold transition ${
                                    isConcealedGeneric
                                      ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                                      : 'bg-white text-amber-950 border-amber-300 hover:bg-amber-100'
                                  }`}
                                >
                                  Skjult (veggboks)
                                </button>
                              </div>
                            )}

                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                                  Kode (1–3)
                                </label>
                                <input
                                  type="text"
                                  maxLength={3}
                                  disabled={isReadOnly}
                                  value={selectedSymbol.metadata.customLetter || ''}
                                  onChange={(e) =>
                                    updateSymbolMetadata(selectedSymbol.id, {
                                      customLetter: e.target.value.toUpperCase().slice(0, 3),
                                    })
                                  }
                                  placeholder="f.eks. P1"
                                  className="w-full px-2 py-1.5 text-sm font-bold text-center uppercase border border-amber-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                                />
                              </div>
                              <div className="col-span-2">
                                <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                                  Forklaring i symbolliste
                                </label>
                                <input
                                  type="text"
                                  disabled={isReadOnly}
                                  value={selectedSymbol.metadata.customLabel || ''}
                                  onChange={(e) =>
                                    updateSymbolMetadata(selectedSymbol.id, {
                                      customLabel: e.target.value,
                                    })
                                  }
                                  placeholder="f.eks. Varmepumpe / Port"
                                  className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                                />
                              </div>
                            </div>

                            {/* Quick-pick existing generic codes in project */}
                            {allPresets.length > 0 && !isReadOnly && (
                              <div className="space-y-1">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-900/70">
                                  Bruk eksisterende kode (arver all info)
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {allPresets.map((preset) => (
                                    <button
                                      key={preset.code}
                                      type="button"
                                      onClick={() =>
                                        updateSymbolMetadata(selectedSymbol.id, {
                                          customLetter: preset.code,
                                        })
                                      }
                                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold transition ${
                                        currentCode === preset.code
                                          ? 'bg-amber-600 text-white border-amber-600'
                                          : 'bg-white text-amber-950 border-amber-300 hover:bg-amber-100'
                                      }`}
                                    >
                                      [{preset.code}] {preset.label || 'Uten navn'} ({preset.count})
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* 1-click button to place another instance of the exact same generic code */}
                            {currentCode && !isReadOnly && (
                              <button
                                type="button"
                                onClick={() => {
                                  startPlacingGenericCode(currentCode, isConcealedGeneric);
                                  onNotify?.(
                                    `Klikk på tegningen for å plassere flere «${currentCode}» (arver samme info).`
                                  );
                                }}
                                className="w-full py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Plasser en til «{currentCode}»
                                {isConcealedGeneric ? ' (skjult)' : ''}
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      {/* Swap symbol type button & inline searchable picker (preserves UUID, cables, room, circuit, checklist, photos & logs in Diff!) */}
                      {!isReadOnly && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/80 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => {
                              setSwapPickerOpen((v) => !v);
                              setSwapSearch('');
                            }}
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition"
                          >
                            <span className="flex items-center gap-1.5">
                              <ArrowLeftRight className="w-3.5 h-3.5 text-blue-600" />
                              Bytt symboltype
                            </span>
                            <span className="text-[11px] font-medium text-blue-600">
                              {swapPickerOpen ? 'Skjul' : 'Velg nytt…'}
                            </span>
                          </button>

                          {swapPickerOpen && (() => {
                            const allSyms = getAllSymbols(project.customSymbols);
                            const q = swapSearch.trim().toLowerCase();
                            const filteredSyms = q
                              ? allSyms.filter(
                                  (symDef) =>
                                    symDef.name.toLowerCase().includes(q) ||
                                    symDef.category.toLowerCase().includes(q) ||
                                    symDef.shortLabel.toLowerCase().includes(q)
                                )
                              : allSyms;

                            return (
                              <div className="px-2.5 pb-2.5 pt-1 border-t border-slate-200 bg-white space-y-2">
                                <p className="text-[11px] text-slate-500 leading-snug">
                                  Beholder kabler, rom, kurs, sjekkliste og bilder – og
                                  registreres automatisk som symbolbytte i endringsloggen.
                                </p>
                                <div className="relative">
                                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                  <input
                                    type="text"
                                    value={swapSearch}
                                    onChange={(e) => setSwapSearch(e.target.value)}
                                    placeholder="Søk symbol (f.eks. dimmer, stikk)…"
                                    className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                </div>
                                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                                  {filteredSyms.length === 0 ? (
                                    <div className="p-3 text-center text-xs text-slate-400">
                                      Ingen symboler matcher «{swapSearch}»
                                    </div>
                                  ) : (
                                    filteredSyms.map((cand) => {
                                      const isCurrent =
                                        cand.id === selectedSymbol.symbolTypeId;
                                      return (
                                        <button
                                          key={cand.id}
                                          type="button"
                                          disabled={isCurrent}
                                          onClick={() => {
                                            const oldName =
                                              def?.name || selectedSymbol.symbolTypeId;
                                            replaceSymbolType(
                                              selectedSymbol.id,
                                              cand.id,
                                              cand.defaultDimensionsMm,
                                              cand.defaultHeightCm
                                            );
                                            setSwapPickerOpen(false);
                                            setSwapSearch('');
                                            onNotify?.(
                                              `Byttet symbol: ${oldName} → ${cand.name} (kabler, kurs, rom og bilder beholdt).`
                                            );
                                          }}
                                          className={`w-full px-2.5 py-1.5 text-left flex items-center gap-2 transition ${
                                            isCurrent
                                              ? 'bg-blue-50/70 opacity-60 cursor-default'
                                              : 'hover:bg-blue-50 active:bg-blue-100'
                                          }`}
                                        >
                                          <img
                                            src={cand.dataUrl}
                                            alt={cand.name}
                                            className="w-6 h-6 object-contain shrink-0 bg-white symbol-preview-chip rounded border border-slate-200 p-0.5"
                                          />
                                          <div className="min-w-0 flex-1">
                                            <div className="text-xs font-semibold text-slate-800 truncate">
                                              {cand.name}
                                            </div>
                                            <div className="text-[10px] text-slate-400 truncate">
                                              {cand.category}
                                            </div>
                                          </div>
                                          {isCurrent && (
                                            <span className="text-[10px] font-bold text-blue-700 shrink-0">
                                              Aktiv
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      )}

                      {/* Distribution board name + physical dimensions (mm) */}
                      {isBoard && (() => {
                        const assignedCount = Array.from(boardAssignments.entries()).filter(
                          ([sid, info]) =>
                            sid !== selectedSymbol.id && info.boardId === selectedSymbol.id
                        ).length;
                        return (
                          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                                <Box className="w-3.5 h-3.5 text-blue-600" />
                                Sikringsskap / Fordeling
                              </div>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-blue-200 text-blue-800">
                                {assignedCount} tilknyttede pkt
                              </span>
                            </div>

                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Navn på skap (brukes i kursliste & kurspeker)
                              </label>
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={selectedSymbol.metadata.boardName || ''}
                                onChange={(e) =>
                                  updateSymbolMetadata(selectedSymbol.id, {
                                    boardName: e.target.value,
                                  })
                                }
                                placeholder="f.eks. Hovedfordeling, Inntaksskap, UF Garasje"
                                className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                              {!selectedSymbol.metadata.boardName?.trim() && !isReadOnly && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {['Inntaksskap', 'Hovedfordeling', 'Underfordeling'].map(
                                    (preset) => (
                                      <button
                                        key={preset}
                                        type="button"
                                        onClick={() =>
                                          updateSymbolMetadata(selectedSymbol.id, {
                                            boardName: preset,
                                          })
                                        }
                                        className="px-2 py-0.5 rounded bg-white hover:bg-blue-100 border border-blue-200 text-[10px] font-semibold text-blue-900 transition"
                                      >
                                        + {preset}
                                      </button>
                                    )
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Bredde (mm)
                                </label>
                                <input
                                  type="number"
                                  min={150}
                                  max={3000}
                                  step={10}
                                  disabled={isReadOnly}
                                  value={boardDims.widthMm}
                                  onChange={(e) => {
                                    const val = Math.max(100, Number(e.target.value) || 0);
                                    updateSymbolMetadata(selectedSymbol.id, {
                                      dimensionsMm: { ...boardDims, widthMm: val },
                                    });
                                  }}
                                  className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Dybde (mm)
                                </label>
                                <input
                                  type="number"
                                  min={80}
                                  max={1200}
                                  step={10}
                                  disabled={isReadOnly}
                                  value={boardDims.depthMm}
                                  onChange={(e) => {
                                    const val = Math.max(60, Number(e.target.value) || 0);
                                    updateSymbolMetadata(selectedSymbol.id, {
                                      dimensionsMm: { ...boardDims, depthMm: val },
                                    });
                                  }}
                                  className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Høyde (mm)
                                </label>
                                <input
                                  type="number"
                                  min={200}
                                  max={2600}
                                  step={10}
                                  disabled={isReadOnly}
                                  value={boardDims.heightMm}
                                  onChange={(e) => {
                                    const val = Math.max(100, Number(e.target.value) || 0);
                                    updateSymbolMetadata(selectedSymbol.id, {
                                      dimensionsMm: { ...boardDims, heightMm: val },
                                    });
                                  }}
                                  className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Kurs
                          </label>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={selectedSymbol.metadata.circuit || ''}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              updateSymbolMetadata(selectedSymbol.id, {
                                circuit: nextVal,
                              });
                              if (!isBoard) {
                                triggerCircuitPropagateCheck(
                                  selectedSymbol.id,
                                  [selectedSymbol.id],
                                  nextVal,
                                  { excludeNodeId: selectedSymbol.id }
                                );
                              }
                            }}
                            placeholder="f.eks. K1"
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Varenummer (El-nr)
                          </label>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={selectedSymbol.metadata.elNumber || ''}
                            onChange={(e) =>
                              updateSymbolMetadata(selectedSymbol.id, {
                                elNumber: e.target.value,
                              })
                            }
                            placeholder="f.eks. 1508012"
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                        </div>
                      </div>

                      {renderCircuitPropagateBanner(selectedSymbol.id)}

                      {/* Sikringsskap / Fordeling (arves automatisk fra kurspeker/kabel, kan overstyres) */}
                      {!isBoard && revisionBoards.length > 0 && (() => {
                        const resolved = boardAssignments.get(selectedSymbol.id);
                        const explicitBoardId = selectedSymbol.metadata.boardId || '';
                        const isInherited =
                          !explicitBoardId &&
                          resolved &&
                          (resolved.source === 'pointer' ||
                            resolved.source === 'direct-cable' ||
                            resolved.source === 'riser');
                        const isUnassignedMulti =
                          !explicitBoardId &&
                          revisionBoards.length > 1 &&
                          (!resolved || resolved.source === 'none');

                        return (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Sikringsskap / Fordeling
                            </label>
                            <select
                              disabled={isReadOnly}
                              value={explicitBoardId}
                              onChange={(e) =>
                                updateSymbolMetadata(selectedSymbol.id, {
                                  boardId: e.target.value || null,
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                            >
                              <option value="">
                                Automatisk (arves fra kurspeker / kabel)
                              </option>
                              {revisionBoards.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                  {b.room ? ` · ${b.room}` : ''} ({b.floorName})
                                </option>
                              ))}
                            </select>

                            {isInherited && resolved && (
                              <div className="mt-1 px-2 py-1 rounded-lg bg-blue-50/80 border border-blue-200/80 text-[11px] text-blue-900 flex items-center justify-between gap-1.5">
                                <span className="truncate">
                                  Arvet ({resolved.sourceDetail}):{' '}
                                  <strong>{resolved.boardName}</strong>
                                </span>
                              </div>
                            )}
                            {!explicitBoardId &&
                              resolved?.source === 'single-board' && (
                                <p className="mt-1 text-[10.5px] text-slate-500">
                                  Tilknyttet prosjektets skap:{' '}
                                  <strong className="text-slate-700">
                                    {resolved.boardName}
                                  </strong>
                                </p>
                              )}
                            {isUnassignedMulti && (
                              <p className="mt-1 text-[10.5px] text-amber-700">
                                Flere skap i prosjektet – koble til kurspeker/kabel eller velg skap manuelt.
                              </p>
                            )}
                          </div>
                        );
                      })()}

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Rom
                          </label>
                          <input
                            type="text"
                            list="defined-rooms-datalist"
                            disabled={isReadOnly}
                            value={selectedSymbol.metadata.room || ''}
                            onChange={(e) =>
                              updateSymbolMetadata(selectedSymbol.id, {
                                room: e.target.value,
                              })
                            }
                            placeholder="f.eks. Stue"
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                          <datalist id="defined-rooms-datalist">
                            {(activeFloor.rooms || []).map((r) => (
                              <option key={r.id} value={r.name} />
                            ))}
                          </datalist>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Montasjehøyde (cm)
                          </label>
                          <input
                            type="number"
                            disabled={isReadOnly}
                            value={selectedSymbol.metadata.heightCm ?? ''}
                            onChange={(e) =>
                              updateSymbolMetadata(selectedSymbol.id, {
                                heightCm:
                                  e.target.value === ''
                                    ? undefined
                                    : Number(e.target.value),
                              })
                            }
                            placeholder="20"
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                        </div>
                      </div>

                      {/* Exact Rotation & Scale numeric controls */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Rotasjon (°)
                          </label>
                          <input
                            type="number"
                            step={15}
                            disabled={isReadOnly}
                            value={Math.round(selectedSymbol.rotation)}
                            onChange={(e) =>
                              updateSymbol(selectedSymbol.id, {
                                rotation: ((Number(e.target.value) || 0) % 360 + 360) % 360,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Skala (%)
                          </label>
                          <input
                            type="number"
                            min={40}
                            max={250}
                            step={5}
                            disabled={isReadOnly}
                            value={Math.round((selectedSymbol.scale || 1) * 100)}
                            onChange={(e) => {
                              const pct = Math.max(40, Math.min(250, Number(e.target.value) || 100));
                              updateSymbol(selectedSymbol.id, { scale: pct / 100 });
                            }}
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Tilleggsmerking (Endring / Bestilling)
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={selectedSymbol.metadata.changeTag || ''}
                          onChange={(e) =>
                            updateSymbolMetadata(selectedSymbol.id, {
                              changeTag: e.target.value,
                            })
                          }
                          placeholder="f.eks. Tillegg 1"
                          className="w-full px-2.5 py-1.5 text-sm border border-amber-300 bg-amber-50/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-slate-50"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Notat
                        </label>
                        <textarea
                          rows={2}
                          disabled={isReadOnly}
                          value={selectedSymbol.metadata.notes || ''}
                          onChange={(e) =>
                            updateSymbolMetadata(selectedSymbol.id, {
                              notes: e.target.value,
                            })
                          }
                          placeholder="Monteres over benkeplate, egen bryter, osv."
                          className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50 resize-none"
                        />
                      </div>

                      {/* Outward stacking for wall-mounted switches / sockets (bryterpanel i høyden) */}
                      {!isBoard &&
                        (def?.mountType === 'wall-recessed' ||
                          def?.mountType === 'wall-flush') && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                              <Layers className="w-3.5 h-3.5 text-blue-600" />
                              Stable i høyden (utover fra vegg)
                            </div>
                            <p className="text-[11px] text-slate-500 leading-snug">
                              Legg til komponent i samme kolonne/ramme – plasseres utover i rett linje fra veggen.
                            </p>
                            <div className="flex items-center gap-1.5">
                              <select
                                disabled={isReadOnly}
                                value={stackTargetSymbolId}
                                onChange={(e) => setStackTargetSymbolId(e.target.value)}
                                className="flex-1 min-w-0 px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="same">Samme type ({def?.shortLabel})</option>
                                {getAllSymbols(project.customSymbols)
                                  .filter(
                                    (s) =>
                                      s.mountType === 'wall-recessed' ||
                                      s.mountType === 'wall-flush'
                                  )
                                  .map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                disabled={isReadOnly}
                                onClick={() => {
                                  const targetId =
                                    stackTargetSymbolId === 'same'
                                      ? selectedSymbol.symbolTypeId
                                      : stackTargetSymbolId;
                                  const targetDef = findSymbolDefinition(
                                    targetId,
                                    project.customSymbols
                                  );
                                  const outward = getSymbolOutwardNormal(
                                    selectedSymbol.rotation,
                                    def
                                  );
                                  const outwardAngleDeg =
                                    ((Math.round(
                                      (Math.atan2(outward.ny, outward.nx) * 180) / Math.PI
                                    ) %
                                      360) +
                                      360) %
                                    360;
                                  const targetRot =
                                    ((outwardAngleDeg -
                                      (targetDef?.normalAngleDeg ?? 0)) %
                                      360 +
                                      360) %
                                    360;
                                  const stepPx = Math.round(
                                    getSymbolStackStepPx(targetDef || def) *
                                      (selectedSymbol.scale || 1)
                                  );
                                  stackSymbolOutward(
                                    selectedSymbol.id,
                                    targetId,
                                    stepPx,
                                    outward.nx,
                                    outward.ny,
                                    targetRot,
                                    targetDef?.defaultHeightCm
                                  );
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 shrink-0 disabled:opacity-40"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Stable
                              </button>
                            </div>
                          </div>
                        )}

                      <div className="pt-2 border-t border-slate-200 flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => rotateSymbol(selectedSymbol.id, 90)}
                          title="Roter 90° (R)"
                          className="flex-1 py-2 px-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1 disabled:opacity-40"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                          90°
                          <kbd className="hidden lg:inline text-[10px] font-mono text-slate-400">R</kbd>
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => rotateSymbol(selectedSymbol.id, 180)}
                          className="flex-1 py-2 px-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1 disabled:opacity-40"
                          title="Snu retning 180° til motsatt side av veggen (F)"
                        >
                          <FlipHorizontal2 className="w-3.5 h-3.5" />
                          Snu
                          <kbd className="hidden lg:inline text-[10px] font-mono text-slate-400">F</kbd>
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => deleteSymbol(selectedSymbol.id)}
                          className="py-2 px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 flex items-center gap-1 disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Slett
                        </button>
                      </div>
                    </>
                  )}

                  {activeTab === 'checklist' && (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-500 mb-2">
                        Kryss av utførte steg for dette punktet. Tidsstempel lagres automatisk.
                      </p>
                      {project.settings.checklistSteps.map((step) => {
                        const state = selectedSymbol.checklist[step.id];
                        const completed = Boolean(state?.completed);
                        return (
                          <label
                            key={step.id}
                            className={`flex items-start gap-3 p-2.5 rounded-xl border transition ${
                              completed
                                ? 'bg-emerald-50/60 border-emerald-200'
                                : 'bg-white border-slate-200 hover:bg-slate-50'
                            } ${isReadOnly ? 'opacity-70' : 'cursor-pointer'}`}
                          >
                            <input
                              type="checkbox"
                              disabled={isReadOnly}
                              checked={completed}
                              onChange={() =>
                                toggleSymbolChecklist(selectedSymbol.id, step.id)
                              }
                              className="mt-0.5 w-4 h-4 rounded accent-emerald-600"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: step.color }}
                                />
                                <span>{step.label}</span>
                              </div>
                              {completed && state?.completedAt && (
                                <div className="mt-0.5 text-[11px] text-emerald-700 flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {formatNorwegianDateTime(state.completedAt)}
                                </div>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {activeTab === 'inspection' && (
                    <div className="space-y-3.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                          Kontrollstatus
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              {
                                id: 'pending' as InspectionStatus,
                                label: 'Ikke målt',
                                activeCls: 'bg-slate-800 text-white border-slate-800',
                                icon: null,
                              },
                              {
                                id: 'pass' as InspectionStatus,
                                label: 'Godkjent',
                                activeCls: 'bg-emerald-600 text-white border-emerald-600',
                                icon: <ShieldCheck className="w-3.5 h-3.5" />,
                              },
                              {
                                id: 'fail' as InspectionStatus,
                                label: 'Avvik',
                                activeCls: 'bg-red-600 text-white border-red-600',
                                icon: <AlertTriangle className="w-3.5 h-3.5" />,
                              },
                            ] as const
                          ).map((opt) => {
                            const active = selectedSymbol.inspection.status === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={isReadOnly}
                                onClick={() =>
                                  updateSymbolInspection(selectedSymbol.id, {
                                    status: opt.id,
                                  })
                                }
                                className={`py-2 px-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1 transition disabled:opacity-50 ${
                                  active
                                    ? opt.activeCls
                                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {opt.icon}
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Kontinuitet (Ω)
                          </label>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={selectedSymbol.inspection.continuityOhm || ''}
                            onChange={(e) =>
                              updateSymbolInspection(selectedSymbol.id, {
                                continuityOhm: e.target.value,
                              })
                            }
                            placeholder="f.eks. 0.18"
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Isolasjon (MΩ)
                          </label>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={selectedSymbol.inspection.insulationMOhm || ''}
                            onChange={(e) =>
                              updateSymbolInspection(selectedSymbol.id, {
                                insulationMOhm: e.target.value,
                              })
                            }
                            placeholder="f.eks. >200"
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            I<sub>k2pmin</sub> (A)
                          </label>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={selectedSymbol.inspection.ikMinAmp || ''}
                            onChange={(e) =>
                              updateSymbolInspection(selectedSymbol.id, {
                                ikMinAmp: e.target.value,
                              })
                            }
                            placeholder="f.eks. 380"
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            I<sub>k3pmax</sub> (A)
                          </label>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={selectedSymbol.inspection.ikMaxAmp || ''}
                            onChange={(e) =>
                              updateSymbolInspection(selectedSymbol.id, {
                                ikMaxAmp: e.target.value,
                              })
                            }
                            placeholder="f.eks. 1950"
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Jordfeilbryter utkoblingstid (ms)
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={selectedSymbol.inspection.rcdMs || ''}
                          onChange={(e) =>
                            updateSymbolInspection(selectedSymbol.id, {
                              rcdMs: e.target.value,
                            })
                          }
                          placeholder="f.eks. 19"
                          className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
                        />
                      </div>
                    </div>
                  )}

                  {activeTab === 'photos' && (
                    <div className="space-y-3">
                      {!isReadOnly && (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Kategori for nye bilder
                            </label>
                            <select
                              value={photoUploadCategory}
                              onChange={(e) =>
                                setPhotoUploadCategory(
                                  e.target.value as SymbolPhotoCategory
                                )
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800"
                            >
                              {SYMBOL_PHOTO_CATEGORIES.map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <label className="py-2 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition">
                              {photoUploading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Camera className="w-3.5 h-3.5" />
                              )}
                              <span>Ta bilde</span>
                              <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                disabled={photoUploading}
                                onChange={(e) => {
                                  void handlePhotoFilesSelected(
                                    selectedSymbol.id,
                                    e.target.files
                                  );
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>
                            <label className="py-2 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition">
                              <ImagePlus className="w-3.5 h-3.5 text-sky-600" />
                              <span>Velg bilde(r)</span>
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                disabled={photoUploading}
                                onChange={(e) => {
                                  void handlePhotoFilesSelected(
                                    selectedSymbol.id,
                                    e.target.files
                                  );
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>
                          </div>
                        </div>
                      )}

                      {(!selectedSymbol.photos || selectedSymbol.photos.length === 0) ? (
                        <div className="text-center py-6 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/50 space-y-1.5">
                          <Camera className="w-6 h-6 text-slate-400 mx-auto" />
                          <div className="text-xs font-semibold text-slate-700">
                            Ingen bilder lagt til på dette punktet
                          </div>
                          <p className="text-[11px] text-slate-500 leading-snug">
                            Dokumenter ferdig montert utstyr, skjultanlegg før lukking eller
                            måleverdier fra sluttkontroll.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {selectedSymbol.photos.map((photo) => {
                            const catMeta = getPhotoCategoryMeta(photo.category);
                            return (
                              <div
                                key={photo.id}
                                className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm"
                              >
                                <button
                                  type="button"
                                  onClick={() => setLightboxPhoto(photo)}
                                  className="relative block w-full bg-slate-100 group"
                                  title="Klikk for å se i full størrelse"
                                >
                                  <img
                                    src={photo.dataUrl}
                                    alt={photo.caption || 'Dokumentasjonsbilde'}
                                    className="w-full h-36 object-cover group-hover:opacity-95 transition"
                                  />
                                  <span
                                    className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold text-white shadow"
                                    style={{ backgroundColor: catMeta.color }}
                                  >
                                    {catMeta.label}
                                  </span>
                                </button>

                                <div className="p-2.5 space-y-2">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <select
                                      disabled={isReadOnly}
                                      value={photo.category}
                                      onChange={(e) =>
                                        updateSymbolPhoto(selectedSymbol.id, photo.id, {
                                          category: e.target.value as SymbolPhotoCategory,
                                        })
                                      }
                                      className="flex-1 px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                                    >
                                      {SYMBOL_PHOTO_CATEGORIES.map((c) => (
                                        <option key={c.id} value={c.id}>
                                          {c.label}
                                        </option>
                                      ))}
                                    </select>
                                    {!isReadOnly && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          deleteSymbolPhoto(selectedSymbol.id, photo.id)
                                        }
                                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"
                                        title="Slett bilde"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>

                                  <input
                                    type="text"
                                    disabled={isReadOnly}
                                    value={photo.caption || ''}
                                    onChange={(e) =>
                                      updateSymbolPhoto(selectedSymbol.id, photo.id, {
                                        caption: e.target.value,
                                      })
                                    }
                                    placeholder="Beskrivelse (f.eks. Ferdig montert, målt 0,14 Ω)"
                                    className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:bg-slate-50"
                                  />

                                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    {formatNorwegianDateTime(photo.takenAt)}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {onOpenPhotoReport && totalRevisionPhotos > 0 && (
                        <button
                          type="button"
                          onClick={onOpenPhotoReport}
                          className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
                        >
                          <FileImage className="w-3.5 h-3.5 text-sky-400" />
                          Hent ut bilderapport ({totalRevisionPhotos} bilder)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </>
      )}

      {/* CONNECTION INSPECTOR */}
      {selectedConnection && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Spline className="w-4 h-4 text-blue-600" />
              <h2 className="font-bold text-sm text-slate-900">
                Forbindelse / Kabling
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEntity(null)}
              className="p-1 rounded hover:bg-slate-100 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Anleggstype: Skjult vs Åpent */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
              Forlegningsmåte (Anleggstype)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'concealed' as InstallationType, label: 'Skjult anlegg' },
                  { id: 'surface' as InstallationType, label: 'Åpent anlegg' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isReadOnly}
                  onClick={() =>
                    updateConnection(selectedConnection.id, {
                      installationType: opt.id,
                      // Standard: skjult -> bøyd, åpent -> rett (90°)
                      routingStyle: opt.id === 'concealed' ? 'curved' : 'orthogonal',
                    })
                  }
                  className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition ${
                    selectedConnection.installationType === opt.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Linjetype: Bøyd vs Rett (90°) */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
              Linjeføring
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'curved' as RoutingStyle, label: 'Bøyd linje' },
                  { id: 'orthogonal' as RoutingStyle, label: 'Rett (90° knekker)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isReadOnly}
                  onClick={() =>
                    updateConnection(selectedConnection.id, { routingStyle: opt.id })
                  }
                  className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition ${
                    selectedConnection.routingStyle === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Curved controls */}
          {selectedConnection.routingStyle === 'curved' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Buehøyde (m)
                </label>
                <input
                  type="number"
                  min={-3}
                  max={3}
                  step={0.05}
                  disabled={isReadOnly}
                  value={Number(
                    ((selectedConnection.curveOffset ?? 38) / pixelsPerMeter).toFixed(2)
                  )}
                  onChange={(e) => {
                    const m = Number(e.target.value);
                    if (!Number.isFinite(m)) return;
                    updateConnection(selectedConnection.id, {
                      curveOffset: Math.round(m * pixelsPerMeter),
                    });
                  }}
                  className="w-20 px-2 py-1 text-xs font-semibold text-right border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <input
                type="range"
                min={-160}
                max={160}
                step={2}
                disabled={isReadOnly}
                value={selectedConnection.curveOffset ?? 38}
                onChange={(e) =>
                  updateConnection(selectedConnection.id, {
                    curveOffset: Number(e.target.value),
                  })
                }
                className="w-full accent-blue-600"
              />
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() =>
                  updateConnection(selectedConnection.id, {
                    curveOffset: -(selectedConnection.curveOffset ?? 38),
                  })
                }
                className="w-full py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                Speilvend bue
              </button>
            </div>
          )}

          {/* Orthogonal 90-degree controls */}
          {selectedConnection.routingStyle === 'orthogonal' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <label className="block text-xs font-semibold text-slate-700">
                Knekkretning (90°)
              </label>
              <select
                disabled={isReadOnly}
                value={selectedConnection.orthogonalMode || 'hv'}
                onChange={(e) =>
                  updateConnection(selectedConnection.id, {
                    orthogonalMode: e.target.value as OrthogonalMode,
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="hv">Horisontal → Vertikal (L-knekk)</option>
                <option value="vh">Vertikal → Horisontal (L-knekk)</option>
                <option value="hvh">Horisontal → Vertikal → Horisontal (Z)</option>
                <option value="vhv">Vertikal → Horisontal → Vertikal (Z)</option>
              </select>

              {(selectedConnection.orthogonalMode === 'hvh' ||
                selectedConnection.orthogonalMode === 'vhv') && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-600">
                      Knekkposisjon (%)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={90}
                      step={5}
                      disabled={isReadOnly}
                      value={Math.round((selectedConnection.elbowRatio ?? 0.5) * 100)}
                      onChange={(e) => {
                        const pct = Math.max(10, Math.min(90, Number(e.target.value) || 50));
                        updateConnection(selectedConnection.id, {
                          elbowRatio: pct / 100,
                        });
                      }}
                      className="w-16 px-2 py-1 text-xs font-semibold text-right border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    disabled={isReadOnly}
                    value={Math.round((selectedConnection.elbowRatio ?? 0.5) * 100)}
                    onChange={(e) =>
                      updateConnection(selectedConnection.id, {
                        elbowRatio: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Kurs
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={selectedConnection.circuit || ''}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  updateConnection(selectedConnection.id, { circuit: nextVal });
                  triggerCircuitPropagateCheck(
                    selectedConnection.id,
                    [selectedConnection.fromSymbolId, selectedConnection.toSymbolId],
                    nextVal,
                    { excludeConnectionId: selectedConnection.id }
                  );
                }}
                placeholder="f.eks. K1"
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Kabel / Rørtype
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={selectedConnection.cableType || ''}
                onChange={(e) =>
                  updateConnection(selectedConnection.id, { cableType: e.target.value })
                }
                placeholder={
                  selectedConnection.installationType === 'concealed'
                    ? 'IX 3G2,5 i 16mm K-rør'
                    : 'IFLI 3G2,5'
                }
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {renderCircuitPropagateBanner(selectedConnection.id)}

          {/* Toggle circuit label visibility on this cable (hidden by default) */}
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <span className="text-xs font-semibold text-slate-700">
              Vis kursmerking på denne kabelen
            </span>
            <input
              type="checkbox"
              disabled={isReadOnly}
              checked={Boolean(selectedConnection.showLabel)}
              onChange={(e) =>
                updateConnection(selectedConnection.id, { showLabel: e.target.checked })
              }
              className="w-4 h-4 rounded accent-blue-600"
            />
          </label>

          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => deleteConnection(selectedConnection.id)}
            className="w-full py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
            Slett forbindelse
          </button>
        </div>
      )}

      {/* CIRCUIT POINTER (KURSPEKER) INSPECTOR */}
      {selectedPointer && (() => {
        const sameFloorBoards = revisionBoards.filter(
          (b) => b.floorId === activeFloor.id
        );
        const otherFloorBoards = revisionBoards.filter(
          (b) => b.floorId !== activeFloor.id
        );
        const linkedBoardInfo = selectedPointer.targetBoardId
          ? revisionBoards.find((b) => b.id === selectedPointer.targetBoardId)
          : undefined;
        const linkedBoardSameFloor =
          linkedBoardInfo && linkedBoardInfo.floorId === activeFloor.id
            ? linkedBoardInfo.symbol
            : undefined;
        const autoPointingToBoard = Boolean(
          linkedBoardSameFloor && !selectedPointer.manualAngle
        );
        const computedAngle = autoPointingToBoard && linkedBoardSameFloor
          ? ((Math.round(
              (Math.atan2(
                linkedBoardSameFloor.y - selectedPointer.y,
                linkedBoardSameFloor.x - selectedPointer.x
              ) *
                180) /
                Math.PI
            ) %
              360) +
              360) %
            360
          : selectedPointer.angleDeg;

        const connectedGroup = findConnectedCircuitGroup(activeFloor, [
          selectedPointer.id,
        ], { excludeNodeId: selectedPointer.id });
        const inheritingCount = connectedGroup.symbolIds.filter((sid) => {
          const s = activeFloor.symbols.find((x) => x.id === sid);
          return s && !s.metadata.boardId;
        }).length;

        return (
          <div className="p-4 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <ArrowUpRight className="w-4 h-4 text-blue-600" />
                <h2 className="font-bold text-sm text-slate-900">Kurspeker</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Kursnummer
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={selectedPointer.circuit}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  updateCircuitPointer(selectedPointer.id, { circuit: nextVal });
                  triggerCircuitPropagateCheck(
                    selectedPointer.id,
                    [selectedPointer.id],
                    nextVal,
                    { excludeNodeId: selectedPointer.id }
                  );
                }}
                placeholder="f.eks. K1"
                className="w-full px-2.5 py-1.5 text-sm font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {renderCircuitPropagateBanner(selectedPointer.id)}

            {/* Target Distribution Board Selector (supports boards across all floors!) */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Tilhører sikringsskap / fordeling
              </label>
              <select
                disabled={isReadOnly}
                value={selectedPointer.targetBoardId || ''}
                onChange={(e) => {
                  const boardId = e.target.value || null;
                  if (boardId) {
                    const info = revisionBoards.find((x) => x.id === boardId);
                    if (info && info.floorId === activeFloor.id) {
                      const b = info.symbol;
                      const ang =
                        ((Math.round(
                          (Math.atan2(b.y - selectedPointer.y, b.x - selectedPointer.x) *
                            180) /
                            Math.PI
                        ) %
                          360) +
                          360) %
                        360;
                      updateCircuitPointer(selectedPointer.id, {
                        targetBoardId: boardId,
                        manualAngle: false,
                        angleDeg: ang,
                      });
                    } else {
                      updateCircuitPointer(selectedPointer.id, {
                        targetBoardId: boardId,
                        manualAngle: true,
                        angleDeg: computedAngle,
                      });
                    }
                  } else {
                    updateCircuitPointer(selectedPointer.id, {
                      targetBoardId: null,
                      manualAngle: true,
                      angleDeg: computedAngle,
                    });
                  }
                }}
                className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Ingen tilknyttet skap (kun manuell pil)</option>
                {sameFloorBoards.length > 0 && (
                  <optgroup label={`Denne etasjen (${activeFloor.name})`}>
                    {sameFloorBoards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                        {b.room ? ` (${b.room})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherFloorBoards.length > 0 && (
                  <optgroup label="Andre etasjer">
                    {otherFloorBoards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} · {b.floorName}
                        {b.room ? ` (${b.room})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {linkedBoardInfo && (
                <div className="mt-1.5 p-2 rounded-lg bg-blue-50/70 border border-blue-200/80 text-[11px] text-blue-900 space-y-1">
                  <div>
                    {autoPointingToBoard
                      ? `Pilen peker automatisk mot «${linkedBoardInfo.name}».`
                      : linkedBoardSameFloor
                      ? `Tilknyttet «${linkedBoardInfo.name}» (manuell pilvinkel).`
                      : `Tilknyttet «${linkedBoardInfo.name}» i ${linkedBoardInfo.floorName}.`}
                  </div>
                  <div className="text-blue-800/90">
                    {inheritingCount > 0
                      ? `${inheritingCount} tilkoblet${inheritingCount === 1 ? ' symbol' : 'e symboler'} arver automatisk dette skapet.`
                      : 'Koble en kabel hit – alle tilkoblede symboler arver dette skapet automatisk.'}
                  </div>
                  {linkedBoardSameFloor && selectedPointer.manualAngle && !isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        const ang =
                          ((Math.round(
                            (Math.atan2(
                              linkedBoardSameFloor.y - selectedPointer.y,
                              linkedBoardSameFloor.x - selectedPointer.x
                            ) *
                              180) /
                              Math.PI
                          ) %
                            360) +
                            360) %
                          360;
                        updateCircuitPointer(selectedPointer.id, {
                          manualAngle: false,
                          angleDeg: ang,
                        });
                      }}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      ↺ Pek automatisk mot skapet igjen
                    </button>
                  )}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-600">
                  Retning (°){autoPointingToBoard ? ' – låst til skap' : ' – manuell'}
                </label>
                <span className="text-[11px] text-slate-500">
                  {Math.round(computedAngle)}°
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step={15}
                  disabled={isReadOnly}
                  value={Math.round(computedAngle)}
                  onChange={(e) =>
                    updateCircuitPointer(selectedPointer.id, {
                      manualAngle: true,
                      angleDeg: ((Number(e.target.value) || 0) % 360 + 360) % 360,
                    })
                  }
                  className="w-20 px-2 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg"
                />
                <input
                  type="range"
                  min={0}
                  max={345}
                  step={15}
                  disabled={isReadOnly}
                  value={Math.round(computedAngle)}
                  onChange={(e) =>
                    updateCircuitPointer(selectedPointer.id, {
                      manualAngle: true,
                      angleDeg: Number(e.target.value),
                    })
                  }
                  className="flex-1 accent-blue-600"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-600">
                  Pillengde (m)
                </label>
                <span className="text-[11px] text-slate-400">
                  Standard {(25 / pixelsPerMeter).toFixed(2).replace('.', ',')} m
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0.1}
                  max={3}
                  step={0.05}
                  disabled={isReadOnly}
                  value={Number((selectedPointer.length / pixelsPerMeter).toFixed(2))}
                  onChange={(e) => {
                    const m = Number(e.target.value);
                    if (!Number.isFinite(m) || m <= 0) return;
                    updateCircuitPointer(selectedPointer.id, {
                      length: Math.max(
                        10,
                        Math.min(220, Math.round(m * pixelsPerMeter))
                      ),
                    });
                  }}
                  className="w-20 px-2 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg"
                />
                <input
                  type="range"
                  min={10}
                  max={120}
                  disabled={isReadOnly}
                  value={Math.round(selectedPointer.length)}
                  onChange={(e) =>
                    updateCircuitPointer(selectedPointer.id, {
                      length: Number(e.target.value),
                    })
                  }
                  className="flex-1 accent-indigo-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Merknad (valgfritt)
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={selectedPointer.note || ''}
                onChange={(e) =>
                  updateCircuitPointer(selectedPointer.id, { note: e.target.value })
                }
                placeholder="f.eks. Fra hovedfordeling"
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() =>
                  updateCircuitPointer(selectedPointer.id, {
                    manualAngle: true,
                    angleDeg: (computedAngle + 45) % 360,
                  })
                }
                className="flex-1 py-2 px-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1"
              >
                <RotateCw className="w-3.5 h-3.5" />
                45°
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() =>
                  updateCircuitPointer(selectedPointer.id, {
                    manualAngle: true,
                    angleDeg: (computedAngle + 180) % 360,
                  })
                }
                className="flex-1 py-2 px-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                Snu
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => deleteCircuitPointer(selectedPointer.id)}
                className="py-2 px-2.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Slett
              </button>
            </div>
          </div>
        );
      })()}

      {/* RISER (STIGEPUNKT / FØR OPP-NED) INSPECTOR */}
      {selectedRiser && (() => {
        const otherFloors = activeRevision.floors
          .filter((f) => f.id !== activeFloor.id)
          .sort((a, b) => a.levelIndex - b.levelIndex);

        const pairedMatches = otherFloors
          .map((f) => ({
            floor: f,
            riser: f.risers.find((r) => r.pairId === selectedRiser.pairId),
          }))
          .filter(
            (x): x is { floor: (typeof otherFloors)[number]; riser: NonNullable<typeof x.riser> } =>
              Boolean(x.riser)
          );

        const defaultTargetId =
          mirrorTargetFloorId && otherFloors.some((f) => f.id === mirrorTargetFloorId)
            ? mirrorTargetFloorId
            : otherFloors[0]?.id || '';

        return (
          <div className="p-4 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <ArrowUpDown className="w-4 h-4 text-teal-600" />
                <h2 className="font-bold text-sm text-slate-900">
                  Etasjeføring (Stigepunkt)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Merke (valgfritt)
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={selectedRiser.label}
                  onChange={(e) =>
                    updateRiser(selectedRiser.id, { label: e.target.value })
                  }
                  placeholder="f.eks. S1"
                  className="w-full px-2.5 py-1.5 text-sm font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kurs (valgfritt)
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={selectedRiser.circuit || ''}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    updateRiser(selectedRiser.id, { circuit: nextVal });
                    triggerCircuitPropagateCheck(
                      selectedRiser.id,
                      [selectedRiser.id],
                      nextVal,
                      { excludeNodeId: selectedRiser.id }
                    );
                  }}
                  placeholder="f.eks. K6"
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            {renderCircuitPropagateBanner(selectedRiser.id)}

            {revisionBoards.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Sikringsskap / Fordeling (synkes mellom etasjer)
                </label>
                <select
                  disabled={isReadOnly}
                  value={selectedRiser.boardId || ''}
                  onChange={(e) =>
                    updateRiser(selectedRiser.id, {
                      boardId: e.target.value || null,
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Automatisk (arves fra tilkoblet kabel / kurspeker)</option>
                  {revisionBoards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.floorName})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Retning
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'up' as RiserDirection, label: 'Før opp ↑' },
                    { id: 'down' as RiserDirection, label: 'Før ned ↓' },
                    { id: 'both' as RiserDirection, label: 'Opp & ned ↕' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => updateRiser(selectedRiser.id, { direction: opt.id })}
                    className={`py-2 px-1.5 rounded-lg border text-xs font-semibold transition ${
                      selectedRiser.direction === opt.id
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Linked / paired floors section */}
            <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2.5">
              <div className="text-xs font-bold text-teal-950">
                Kobling mellom etasjer
              </div>

              {pairedMatches.length > 0 ? (
                <div className="space-y-1.5">
                  {pairedMatches.map(({ floor, riser }) => (
                    <button
                      key={riser.id}
                      type="button"
                      onClick={() => {
                        setActiveFloor(floor.id);
                        setSelectedEntity({ type: 'riser', id: riser.id });
                        requestStageFocus(riser.x, riser.y, 1.35);
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-between transition shadow-sm"
                    >
                      <span>
                        Hopp til {floor.name} (
                        {riser.direction === 'up'
                          ? '↑'
                          : riser.direction === 'down'
                          ? '↓'
                          : '↕'}
                        {riser.label?.trim() ? ` ${riser.label.trim()}` : ''})
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
              ) : otherFloors.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-teal-900">
                    Ikke koblet til en annen etasje ennå. Opprett et speilet punkt på eksakt samme referansekoordinat:
                  </p>
                  <div className="flex items-center gap-1.5">
                    <select
                      disabled={isReadOnly}
                      value={defaultTargetId}
                      onChange={(e) => setMirrorTargetFloorId(e.target.value)}
                      className="flex-1 px-2 py-1.5 text-xs border border-teal-300 rounded-lg bg-white"
                    >
                      {otherFloors.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isReadOnly || !defaultTargetId}
                      onClick={() => {
                        if (defaultTargetId) {
                          createMirrorForRiser(selectedRiser.id, defaultTargetId);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shrink-0"
                    >
                      Opprett
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-teal-900">
                  Legg til flere etasjer i etasjelinjen øverst for å koble sammen.
                </p>
              )}

              <label className="flex items-center gap-2 pt-1 text-xs text-teal-950 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={selectedRiser.syncPosition}
                  onChange={(e) =>
                    updateRiser(selectedRiser.id, { syncPosition: e.target.checked })
                  }
                  className="w-4 h-4 rounded accent-teal-600"
                />
                <span>Synkroniser posisjon ved flytting</span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Merknad
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={selectedRiser.note || ''}
                onChange={(e) =>
                  updateRiser(selectedRiser.id, { note: e.target.value })
                }
                placeholder="f.eks. 20mm K-rør i sjakt"
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-col gap-1.5 pt-1">
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => deleteRiser(selectedRiser.id, false)}
                className="w-full py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <Trash2 className="w-4 h-4" />
                Slett kun i {activeFloor.name}
              </button>
              {pairedMatches.length > 0 && (
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => deleteRiser(selectedRiser.id, true)}
                  className="w-full py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-[11px] font-semibold disabled:opacity-40"
                >
                  {selectedRiser.label?.trim()
                    ? `Slett hele paret (${selectedRiser.label.trim()}) i alle etasjer`
                    : 'Slett hele paret i alle etasjer'}
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* WALL INSPECTOR (med eksakte numeriske inndatafelt!) */}
      {selectedWall && (
        <div className="p-4 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <PenLine className="w-4 h-4 text-slate-700" />
              <h2 className="font-bold text-sm text-slate-900">Vegg</h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEntity(null)}
              className="p-1 rounded hover:bg-slate-100 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Wall Length (mm & m) + Thickness + Curve (buet vegg) */}
          {(() => {
            const chordLenPx = Math.hypot(
              selectedWall.points[2] - selectedWall.points[0],
              selectedWall.points[3] - selectedWall.points[1]
            );
            const arcLenPx = computeWallArcLengthPx(selectedWall);
            const lenMm = Math.round((chordLenPx / pixelsPerMeter) * 1000);
            const arcLenM = (arcLenPx / pixelsPerMeter).toFixed(2).replace('.', ',');
            const thicknessMm = Math.round((selectedWall.thickness / pixelsPerMeter) * 1000);
            const curvePx = selectedWall.curveOffset || 0;
            const curveM = Number((curvePx / pixelsPerMeter).toFixed(2));
            const maxCurvePx = Math.max(120, Math.round(chordLenPx * 0.75));
            const isCurved = Math.abs(curvePx) >= 1;

            return (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-600">
                      {isCurved ? 'Spennvidde (mm)' : 'Lengde (mm)'}
                    </label>
                    <span className="text-[11px] text-slate-500">
                      {isCurved
                        ? `Buelengde: ${arcLenM} m`
                        : `${(lenMm / 1000).toFixed(2).replace('.', ',')} m`}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={100}
                    max={50000}
                    step={50}
                    disabled={isReadOnly}
                    value={lenMm}
                    onChange={(e) => {
                      const nextMm = Number(e.target.value);
                      if (!Number.isFinite(nextMm) || nextMm < 50) return;
                      const nextPx = (nextMm / 1000) * pixelsPerMeter;
                      updateWall(selectedWall.id, {
                        points: resizeWallLength(selectedWall.points, nextPx),
                      });
                    }}
                    className="w-full px-2.5 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Buet vegg (pilhøyde / utbuling) */}
                <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700">
                      Bue / utbuling (m)
                    </label>
                    <input
                      type="number"
                      min={-15}
                      max={15}
                      step={0.05}
                      disabled={isReadOnly}
                      value={curveM}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        if (!Number.isFinite(m)) return;
                        const px = Math.round(m * pixelsPerMeter);
                        updateWall(selectedWall.id, {
                          curveOffset: px === 0 ? undefined : px,
                        });
                      }}
                      className="w-20 px-2 py-1 text-xs font-semibold text-right border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <input
                    type="range"
                    min={-maxCurvePx}
                    max={maxCurvePx}
                    step={2}
                    disabled={isReadOnly}
                    value={Math.max(-maxCurvePx, Math.min(maxCurvePx, curvePx))}
                    onChange={(e) => {
                      const px = Number(e.target.value);
                      updateWall(selectedWall.id, {
                        curveOffset: Math.abs(px) < 4 ? undefined : px,
                      });
                    }}
                    className="w-full accent-amber-600"
                  />
                  <div className="text-[10px] text-slate-500 leading-snug">
                    Dra det oransje midtpunktet på veggen i tegningen, eller juster pilhøyden her.
                  </div>
                  {isCurved && (
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() =>
                          updateWall(selectedWall.id, {
                            curveOffset: -curvePx,
                          })
                        }
                        className="py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1"
                      >
                        <FlipHorizontal2 className="w-3.5 h-3.5" />
                        Speilvend
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() =>
                          updateWall(selectedWall.id, {
                            curveOffset: undefined,
                          })
                        }
                        className="py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-50 text-xs font-semibold text-amber-800"
                      >
                        Rett ut vegg
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-600">
                      Veggtykkelse (mm)
                    </label>
                    <span className="text-[11px] text-slate-500">
                      {(thicknessMm / 1000).toFixed(2).replace('.', ',')} m
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={40}
                      max={600}
                      step={10}
                      disabled={isReadOnly}
                      value={thicknessMm}
                      onChange={(e) => {
                        const mm = Number(e.target.value);
                        if (!Number.isFinite(mm) || mm < 20) return;
                        const px = Math.max(3, Math.min(40, Math.round((mm / 1000) * pixelsPerMeter)));
                        updateWall(selectedWall.id, { thickness: px });
                      }}
                      className="w-24 px-2.5 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      type="range"
                      min={4}
                      max={24}
                      disabled={isReadOnly}
                      value={selectedWall.thickness}
                      onChange={(e) =>
                        updateWall(selectedWall.id, { thickness: Number(e.target.value) })
                      }
                      className="flex-1 accent-blue-600"
                    />
                  </div>
                </div>
              </>
            );
          })()}

          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => deleteWall(selectedWall.id)}
            className="w-full py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
            Slett vegg
          </button>
        </div>
      )}

      {/* OPENING (DOOR / WINDOW) INSPECTOR (med eksakte numeriske inndatafelt!) */}
      {selectedOpening && (
        <div className="p-4 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <DoorOpen className="w-4 h-4 text-slate-700" />
              <h2 className="font-bold text-sm text-slate-900">
                {selectedOpening.type === 'door'
                  ? selectedOpening.noDoor
                    ? 'Veggåpning (uten dør)'
                    : 'Dør'
                  : 'Vindu'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEntity(null)}
              className="p-1 rounded hover:bg-slate-100 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {selectedOpening.type === 'door' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-600">
                Type åpning
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => updateOpening(selectedOpening.id, { noDoor: false })}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-semibold transition disabled:opacity-40 ${
                    !selectedOpening.noDoor
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Dør m/slag
                </button>
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => updateOpening(selectedOpening.id, { noDoor: true })}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-semibold transition disabled:opacity-40 ${
                    selectedOpening.noDoor
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Kun åpning
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                «Kun åpning» lager en ren gjennomgang i veggen uten dørblad, så du slipper å tegne to separate vegger.
              </p>
            </div>
          )}

          {(() => {
            const widthMm = Math.round((selectedOpening.width / pixelsPerMeter) * 1000);
            return (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-600">
                      Bredde (mm)
                    </label>
                    <span className="text-[11px] text-slate-500">
                      {(widthMm / 1000).toFixed(2)} m
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={300}
                      max={4000}
                      step={50}
                      disabled={isReadOnly}
                      value={widthMm}
                      onChange={(e) => {
                        const mm = Number(e.target.value);
                        if (!Number.isFinite(mm) || mm < 200) return;
                        const px = Math.max(20, Math.round((mm / 1000) * pixelsPerMeter));
                        updateOpening(selectedOpening.id, { width: px });
                      }}
                      className="w-24 px-2.5 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      type="range"
                      min={32}
                      max={240}
                      disabled={isReadOnly}
                      value={selectedOpening.width}
                      onChange={(e) =>
                        updateOpening(selectedOpening.id, { width: Number(e.target.value) })
                      }
                      className="flex-1 accent-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Rotasjon (°)
                  </label>
                  <input
                    type="number"
                    step={15}
                    disabled={isReadOnly}
                    value={Math.round(selectedOpening.rotation)}
                    onChange={(e) =>
                      updateOpening(selectedOpening.id, {
                        rotation: ((Number(e.target.value) || 0) % 360 + 360) % 360,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </>
            );
          })()}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() =>
                updateOpening(selectedOpening.id, {
                  rotation: (selectedOpening.rotation + 90) % 360,
                })
              }
              className="flex-1 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Roter 90°
            </button>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() =>
                updateOpening(selectedOpening.id, {
                  rotation: (selectedOpening.rotation + 180) % 360,
                })
              }
              className="py-2 px-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1 disabled:opacity-40"
              title="Snu slagretning 180°"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              Snu
            </button>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => deleteOpening(selectedOpening.id)}
              className="py-2 px-3 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ROOM ZONE INSPECTOR */}
      {selectedRoom && (() => {
        const polyPts = getRoomPolygonPoints(selectedRoom);
        const vertexCount = Math.floor(polyPts.length / 2);
        const isCustomPolygon = Boolean(selectedRoom.points && selectedRoom.points.length >= 6);
        const areaM2 = (
          computeRoomAreaPx2(selectedRoom) /
          (pixelsPerMeter * pixelsPerMeter)
        )
          .toFixed(1)
          .replace('.', ',');
        const perimeterM = (computeRoomPerimeterPx(selectedRoom) / pixelsPerMeter)
          .toFixed(1)
          .replace('.', ',');
        const symbolsInsideCount = activeFloor.symbols.filter((sym) => {
          const def = findSymbolDefinition(sym.symbolTypeId, project.customSymbols);
          return Boolean(findRoomForSymbol([selectedRoom], sym, def));
        }).length;
        const normCheck = evaluateRoomSocketNorm(
          selectedRoom,
          activeFloor,
          pixelsPerMeter,
          project.customSymbols
        );

        return (
          <div className="p-4 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <LayoutGrid className="w-4 h-4 text-emerald-600" />
                <div>
                  <h2 className="font-bold text-sm text-slate-900">Romsone</h2>
                  <p className="text-[11px] text-slate-500">
                    {areaM2} m² · Omkrets {perimeterM} m · {vertexCount} hjørner
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Bolignorm-sjekk (NEK 400-8-823) for dette rommet */}
            <div
              className={`p-3 rounded-xl border space-y-2 ${
                normCheck.status === 'ok'
                  ? 'bg-emerald-50 border-emerald-300'
                  : normCheck.status === 'missing'
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Plug
                    className={`w-3.5 h-3.5 shrink-0 ${
                      normCheck.status === 'ok'
                        ? 'text-emerald-600'
                        : normCheck.status === 'missing'
                        ? 'text-amber-600'
                        : 'text-slate-500'
                    }`}
                  />
                  <span>Bolignorm (NEK 400-8-823)</span>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                  {normCheck.classification.label}
                </span>
              </div>

              {normCheck.requiredOutlets !== null ? (
                <>
                  <div className="flex items-center justify-between bg-white/90 rounded-lg px-2.5 py-2 border border-slate-200/80">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Stikkontakt-uttak
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {normCheck.actualOutlets} / {normCheck.requiredOutlets} uttak
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {normCheck.doubleCount} doble · {normCheck.singleCount} enkle
                        {normCheck.threePhaseCount > 0
                          ? ` · ${normCheck.threePhaseCount} stk 3-fas`
                          : ''}
                      </div>
                    </div>
                    <div
                      className={`px-2 py-1 rounded-lg text-xs font-bold text-center ${
                        normCheck.status === 'ok'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-200/90 text-amber-950'
                      }`}
                    >
                      {normCheck.status === 'ok'
                        ? '✓ Minstekrav OK'
                        : `Mangler ${normCheck.missingOutlets} uttak`}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-700 leading-snug">
                    <strong>Krav:</strong> {normCheck.ruleSummary}.
                  </div>
                  {normCheck.normNote && (
                    <div className="text-[10.5px] text-slate-600 leading-snug">
                      {normCheck.normNote}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-slate-600 leading-snug">
                  {normCheck.ruleSummary} – f.eks. <em>Kjellerstue</em>,{' '}
                  <em>Soverom 1</em>, <em>Kjøkken</em>, <em>Bad</em>, <em>Gang</em> eller{' '}
                  <em>Bod</em>.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Romnavn (brukes i kursliste &amp; bestilling)
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={selectedRoom.name}
                onChange={(e) =>
                  updateRoom(selectedRoom.id, { name: e.target.value }, true)
                }
                placeholder="f.eks. Stue, Kjøkken, Bad"
                className="w-full px-2.5 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Beskrivelse av rommet
              </label>
              <textarea
                rows={2}
                disabled={isReadOnly}
                value={selectedRoom.description || ''}
                onChange={(e) =>
                  updateRoom(selectedRoom.id, { description: e.target.value }, false)
                }
                placeholder="f.eks. Hovedstue med spiseplass, varmekabel under parkett…"
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Farge på sone
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                {ROOM_COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => updateRoom(selectedRoom.id, { color: col }, false)}
                    className={`w-7 h-7 rounded-full border-2 transition ${
                      selectedRoom.color === col
                        ? 'border-slate-900 scale-110 shadow'
                        : 'border-white shadow-sm'
                    }`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
            </div>

            {!isCustomPolygon ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Bredde (m)
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={50}
                    step={0.1}
                    disabled={isReadOnly}
                    value={Number((selectedRoom.width / pixelsPerMeter).toFixed(2))}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      if (!Number.isFinite(m) || m <= 0) return;
                      updateRoom(
                        selectedRoom.id,
                        { width: Math.max(40, Math.round(m * pixelsPerMeter)) },
                        false
                      );
                    }}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Høyde (m)
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={50}
                    step={0.1}
                    disabled={isReadOnly}
                    value={Number((selectedRoom.height / pixelsPerMeter).toFixed(2))}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      if (!Number.isFinite(m) || m <= 0) return;
                      updateRoom(
                        selectedRoom.id,
                        { height: Math.max(40, Math.round(m * pixelsPerMeter)) },
                        false
                      );
                    }}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 border border-slate-200 py-2 px-2">
                  <div className="text-sm font-bold text-slate-900">{areaM2} m²</div>
                  <div className="text-[10px] font-medium text-slate-500">Nøyaktig areal</div>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 py-2 px-2">
                  <div className="text-sm font-bold text-slate-900">{perimeterM} m</div>
                  <div className="text-[10px] font-medium text-slate-500">
                    Omkrets ({vertexCount} hjørner)
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5 text-[11px] text-emerald-950 leading-snug">
              <strong>Tips for L-form / nisjer:</strong> Dra i de blå/hvite hjørnene på
              tegningen, trykk på en grønn <strong>«+»</strong> midt på en kant for å legge til
              flere hjørner, eller dobbeltklikk et hjørne for å fjerne det.
            </div>

            {!isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  const updated = assignRoomToSymbolsInside(selectedRoom.id);
                  onNotify?.(
                    `Koblet «${selectedRoom.name}» til ${updated} punkt${
                      updated === 1 ? '' : 'er'
                    } innenfor romsonen.`
                  );
                }}
                className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
              >
                Tildel «{selectedRoom.name}» til punkter i sonen ({symbolsInsideCount})
              </button>
            )}

            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => deleteRoom(selectedRoom.id)}
              className="w-full py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <Trash2 className="w-4 h-4" />
              Slett romsone
            </button>
          </div>
        );
      })()}

      {/* REVISION CLOUD INSPECTOR */}
      {selectedCloud && (
        <div className="p-4 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-red-600" />
              <h2 className="font-bold text-sm text-slate-900">Revisjonssky</h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEntity(null)}
              className="p-1 rounded hover:bg-slate-100 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Merke (f.eks. Δ1)
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={selectedCloud.label}
              onChange={(e) =>
                updateRevisionCloud(selectedCloud.id, { label: e.target.value })
              }
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Bredde (m)
              </label>
              <input
                type="number"
                min={0.4}
                max={30}
                step={0.1}
                disabled={isReadOnly}
                value={Number((selectedCloud.width / pixelsPerMeter).toFixed(2))}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  if (!Number.isFinite(m) || m <= 0) return;
                  updateRevisionCloud(selectedCloud.id, {
                    width: Math.max(30, Math.round(m * pixelsPerMeter)),
                  });
                }}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Høyde (m)
              </label>
              <input
                type="number"
                min={0.4}
                max={30}
                step={0.1}
                disabled={isReadOnly}
                value={Number((selectedCloud.height / pixelsPerMeter).toFixed(2))}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  if (!Number.isFinite(m) || m <= 0) return;
                  updateRevisionCloud(selectedCloud.id, {
                    height: Math.max(30, Math.round(m * pixelsPerMeter)),
                  });
                }}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Endringsmerknad
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={selectedCloud.note || ''}
              onChange={(e) =>
                updateRevisionCloud(selectedCloud.id, { note: e.target.value })
              }
              placeholder="f.eks. Ekstra stikk etter befaring"
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => deleteRevisionCloud(selectedCloud.id)}
            className="w-full py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
            Slett revisjonssky
          </button>
        </div>
      )}

      {/* TEXT NOTE INSPECTOR */}
      {selectedTextNote && (
        <div className="p-4 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Type className="w-4 h-4 text-amber-600" />
              Tekstnotat på tegning
            </h3>
            <button
              type="button"
              onClick={() => setSelectedEntity(null)}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Tekst (støtter flere linjer)
            </label>
            <textarea
              rows={3}
              disabled={isReadOnly}
              value={selectedTextNote.text}
              onChange={(e) =>
                updateTextNote(selectedTextNote.id, { text: e.target.value })
              }
              placeholder="Skriv beskrivelse, merknad eller huskelapp..."
              className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Skriftstørrelse (px)
              </label>
              <input
                type="number"
                min={9}
                max={48}
                step={1}
                disabled={isReadOnly}
                value={selectedTextNote.fontSize}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  updateTextNote(selectedTextNote.id, {
                    fontSize: Math.max(9, Math.min(48, Math.round(v))),
                  });
                }}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Bakgrunn
              </label>
              <select
                disabled={isReadOnly}
                value={selectedTextNote.background || 'none'}
                onChange={(e) =>
                  updateTextNote(selectedTextNote.id, {
                    background: e.target.value as TextNoteBackground,
                  })
                }
                className="w-full px-2 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="none">Ingen bakgrunn</option>
                <option value="white">Hvit boks</option>
                <option value="yellow">Gul huskelapp</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Tekstfarge
            </label>
            <div className="flex items-center gap-2">
              {[
                { hex: '#0f172a', label: 'Svart' },
                { hex: '#1d4ed8', label: 'Blå' },
                { hex: '#dc2626', label: 'Rød' },
                { hex: '#059669', label: 'Grønn' },
                { hex: '#b45309', label: 'Oransje' },
              ].map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => updateTextNote(selectedTextNote.id, { color: c.hex })}
                  className={`w-7 h-7 rounded-full border-2 transition ${
                    selectedTextNote.color === c.hex
                      ? 'border-slate-900 scale-110 ring-2 ring-blue-300'
                      : 'border-white shadow'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.label}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex-1 flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={Boolean(selectedTextNote.bold)}
                onChange={(e) =>
                  updateTextNote(selectedTextNote.id, { bold: e.target.checked })
                }
                className="w-4 h-4 rounded accent-blue-600"
              />
              Fet skrift
            </label>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() =>
                updateTextNote(selectedTextNote.id, {
                  rotation: ((selectedTextNote.rotation || 0) + 90) % 360,
                })
              }
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1"
              title="Roter tekst 90° (R)"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Roter 90°
            </button>
          </div>

          <p className="text-[11px] text-slate-500 leading-snug bg-slate-50 border border-slate-200 rounded-lg p-2.5">
            Tips: Du kan skjule eller vise alle tekstnotater samlet under{' '}
            <strong>Visning → Tekst og notater på tegning</strong> (også ved PDF-eksport).
          </p>

          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => deleteTextNote(selectedTextNote.id)}
            className="w-full py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
            Slett tekstnotat
          </button>
        </div>
      )}

      {/* Fullscreen Photo Lightbox Preview */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white z-10"
              title="Lukk forhåndsvisning"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxPhoto.dataUrl}
              alt={lightboxPhoto.caption || 'Bilde'}
              className="w-full max-h-[75vh] object-contain bg-slate-900"
            />
            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span
                  className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold text-white mr-2"
                  style={{
                    backgroundColor: getPhotoCategoryMeta(lightboxPhoto.category).color,
                  }}
                >
                  {getPhotoCategoryMeta(lightboxPhoto.category).label}
                </span>
                <span className="font-semibold text-slate-900">
                  {lightboxPhoto.caption || 'Uten beskrivelse'}
                </span>
              </div>
              <span className="text-slate-500">
                {formatNorwegianDateTime(lightboxPhoto.takenAt)}
              </span>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
