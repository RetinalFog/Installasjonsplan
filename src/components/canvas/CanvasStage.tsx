import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Arc,
  Arrow,
  Circle,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Path,
  Rect,
  RegularPolygon,
  Shape,
  Stage,
  Text,
} from 'react-konva';
import type Konva from 'konva';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  BoxSelect,
  Check,
  Cloud,
  Crosshair,
  Eye,
  EyeOff,
  FileDown,
  Frame,
  LayoutGrid,
  Link2,
  Lock,
  Maximize2,
  Minus,
  MoveHorizontal,
  Plus,
  Ruler,
  Sparkles,
  Spline,
  Trash2,
  Type,
  Unlock,
  X,
} from 'lucide-react';
import {
  collectGenericPresets,
  getActiveFloorFromRevision,
  useProjectStore,
} from '../../store/useProjectStore';
import {
  findSymbolDefinition,
  getAllSymbols,
  isGenericBoxSymbol,
} from '../../data/symbols';
import { useCachedImage } from '../../hooks/useCachedImage';
import {
  buildRevisionCloudSvgPath,
  computeConnectionGeometry,
  computeOverlayTransform,
  computePointsBounds,
  computePolygonAreaPx2,
  computeWallArcLengthPx,
  computeWallCurveOffsetFromPoint,
  getRoomLabelAnchor,
  getRoomPolygonPoints,
  getSymbolOutwardNormal,
  getWallCurveMidpoint,
  getWallLineCap,
  isCurvedWall,
  measureTextNoteLayout,
  projectPointOntoNearestWall,
  resolveOpeningWallThickness,
  sampleWallPolyline,
  snapStartPoint,
  snapSymbolToWall,
  snapWallPoint,
  WallSnapLock,
} from '../../utils/geometryUtils';
import {
  computeRevisionDiff,
  findPreviousApprovedRevision,
  generateSuggestedRevisionCloudsForFloor,
} from '../../utils/diffUtils';
import { getSymbolVisualCenterOffset, SymbolNode } from './SymbolNode';
import { TitleBlockNode } from './TitleBlockLayer';
import { SymbolLegendNode } from './SymbolLegendNode';
import { RiserNode } from './RiserNode';
import { PrintFrameLayer } from './PrintFrameLayer';
import {
  checkContentFitsPrintFrame,
  computePrintFrameMetrics,
  formatScaleLabel,
  PAPER_SIZE_ORDER,
  resolvePrintSettings,
  snapTitleBlockInsideIfNearFrame,
  STANDARD_SCALES,
} from '../../utils/printUtils';
import {
  computeSmartGuides,
  findCommonRoomForSymbols,
  formatMetersShort,
  SmartGuideResult,
} from '../../utils/alignmentUtils';
import {
  computeHeatingCableMetrics,
  formatNoDecimal,
} from '../../utils/heatingCableUtils';
import {
  DiffChangeKind,
  Opening,
  PaperSize,
  PlacedSymbol,
  RiserDirection,
  RiserPoint,
  ROOM_COLORS,
} from '../../types/project';

interface CanvasStageProps {
  stageRef: React.MutableRefObject<Konva.Stage | null>;
  onScaleLineDrawn: (pixelLength: number, anchorWorld?: { x: number; y: number }) => void;
  onOpenShortcutsModal?: () => void;
  onOpenPdfExportModal?: () => void;
  onNotify?: (msg: string) => void;
}

interface DraftLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  angleDeg?: number;
}

interface DraftWallState {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  angleDeg: number;
  phase: 'dragging' | 'placing-end';
  lockedAngleDeg?: number | null;
}

/**
 * Parser vegg-lengde fra brukerinput, f.eks. "5", "5m", "4,5", "250cm", "1200mm" -> meter.
 */
function parseWallLengthMeters(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(',', '.');
  if (!cleaned) return null;
  const m = cleaned.match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m)?$/);
  if (!m) return null;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val) || val <= 0) return null;
  const unit = m[2] || 'm';
  const meters = unit === 'mm' ? val / 1000 : unit === 'cm' ? val / 100 : val;
  if (meters < 0.02 || meters > 250) return null;
  return meters;
}

interface DraftRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface PendingTouchPlacement {
  kind: 'symbol' | 'door' | 'window' | 'riser';
  x: number;
  y: number;
  rotation: number;
  snapped: boolean;
  symbolTypeId?: string;
}

function getTouchDistance(t1: Touch, t2: Touch): number {
  return Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
}

function getTouchCenter(t1: Touch, t2: Touch): { x: number; y: number } {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  };
}

function resolveTextNoteDisplayColor(
  rawColor: string | undefined,
  bgMode: string,
  darkCanvas: boolean
): string {
  const base = (rawColor || '#0f172a').trim();
  if (!darkCanvas || bgMode !== 'none') return base;
  const m = base.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return base;
  const hex =
    m[1].length === 3
      ? m[1]
          .split('')
          .map((c) => c + c)
          .join('')
      : m[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum < 115) {
    if (b > r + 35 && b > g + 20) return '#93c5fd';
    return '#f1f5f9';
  }
  return base;
}

const OpeningNodeInner: React.FC<{
  opening: Opening;
  wallThickness?: number;
  isSelected: boolean;
  canDrag: boolean;
  isGhost?: boolean;
  darkCanvas?: boolean;
  onSelect: (opening: Opening) => void;
  onDragMove?: (opening: Opening, x: number, y: number, node: Konva.Node) => void;
  onDragEnd: (opening: Opening, x: number, y: number) => void;
}> = ({
  opening,
  wallThickness = 10,
  isSelected,
  canDrag,
  isGhost,
  darkCanvas = false,
  onSelect,
  onDragMove,
  onDragEnd,
}) => {
  const halfW = opening.width / 2;
  const t = Math.max(8, wallThickness);
  const halfT = t / 2;
  const cutHalf = halfT + 1.5;
  const cutFill = isGhost
    ? darkCanvas
      ? 'rgba(30, 58, 138, 0.7)'
      : 'rgba(219, 234, 254, 0.85)'
    : darkCanvas
    ? '#141b26'
    : '#f8fafc';
  const jambStroke = darkCanvas ? '#e2e8f0' : '#0f172a';
  const leafStroke = darkCanvas ? '#cbd5e1' : '#334155';
  const arcStroke = darkCanvas ? '#94a3b8' : '#64748b';
  const winFill = darkCanvas ? '#0c4a6e' : '#f0f9ff';
  const winStroke = darkCanvas ? '#38bdf8' : '#0284c7';
  const winJamb = darkCanvas ? '#e2e8f0' : '#1e293b';

  return (
    <Group
      x={opening.x}
      y={opening.y}
      rotation={opening.rotation}
      draggable={canDrag && !isGhost}
      listening={!isGhost}
      opacity={isGhost ? 0.65 : 1}
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect(opening);
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect(opening);
      }}
      onDragMove={(e) => {
        if (onDragMove) {
          onDragMove(opening, e.target.x(), e.target.y(), e.target);
        }
      }}
      onDragEnd={(e) => {
        onDragEnd(opening, Math.round(e.target.x()), Math.round(e.target.y()));
      }}
    >
      <Rect
        x={-halfW}
        y={-cutHalf}
        width={opening.width}
        height={cutHalf * 2}
        fill={cutFill}
        stroke={isSelected || isGhost ? '#3b82f6' : undefined}
        strokeWidth={isSelected || isGhost ? 1.5 : 0}
        perfectDrawEnabled={false}
      />

      {opening.type === 'door' ? (
        <Group listening={false}>
          <Line
            points={[-halfW, -halfT, -halfW, halfT]}
            stroke={jambStroke}
            strokeWidth={2.5}
            perfectDrawEnabled={false}
            shadowForStrokeEnabled={false}
          />
          <Line
            points={[halfW, -halfT, halfW, halfT]}
            stroke={jambStroke}
            strokeWidth={2.5}
            perfectDrawEnabled={false}
            shadowForStrokeEnabled={false}
          />
          {!opening.noDoor && (
            <>
              <Line
                points={[-halfW, 0, -halfW, -opening.width]}
                stroke={leafStroke}
                strokeWidth={3}
                lineCap="round"
                perfectDrawEnabled={false}
                shadowForStrokeEnabled={false}
              />
              <Arc
                x={-halfW}
                y={0}
                innerRadius={opening.width}
                outerRadius={opening.width}
                angle={90}
                rotation={-90}
                stroke={arcStroke}
                strokeWidth={1.3}
                dash={[4, 3]}
                perfectDrawEnabled={false}
                shadowForStrokeEnabled={false}
              />
            </>
          )}
        </Group>
      ) : (
        <Group listening={false}>
          <Rect
            x={-halfW}
            y={-halfT}
            width={opening.width}
            height={t}
            fill={winFill}
            stroke={winStroke}
            strokeWidth={1.6}
            perfectDrawEnabled={false}
          />
          {t >= 11 ? (
            <>
              <Line
                points={[-halfW, -t * 0.16, halfW, -t * 0.16]}
                stroke={winStroke}
                strokeWidth={1.1}
                perfectDrawEnabled={false}
              />
              <Line
                points={[-halfW, t * 0.16, halfW, t * 0.16]}
                stroke={winStroke}
                strokeWidth={1.1}
                perfectDrawEnabled={false}
              />
            </>
          ) : (
            <Line
              points={[-halfW, 0, halfW, 0]}
              stroke={winStroke}
              strokeWidth={1.2}
              perfectDrawEnabled={false}
            />
          )}
          <Line
            points={[-halfW, -halfT, -halfW, halfT]}
            stroke={winJamb}
            strokeWidth={2}
            perfectDrawEnabled={false}
          />
          <Line
            points={[halfW, -halfT, halfW, halfT]}
            stroke={winJamb}
            strokeWidth={2}
            perfectDrawEnabled={false}
          />
        </Group>
      )}
    </Group>
  );
};

const OpeningNode = React.memo(OpeningNodeInner);

export const CanvasStage: React.FC<CanvasStageProps> = ({
  stageRef,
  onScaleLineDrawn,
  onOpenShortcutsModal,
  onOpenPdfExportModal,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [stageScale, setStageScale] = useState(0.9);
  const [stagePos, setStagePos] = useState({ x: 40, y: 20 });
  const stageScaleRef = useRef(stageScale);
  const stagePosRef = useRef(stagePos);
  const stageTransformRafRef = useRef<number | null>(null);
  const wheelSyncTimerRef = useRef<number | null>(null);
  const zoomBadgeRef = useRef<HTMLSpanElement | null>(null);

  const applyStageTransformImperative = useCallback(
    (nextX: number, nextY: number, nextScale?: number) => {
      const targetScale = nextScale ?? stageScaleRef.current;
      stagePosRef.current = { x: nextX, y: nextY };
      stageScaleRef.current = targetScale;

      if (zoomBadgeRef.current) {
        zoomBadgeRef.current.textContent = `${Math.round(targetScale * 100)}%`;
      }

      if (stageTransformRafRef.current === null) {
        stageTransformRafRef.current = window.requestAnimationFrame(() => {
          stageTransformRafRef.current = null;
          const stage = stageRef.current;
          if (!stage) return;
          stage.position(stagePosRef.current);
          stage.scale({ x: stageScaleRef.current, y: stageScaleRef.current });
          // Draw visible scene canvases only during interactive pan/zoom (skips hit-canvas redraws until commit)
          const layers = stage.getLayers();
          for (let i = 0; i < layers.length; i++) {
            layers[i].drawScene();
          }
        });
      }
    },
    [stageRef]
  );

  const commitStageTransformToReact = useCallback(() => {
    if (stageTransformRafRef.current !== null) {
      window.cancelAnimationFrame(stageTransformRafRef.current);
      stageTransformRafRef.current = null;
    }
    const stage = stageRef.current;
    if (stage) {
      stage.position(stagePosRef.current);
      stage.scale({ x: stageScaleRef.current, y: stageScaleRef.current });
      stage.batchDraw();
    }
    const committedPos = stagePosRef.current;
    const committedScale = stageScaleRef.current;
    setStagePos((prev) =>
      prev.x === committedPos.x && prev.y === committedPos.y
        ? prev
        : { x: committedPos.x, y: committedPos.y }
    );
    setStageScale((prev) => (prev === committedScale ? prev : committedScale));
  }, [stageRef]);

  const setStageTransformImmediate = useCallback(
    (nextPos: { x: number; y: number }, nextScale?: number) => {
      if (stageTransformRafRef.current !== null) {
        window.cancelAnimationFrame(stageTransformRafRef.current);
        stageTransformRafRef.current = null;
      }
      if (wheelSyncTimerRef.current !== null) {
        window.clearTimeout(wheelSyncTimerRef.current);
        wheelSyncTimerRef.current = null;
      }
      const targetScale = nextScale ?? stageScaleRef.current;
      stagePosRef.current = nextPos;
      stageScaleRef.current = targetScale;
      if (zoomBadgeRef.current) {
        zoomBadgeRef.current.textContent = `${Math.round(targetScale * 100)}%`;
      }
      const stage = stageRef.current;
      if (stage) {
        stage.position(nextPos);
        stage.scale({ x: targetScale, y: targetScale });
        stage.batchDraw();
      }
      setStagePos(nextPos);
      if (nextScale !== undefined) {
        setStageScale(nextScale);
      }
    },
    [stageRef]
  );

  useEffect(() => {
    return () => {
      if (stageTransformRafRef.current !== null) {
        window.cancelAnimationFrame(stageTransformRafRef.current);
      }
      if (wheelSyncTimerRef.current !== null) {
        window.clearTimeout(wheelSyncTimerRef.current);
      }
    };
  }, []);

  const [isSpaceDown, setIsSpaceDown] = useState(false);
  const [isAltDown, setIsAltDown] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    stageX: number;
    stageY: number;
    moved: boolean;
    deselectOnClick: boolean;
  } | null>(null);

  const [draftWall, setDraftWall] = useState<DraftWallState | null>(null);
  const [wallLengthInput, setWallLengthInput] = useState('');
  const [wallAngleInput, setWallAngleInput] = useState('');
  const [wallChainMode, setWallChainMode] = useState(false);
  const [wallEndpointDrag, setWallEndpointDrag] = useState<{
    wallId: string;
    points: [number, number, number, number];
    angleDeg: number;
  } | null>(null);
  const [wallCurveDrag, setWallCurveDrag] = useState<{
    wallId: string;
    curveOffset: number;
  } | null>(null);
  const [draftScaleLine, setDraftScaleLine] = useState<DraftLine | null>(null);
  const [measureLine, setMeasureLine] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    phase: 'dragging' | 'awaiting-second' | 'done';
  } | null>(null);
  const [doorNoDoorDefault, setDoorNoDoorDefault] = useState(false);
  const [draftCloud, setDraftCloud] = useState<DraftRect | null>(null);
  const [draftRoom, setDraftRoom] = useState<DraftRect | null>(null);
  const [roomDrawMode, setRoomDrawMode] = useState<'polygon' | 'rect'>('polygon');
  const [draftRoomPoly, setDraftRoomPoly] = useState<Array<{ x: number; y: number }>>([]);
  const [roomVertexDrag, setRoomVertexDrag] = useState<{
    roomId: string;
    points: number[];
  } | null>(null);
  const [draftPointer, setDraftPointer] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    circuit: string;
  } | null>(null);
  const [defaultPointerCircuit, setDefaultPointerCircuit] = useState('K1');
  const [hoverWorld, setHoverWorld] = useState<{ x: number; y: number } | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const pendingHoverWorldRef = useRef<{ x: number; y: number } | null>(null);
  const scheduleHoverWorld = useCallback((pt: { x: number; y: number } | null) => {
    pendingHoverWorldRef.current = pt;
    if (hoverRafRef.current !== null) return;
    hoverRafRef.current = window.requestAnimationFrame(() => {
      hoverRafRef.current = null;
      setHoverWorld(pendingHoverWorldRef.current);
    });
  }, []);
  useEffect(() => {
    return () => {
      if (hoverRafRef.current !== null) {
        window.cancelAnimationFrame(hoverRafRef.current);
      }
    };
  }, []);
  const [pendingTouch, setPendingTouch] = useState<PendingTouchPlacement | null>(null);
  const [connectionStartSymbolId, setConnectionStartSymbolId] = useState<string | null>(null);
  const [dragPreviewRot, setDragPreviewRot] = useState<{ id: string; rotation: number } | null>(
    null
  );
  const [draftMarquee, setDraftMarquee] = useState<
    (DraftRect & { additive: boolean }) | null
  >(null);
  const [dragSmartGuides, setDragSmartGuides] = useState<SmartGuideResult | null>(null);
  const [multiDragState, setMultiDragState] = useState<{
    anchorId: string;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
  } | null>(null);
  const dragSnapLockRef = useRef<WallSnapLock | null>(null);
  const hoverSnapLockRef = useRef<WallSnapLock | null>(null);

  // Touch gesture & synthetic-mouse guard refs
  const lastTouchTimeRef = useRef<number>(0);
  const lastPlacedAtRef = useRef<number>(0);
  const touchTapStartRef = useRef<{
    clientX: number;
    clientY: number;
    stageX: number;
    stageY: number;
    moved: boolean;
    tool: string;
  } | null>(null);
  const lastTouchDistRef = useRef<number | null>(null);
  const lastTouchCenterRef = useRef<{ x: number; y: number } | null>(null);
  const isTwoFingerGestureRef = useRef(false);
  const pinchCooldownUntilRef = useRef<number>(0);

  const project = useProjectStore((s) => s.project);
  const viewSettings = useProjectStore((s) => s.viewSettings);
  const exportForceLightCanvas = useProjectStore((s) => s.exportForceLightCanvas);
  const isDarkCanvas = Boolean(viewSettings.darkCanvas) && !exportForceLightCanvas;
  const isDarkCanvasRef = useRef(isDarkCanvas);
  isDarkCanvasRef.current = isDarkCanvas;
  const activeTool = useProjectStore((s) => s.activeTool);
  const activeSymbolTypeId = useProjectStore((s) => s.activeSymbolTypeId);
  const activeGenericLetter = useProjectStore((s) => s.activeGenericLetter);
  const selectedEntity = useProjectStore((s) => s.selectedEntity);
  const selectedSymbolIds = useProjectStore((s) => s.selectedSymbolIds);
  const multiSelectMode = useProjectStore((s) => s.multiSelectMode);
  const quickCheckMode = useProjectStore((s) => s.quickCheckMode);
  const diffMode = useProjectStore((s) => s.diffMode);
  const stageFocusRequest = useProjectStore((s) => s.stageFocusRequest);
  const connectionDefaults = useProjectStore((s) => s.connectionDefaults);
  const riserDefaults = useProjectStore((s) => s.riserDefaults);

  const setActiveTool = useProjectStore((s) => s.setActiveTool);
  const setActiveGenericLetter = useProjectStore((s) => s.setActiveGenericLetter);
  const setSelectedEntity = useProjectStore((s) => s.setSelectedEntity);
  const setSelectedSymbolIds = useProjectStore((s) => s.setSelectedSymbolIds);
  const toggleSymbolInSelection = useProjectStore((s) => s.toggleSymbolInSelection);
  const clearMultiSelection = useProjectStore((s) => s.clearMultiSelection);
  const setMultiSelectMode = useProjectStore((s) => s.setMultiSelectMode);
  const alignSelectedSymbols = useProjectStore((s) => s.alignSelectedSymbols);
  const distributeSelectedSymbols = useProjectStore((s) => s.distributeSelectedSymbols);
  const distributeSelectedSymbolsInRoom = useProjectStore(
    (s) => s.distributeSelectedSymbolsInRoom
  );
  const moveSelectedSymbols = useProjectStore((s) => s.moveSelectedSymbols);
  const deleteSelectedSymbols = useProjectStore((s) => s.deleteSelectedSymbols);
  const setConnectionInstallationType = useProjectStore((s) => s.setConnectionInstallationType);
  const setConnectionRoutingStyle = useProjectStore((s) => s.setConnectionRoutingStyle);
  const setRiserDefaults = useProjectStore((s) => s.setRiserDefaults);
  const setFloorOriginPoint = useProjectStore((s) => s.setFloorOriginPoint);
  const addWall = useProjectStore((s) => s.addWall);
  const updateWall = useProjectStore((s) => s.updateWall);
  const lastWallThickness = useProjectStore((s) => s.lastWallThickness);
  const setLastWallThickness = useProjectStore((s) => s.setLastWallThickness);
  const deleteWall = useProjectStore((s) => s.deleteWall);
  const addOpening = useProjectStore((s) => s.addOpening);
  const updateOpening = useProjectStore((s) => s.updateOpening);
  const deleteOpening = useProjectStore((s) => s.deleteOpening);
  const addRoom = useProjectStore((s) => s.addRoom);
  const updateRoom = useProjectStore((s) => s.updateRoom);
  const deleteRoom = useProjectStore((s) => s.deleteRoom);
  const addSymbol = useProjectStore((s) => s.addSymbol);
  const updateSymbol = useProjectStore((s) => s.updateSymbol);
  const rotateSymbol = useProjectStore((s) => s.rotateSymbol);
  const deleteSymbol = useProjectStore((s) => s.deleteSymbol);
  const toggleSymbolChecklist = useProjectStore((s) => s.toggleSymbolChecklist);
  const addConnection = useProjectStore((s) => s.addConnection);
  const deleteConnection = useProjectStore((s) => s.deleteConnection);
  const addCircuitPointer = useProjectStore((s) => s.addCircuitPointer);
  const updateCircuitPointer = useProjectStore((s) => s.updateCircuitPointer);
  const deleteCircuitPointer = useProjectStore((s) => s.deleteCircuitPointer);
  const addRiser = useProjectStore((s) => s.addRiser);
  const updateRiser = useProjectStore((s) => s.updateRiser);
  const deleteRiser = useProjectStore((s) => s.deleteRiser);
  const addRevisionCloud = useProjectStore((s) => s.addRevisionCloud);
  const addRevisionCloudsBatch = useProjectStore((s) => s.addRevisionCloudsBatch);
  const updateRevisionCloud = useProjectStore((s) => s.updateRevisionCloud);
  const deleteRevisionCloud = useProjectStore((s) => s.deleteRevisionCloud);
  const addTextNote = useProjectStore((s) => s.addTextNote);
  const updateTextNote = useProjectStore((s) => s.updateTextNote);
  const deleteTextNote = useProjectStore((s) => s.deleteTextNote);
  const updateViewSettings = useProjectStore((s) => s.updateViewSettings);
  const updateBackground = useProjectStore((s) => s.updateBackground);
  const setBackgroundScalePercent = useProjectStore((s) => s.setBackgroundScalePercent);
  const updateTitleBlockPosition = useProjectStore((s) => s.updateTitleBlockPosition);
  const updateSymbolLegendPosition = useProjectStore((s) => s.updateSymbolLegendPosition);
  const updatePrintSettings = useProjectStore((s) => s.updatePrintSettings);
  const setPrintFramePosition = useProjectStore((s) => s.setPrintFramePosition);
  const centerPrintFrameOnFloor = useProjectStore((s) => s.centerPrintFrameOnFloor);
  const snapTitleBlockToPrintFrame = useProjectStore((s) => s.snapTitleBlockToPrintFrame);

  useEffect(() => {
    if (activeTool !== 'connection') {
      setConnectionStartSymbolId(null);
    }
    if (activeTool !== 'room') {
      setDraftRoom(null);
      setDraftRoomPoly([]);
    }
    if (activeTool !== 'wall') {
      setDraftWall(null);
      setWallLengthInput('');
      setWallAngleInput('');
    }
    if (activeTool !== 'measure') {
      setMeasureLine(null);
    }
    setPendingTouch(null);
  }, [activeTool, activeSymbolTypeId]);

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

  // Diff calculation across all floors
  const diffResult = useMemo(() => {
    if (!diffMode.enabled || !diffMode.baseRevisionId || !diffMode.targetRevisionId) {
      return null;
    }
    const baseRev = project.revisions.find((r) => r.id === diffMode.baseRevisionId);
    const targetRev = project.revisions.find((r) => r.id === diffMode.targetRevisionId);
    if (!baseRev || !targetRev) return null;
    return computeRevisionDiff(baseRev, targetRev, project.customSymbols);
  }, [diffMode, project.revisions, project.customSymbols]);

  const displayRevision = diffResult ? diffResult.targetRevision : activeRevision;
  const displayFloor = useMemo(
    () => getActiveFloorFromRevision(displayRevision, project.activeFloorId),
    [displayRevision, project.activeFloorId]
  );

  const overlayFloor = useMemo(() => {
    if (!viewSettings.overlayFloorId || viewSettings.overlayFloorId === displayFloor.id) {
      return null;
    }
    return displayRevision.floors.find((f) => f.id === viewSettings.overlayFloorId) || null;
  }, [viewSettings.overlayFloorId, displayFloor.id, displayRevision.floors]);

  const overlayTransform = useMemo(() => {
    if (!overlayFloor) return null;
    return computeOverlayTransform(displayFloor, overlayFloor);
  }, [displayFloor, overlayFloor]);

  const isReadOnly = displayRevision.status === 'approved' || diffMode.enabled;
  const isArchitectureLocked = Boolean(viewSettings.lockArchitecture);
  const pixelsPerMeter = displayFloor.background?.pixelsPerMeter || 80;
  const projectSymbolScale = project.settings.symbolScale ?? 1;
  const snapDistancePx = viewSettings.snapDistancePx ?? 24;

  const applyWallAngleAndLength = useCallback(
    (
      base: DraftWallState,
      angleDeg: number,
      lengthStr: string
    ): DraftWallState => {
      const normAngle = ((Math.round(angleDeg * 10) / 10) % 360 + 360) % 360;
      const rad = (normAngle * Math.PI) / 180;
      const meters = parseWallLengthMeters(lengthStr);
      const curDist = Math.hypot(base.x2 - base.x1, base.y2 - base.y1);
      const pxLen =
        meters !== null
          ? meters * pixelsPerMeter
          : Math.max(curDist, Math.round(1.5 * pixelsPerMeter));
      return {
        ...base,
        x2: Math.round(base.x1 + Math.cos(rad) * pxLen),
        y2: Math.round(base.y1 + Math.sin(rad) * pxLen),
        angleDeg: normAngle,
        lockedAngleDeg: normAngle,
        phase: 'placing-end',
      };
    },
    [pixelsPerMeter]
  );

  const commitDraftWall = useCallback(
    (wall: DraftWallState, options?: { chain?: boolean }) => {
      const len = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
      if (len < 6) return false;
      addWall({
        points: [wall.x1, wall.y1, wall.x2, wall.y2],
        thickness: lastWallThickness,
      });
      setWallLengthInput('');
      setWallAngleInput('');
      const shouldChain = options?.chain ?? wallChainMode;
      if (shouldChain) {
        setDraftWall({
          x1: wall.x2,
          y1: wall.y2,
          x2: wall.x2,
          y2: wall.y2,
          angleDeg: wall.angleDeg,
          phase: 'placing-end',
          lockedAngleDeg: null,
        });
      } else {
        setDraftWall(null);
      }
      return true;
    },
    [addWall, lastWallThickness, wallChainMode]
  );
  const smartGuidesEnabled = viewSettings.showSmartGuides !== false && !isAltDown;
  const smartGuideTolerancePx = Math.max(
    10,
    Math.min(22, Math.round(13 / Math.max(0.45, stageScale)))
  );

  const selectedSymbolIdSet = useMemo(
    () => new Set(selectedSymbolIds),
    [selectedSymbolIds]
  );

  const selectedSymbolsList = useMemo(
    () =>
      selectedSymbolIds.length > 0
        ? displayFloor.symbols.filter((s) => selectedSymbolIdSet.has(s.id))
        : [],
    [displayFloor.symbols, selectedSymbolIds.length, selectedSymbolIdSet]
  );

  const commonSelectedRoom = useMemo(
    () =>
      selectedSymbolsList.length >= 2
        ? findCommonRoomForSymbols(selectedSymbolsList, displayFloor.rooms || [])
        : null,
    [selectedSymbolsList, displayFloor.rooms]
  );

  // Når brukeren har merket 2+ symboler av samme sort: finn alle av samme sort på etasjen for 1-klikks utvidelse!
  const sameTypeSelectionInfo = useMemo(() => {
    if (selectedSymbolsList.length < 2) return null;
    const firstTypeId = selectedSymbolsList[0].symbolTypeId;
    if (!selectedSymbolsList.every((s) => s.symbolTypeId === firstTypeId)) return null;
    const firstCode = isGenericBoxSymbol(firstTypeId)
      ? (selectedSymbolsList[0].metadata.customLetter || '').trim().toUpperCase()
      : '';
    const allSameCode =
      isGenericBoxSymbol(firstTypeId) &&
      Boolean(firstCode) &&
      selectedSymbolsList.every(
        (s) => (s.metadata.customLetter || '').trim().toUpperCase() === firstCode
      );
    const matching = displayFloor.symbols.filter(
      (s) =>
        s.symbolTypeId === firstTypeId &&
        (!allSameCode ||
          (s.metadata.customLetter || '').trim().toUpperCase() === firstCode)
    );
    const def = findSymbolDefinition(firstTypeId, project.customSymbols);
    const label = allSameCode ? `[${firstCode}]` : def?.name || firstTypeId;
    return {
      symbolTypeId: firstTypeId,
      label,
      matchingIds: matching.map((s) => s.id),
      totalCount: matching.length,
      canExpand: matching.length > selectedSymbolsList.length,
    };
  }, [selectedSymbolsList, displayFloor.symbols, project.customSymbols]);

  /**
   * Kjører Smarte hjelpelinjer på en kandidatposisjon.
   * Hvis symbolet allerede er snappet til en vannrett/loddrett vegg, låses aksen vinkelrett på veggen
   * slik at symbolet kun justeres langs veggen uten å dras bort fra den!
   */
  const runSmartGuides = useCallback(
    (
      candX: number,
      candY: number,
      wallSnapped: boolean,
      wallNormalX?: number,
      wallNormalY?: number,
      excludeIds?: string[]
    ): SmartGuideResult | null => {
      if (!smartGuidesEnabled) return null;
      let lockX = false;
      let lockY = false;
      if (wallSnapped && wallNormalX !== undefined && wallNormalY !== undefined) {
        // Horizontal wall has normal mostly along Y -> lock Y, allow X alignment along wall
        // Vertical wall has normal mostly along X -> lock X, allow Y alignment along wall
        // Diagonal wall -> lock both so we never pull off the diagonal wall
        if (Math.abs(wallNormalX) > 0.92) {
          lockX = true;
        } else if (Math.abs(wallNormalY) > 0.92) {
          lockY = true;
        } else {
          return null;
        }
      }
      return computeSmartGuides(candX, candY, {
        symbols: activeFloor.symbols,
        rooms: activeFloor.rooms || [],
        excludeIds,
        tolerancePx: smartGuideTolerancePx,
        pixelsPerMeter,
        lockX,
        lockY,
      });
    },
    [
      smartGuidesEnabled,
      activeFloor.symbols,
      activeFloor.rooms,
      smartGuideTolerancePx,
      pixelsPerMeter,
    ]
  );

  const printSettings = useMemo(
    () => resolvePrintSettings(project.settings),
    [project.settings]
  );

  const printFrameMetrics = useMemo(
    () =>
      computePrintFrameMetrics(
        displayFloor,
        printSettings,
        pixelsPerMeter,
        viewSettings.showTitleBlock
      ),
    [displayFloor, printSettings, pixelsPerMeter, viewSettings.showTitleBlock]
  );

  const approvedRevisionCount = useMemo(
    () => project.revisions.filter((r) => r.status === 'approved').length,
    [project.revisions]
  );

  const genericCodePresets = useMemo(
    () => collectGenericPresets(activeRevision),
    [activeRevision]
  );

  const printFrameCheck = useMemo(
    () =>
      checkContentFitsPrintFrame(
        displayFloor,
        printFrameMetrics,
        viewSettings.showTitleBlock,
        approvedRevisionCount
      ),
    [displayFloor, printFrameMetrics, viewSettings.showTitleBlock, approvedRevisionCount]
  );

  const previousApprovedRevision = useMemo(
    () => findPreviousApprovedRevision(project.revisions, activeRevision.id),
    [project.revisions, activeRevision.id]
  );

  const suggestedCloudCount = useMemo(() => {
    if (!previousApprovedRevision || activeRevision.status === 'approved') return 0;
    return generateSuggestedRevisionCloudsForFloor(
      previousApprovedRevision,
      activeRevision,
      activeFloor.id,
      project.customSymbols
    ).length;
  }, [previousApprovedRevision, activeRevision, activeFloor.id, project.customSymbols]);

  const handleGenerateSuggestedClouds = useCallback(() => {
    if (!previousApprovedRevision || isReadOnly) return;
    const suggestions = generateSuggestedRevisionCloudsForFloor(
      previousApprovedRevision,
      activeRevision,
      activeFloor.id,
      project.customSymbols,
      { startIndex: activeFloor.revisionClouds.length + 1 }
    );
    if (suggestions.length === 0) {
      onNotify?.(
        `Fant ingen endringer i ${activeFloor.name} sammenlignet med ${previousApprovedRevision.versionLabel}.`
      );
      return;
    }
    const created = addRevisionCloudsBatch(suggestions, false);
    setActiveTool('select');
    onNotify?.(
      `La til ${created.length} foreslått${created.length > 1 ? 'e' : ''} revisjonssky${
        created.length > 1 ? 'er' : ''
      } i ${activeFloor.name}. Dra eller skaler dem fritt!`
    );
  }, [
    previousApprovedRevision,
    isReadOnly,
    activeRevision,
    activeFloor,
    project.customSymbols,
    addRevisionCloudsBatch,
    setActiveTool,
    onNotify,
  ]);

  // Filter diff highlights for current floor only
  const currentFloorDiffItems = useMemo(() => {
    if (!diffResult) return [];
    return diffResult.items.filter((i) => i.floorId === displayFloor.id);
  }, [diffResult, displayFloor.id]);

  const diffKindBySymbolId = useMemo(() => {
    const map = new Map<string, DiffChangeKind>();
    for (const item of currentFloorDiffItems) {
      map.set(item.id, item.kind);
    }
    return map;
  }, [currentFloorDiffItems]);

  const allSymbolsMap = useMemo(() => {
    const all = getAllSymbols(project.customSymbols);
    return new Map(all.map((s) => [s.id, s]));
  }, [project.customSymbols]);

  const symbolById = useMemo(
    () => new Map(displayFloor.symbols.map((s) => [s.id, s])),
    [displayFloor.symbols]
  );

  const pointerById = useMemo(
    () => new Map(displayFloor.circuitPointers.map((p) => [p.id, p])),
    [displayFloor.circuitPointers]
  );

  const riserById = useMemo(
    () => new Map(displayFloor.risers.map((r) => [r.id, r])),
    [displayFloor.risers]
  );

  const findNearestDistributionBoard = useCallback(
    (x: number, y: number) => {
      let bestBoard: (typeof displayFloor.symbols)[number] | null = null;
      let bestDist = Infinity;
      for (const s of displayFloor.symbols) {
        if (s.symbolTypeId !== 'distribution-board') continue;
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < bestDist) {
          bestDist = d;
          bestBoard = s;
        }
      }
      return bestBoard;
    },
    [displayFloor.symbols]
  );

  const resolvePointerAngleDeg = useCallback(
    (ptr: (typeof displayFloor.circuitPointers)[number]): number => {
      if (ptr.targetBoardId && !ptr.manualAngle) {
        const board = symbolById.get(ptr.targetBoardId);
        if (board) {
          const def = allSymbolsMap.get(board.symbolTypeId);
          const off = getSymbolVisualCenterOffset(board, def, pixelsPerMeter);
          const bx = board.x + off.dx;
          const by = board.y + off.dy;
          return (
            ((Math.round((Math.atan2(by - ptr.y, bx - ptr.x) * 180) / Math.PI) % 360) +
              360) %
            360
          );
        }
      }
      return ptr.angleDeg;
    },
    [symbolById, allSymbolsMap, pixelsPerMeter]
  );

  const invertBg = isDarkCanvas && viewSettings.invertBackgroundInDarkCanvas !== false;
  const bgImage = useCachedImage(displayFloor.background?.dataUrl, invertBg);
  const overlayBgImage = useCachedImage(overlayFloor?.background?.dataUrl, invertBg);

  // Resize observer
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setSize({ width: el.clientWidth, height: el.clientHeight });
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fitToView = useCallback(() => {
    if (size.width < 100 || size.height < 100) return;
    const padding = 55;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    if (displayFloor.background?.dataUrl) {
      const bx = displayFloor.background.x || 0;
      const by = displayFloor.background.y || 0;
      minX = Math.min(minX, bx);
      minY = Math.min(minY, by);
      maxX = Math.max(maxX, bx + displayFloor.background.width);
      maxY = Math.max(maxY, by + displayFloor.background.height);
    }

    for (const w of displayFloor.walls) {
      minX = Math.min(minX, w.points[0], w.points[2]);
      minY = Math.min(minY, w.points[1], w.points[3]);
      maxX = Math.max(maxX, w.points[0], w.points[2]);
      maxY = Math.max(maxY, w.points[1], w.points[3]);
    }
    for (const s of displayFloor.symbols) {
      minX = Math.min(minX, s.x - 40);
      minY = Math.min(minY, s.y - 40);
      maxX = Math.max(maxX, s.x + 40);
      maxY = Math.max(maxY, s.y + 40);
    }
    for (const r of displayFloor.risers) {
      minX = Math.min(minX, r.x - 30);
      minY = Math.min(minY, r.y - 30);
      maxX = Math.max(maxX, r.x + 30);
      maxY = Math.max(maxY, r.y + 30);
    }

    // On desktop include title block; on mobile prioritize filling the screen with the building itself
    if (viewSettings.showTitleBlock && size.width >= 768) {
      const tb = displayFloor.titleBlockPosition;
      minX = Math.min(minX, tb.x);
      minY = Math.min(minY, tb.y);
      maxX = Math.max(maxX, tb.x + 440);
      maxY = Math.max(maxY, tb.y + 180);
    }

    // If Print Frame is visible, include the whole sheet so user immediately sees it
    if (viewSettings.showPrintFrame) {
      minX = Math.min(minX, printFrameMetrics.x);
      minY = Math.min(minY, printFrameMetrics.y - 36);
      maxX = Math.max(maxX, printFrameMetrics.x + printFrameMetrics.outerWidthPx);
      maxY = Math.max(maxY, printFrameMetrics.y + printFrameMetrics.outerHeightPx);
    }

    if (!Number.isFinite(minX) || maxX - minX < 20) {
      setStageTransformImmediate({ x: 40, y: 20 }, 1);
      return;
    }

    const contentW = maxX - minX;
    const contentH = maxY - minY;
    const scaleX = (size.width - padding * 2) / contentW;
    const scaleY = (size.height - padding * 2) / contentH;
    const nextScale = Math.max(0.12, Math.min(1.4, Math.min(scaleX, scaleY)));

    setStageTransformImmediate(
      {
        x: Math.round((size.width - contentW * nextScale) / 2 - minX * nextScale),
        y: Math.round((size.height - contentH * nextScale) / 2 - minY * nextScale),
      },
      nextScale
    );
  }, [
    displayFloor,
    size.width,
    size.height,
    viewSettings.showTitleBlock,
    viewSettings.showPrintFrame,
    printFrameMetrics,
    setStageTransformImmediate,
  ]);

  const hasInitialFitted = useRef(false);
  useEffect(() => {
    if (!hasInitialFitted.current && size.width > 100 && size.height > 100) {
      hasInitialFitted.current = true;
      fitToView();
    }
  }, [size.width, size.height, fitToView]);

  const prevShowPrintFrameRef = useRef(viewSettings.showPrintFrame);
  useEffect(() => {
    if (viewSettings.showPrintFrame && !prevShowPrintFrameRef.current) {
      fitToView();
    }
    prevShowPrintFrameRef.current = viewSettings.showPrintFrame;
  }, [viewSettings.showPrintFrame, fitToView]);

  useEffect(() => {
    if (!stageFocusRequest) return;
    const targetZoom = stageFocusRequest.zoom ?? Math.max(stageScaleRef.current, 1.35);
    setStageTransformImmediate(
      {
        x: Math.round(size.width / 2 - stageFocusRequest.x * targetZoom),
        y: Math.round(size.height / 2 - stageFocusRequest.y * targetZoom),
      },
      targetZoom
    );
  }, [stageFocusRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomByFactor = useCallback(
    (factor: number) => {
      const center = { x: size.width / 2, y: size.height / 2 };
      const curScale = stageScaleRef.current;
      const curPos = stagePosRef.current;
      const nextScale = Math.max(0.2, Math.min(8, curScale * factor));
      const pointTo = {
        x: (center.x - curPos.x) / curScale,
        y: (center.y - curPos.y) / curScale,
      };
      setStageTransformImmediate(
        {
          x: center.x - pointTo.x * nextScale,
          y: center.y - pointTo.y * nextScale,
        },
        nextScale
      );
    },
    [size.width, size.height, setStageTransformImmediate]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const isInputFocused = () => {
      const el = document.activeElement;
      if (!el) return false;
      const tag = el.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select';
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused()) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setIsSpaceDown(true);
      }
      if (e.key === 'Alt') {
        setIsAltDown(true);
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          useProjectStore.temporal.getState().redo();
        } else {
          useProjectStore.temporal.getState().undo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        useProjectStore.temporal.getState().redo();
        return;
      }

      if (e.key === 'Enter' && activeTool === 'room' && draftRoomPoly.length >= 3) {
        e.preventDefault();
        const flatPts = draftRoomPoly.flatMap((p) => [p.x, p.y]);
        const bounds = computePointsBounds(flatPts);
        const nextIdx = (activeFloor.rooms || []).length + 1;
        const color = ROOM_COLORS[(nextIdx - 1) % ROOM_COLORS.length];
        setDraftRoomPoly([]);
        addRoom(
          {
            name: `Rom ${nextIdx}`,
            description: '',
            color,
            ...bounds,
            points: flatPts,
          },
          true
        );
        setActiveTool('select');
        onNotify?.(
          `Opprettet «Rom ${nextIdx}» (${draftRoomPoly.length} hjørner) og koblet punkter inne i rommet.`
        );
        return;
      }

      if (e.key === 'Escape') {
        if (activeTool === 'wall' && draftWall) {
          setDraftWall(null);
          setWallLengthInput('');
          setWallAngleInput('');
          return;
        }
        setDraftWall(null);
        setWallLengthInput('');
        setWallAngleInput('');
        setDraftCloud(null);
        setDraftRoom(null);
        setDraftRoomPoly([]);
        setDraftScaleLine(null);
        setMeasureLine(null);
        setDraftPointer(null);
        setDraftMarquee(null);
        setDragSmartGuides(null);
        setMultiDragState(null);
        setPendingTouch(null);
        setConnectionStartSymbolId(null);
        setActiveTool('select');
        setSelectedEntity(null);
        clearMultiSelection();
        return;
      }

      // CAD keyboard wall drawing (active after clicking start point 1):
      // Arrow keys lock direction (→ 0°, ↓ 90°, ← 180°, ↑ 270°), digits type length (e.g. "5", "4,5", "250cm"), Enter places & chains!
      if (
        activeTool === 'wall' &&
        draftWall &&
        draftWall.phase === 'placing-end' &&
        !isReadOnly &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const arrowAngleMap: Record<string, number> = {
          ArrowRight: 0,
          ArrowDown: 90,
          ArrowLeft: 180,
          ArrowUp: 270,
        };
        if (e.key in arrowAngleMap) {
          e.preventDefault();
          const ang = arrowAngleMap[e.key];
          setWallAngleInput(String(ang));
          setDraftWall(applyWallAngleAndLength(draftWall, ang, wallLengthInput));
          return;
        }
        if (/^[0-9.,mc]$/.test(e.key.toLowerCase())) {
          e.preventDefault();
          const ch = e.key.toLowerCase();
          const nextLen = wallLengthInput + ch;
          setWallLengthInput(nextLen);
          const ang =
            draftWall.lockedAngleDeg !== null && draftWall.lockedAngleDeg !== undefined
              ? draftWall.lockedAngleDeg
              : draftWall.angleDeg;
          const meters = parseWallLengthMeters(nextLen);
          if (meters !== null) {
            setDraftWall(applyWallAngleAndLength(draftWall, ang, nextLen));
          }
          return;
        }
        if (e.key === 'Backspace' && wallLengthInput.length > 0) {
          e.preventDefault();
          const nextLen = wallLengthInput.slice(0, -1);
          setWallLengthInput(nextLen);
          const ang =
            draftWall.lockedAngleDeg !== null && draftWall.lockedAngleDeg !== undefined
              ? draftWall.lockedAngleDeg
              : draftWall.angleDeg;
          const meters = parseWallLengthMeters(nextLen);
          if (meters !== null) {
            setDraftWall(applyWallAngleAndLength(draftWall, ang, nextLen));
          }
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const parsedAngle =
            wallAngleInput.trim() !== '' && Number.isFinite(Number(wallAngleInput))
              ? Number(wallAngleInput)
              : draftWall.lockedAngleDeg ?? draftWall.angleDeg;
          const prepared =
            wallLengthInput.trim() !== ''
              ? applyWallAngleAndLength(draftWall, parsedAngle, wallLengthInput)
              : draftWall;
          if (!commitDraftWall(prepared, { chain: true })) {
            onNotify?.('Oppgi lengde (f.eks. pil høyre + 5 + Enter) eller klikk sluttpunktet.');
          }
          return;
        }
      }

      if (e.key === '?') {
        e.preventDefault();
        onOpenShortcutsModal?.();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();

      if (key === 'g') {
        e.preventDefault();
        updateViewSettings({ showGrid: !viewSettings.showGrid });
        return;
      }
      if (key === 'l') {
        e.preventDefault();
        const nextLocked = !Boolean(viewSettings.lockArchitecture);
        updateViewSettings({ lockArchitecture: nextLocked });
        onNotify?.(
          nextLocked
            ? 'Bygning låst – vegger, dører, vindu og romsoner kan ikke merkes eller endres.'
            : 'Bygning låst opp – vegger, dører, vindu og romsoner kan nå redigeres.'
        );
        return;
      }
      if (key === '0') {
        e.preventDefault();
        fitToView();
        return;
      }
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomByFactor(1.2);
        return;
      }
      if (e.key === '-') {
        e.preventDefault();
        zoomByFactor(1 / 1.2);
        return;
      }

      if (key === 'v') {
        e.preventDefault();
        setActiveTool('select');
        setMultiSelectMode(false);
        return;
      }
      if (key === 'a') {
        e.preventDefault();
        setMultiSelectMode(!multiSelectMode);
        return;
      }
      if (key === 'h') {
        e.preventDefault();
        setActiveTool('pan');
        return;
      }
      if (key === 'm') {
        e.preventDefault();
        setActiveTool('scale');
        return;
      }
      if (key === 'u') {
        e.preventDefault();
        setActiveTool('measure');
        return;
      }
      if (key === 'o') {
        e.preventDefault();
        setActiveTool('origin');
        return;
      }

      if (isReadOnly) return;

      if (key === 'w') {
        e.preventDefault();
        if (isArchitectureLocked) {
          onNotify?.('Bygningen er låst. Klikk «Bygning låst» (eller trykk L) for å låse opp.');
          return;
        }
        setActiveTool('wall');
        return;
      }
      if (key === 'd') {
        e.preventDefault();
        if (isArchitectureLocked) {
          onNotify?.('Bygningen er låst. Klikk «Bygning låst» (eller trykk L) for å låse opp.');
          return;
        }
        setActiveTool('door');
        return;
      }
      if (key === 'n') {
        e.preventDefault();
        if (isArchitectureLocked) {
          onNotify?.('Bygningen er låst. Klikk «Bygning låst» (eller trykk L) for å låse opp.');
          return;
        }
        setActiveTool('window');
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        if (isArchitectureLocked) {
          onNotify?.('Bygningen er låst. Klikk «Bygning låst» (eller trykk L) for å låse opp.');
          return;
        }
        setActiveTool('room');
        return;
      }
      if (key === 'k') {
        e.preventDefault();
        setActiveTool('connection');
        return;
      }
      if (key === 'p') {
        e.preventDefault();
        setActiveTool('circuitPointer');
        return;
      }
      if (key === 'e') {
        e.preventDefault();
        setActiveTool('riser');
        return;
      }
      if (key === 's') {
        e.preventDefault();
        setActiveTool('revisionCloud');
        return;
      }
      if (key === 't') {
        e.preventDefault();
        setActiveTool('text');
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedSymbolIds.length >= 2) {
          e.preventDefault();
          const removed = deleteSelectedSymbols();
          if (removed > 0) {
            onNotify?.(`Slettet ${removed} merkede symboler (Ctrl+Z for å angre).`);
          }
          return;
        }
        if (selectedEntity) {
          e.preventDefault();
          if (selectedEntity.type === 'symbol') deleteSymbol(selectedEntity.id);
          if (selectedEntity.type === 'wall') deleteWall(selectedEntity.id);
          if (selectedEntity.type === 'opening') deleteOpening(selectedEntity.id);
          if (selectedEntity.type === 'room') deleteRoom(selectedEntity.id);
          if (selectedEntity.type === 'cloud') deleteRevisionCloud(selectedEntity.id);
          if (selectedEntity.type === 'textNote') deleteTextNote(selectedEntity.id);
          if (selectedEntity.type === 'connection') deleteConnection(selectedEntity.id);
          if (selectedEntity.type === 'circuitPointer') deleteCircuitPointer(selectedEntity.id);
          if (selectedEntity.type === 'riser') deleteRiser(selectedEntity.id, false);
          return;
        }
      }

      if (key === 'r' && selectedEntity) {
        e.preventDefault();
        if (selectedEntity.type === 'symbol') {
          rotateSymbol(selectedEntity.id, 90);
        } else if (selectedEntity.type === 'opening') {
          const op = activeFloor.openings.find((o) => o.id === selectedEntity.id);
          if (op) updateOpening(op.id, { rotation: (op.rotation + 90) % 360 });
        } else if (selectedEntity.type === 'textNote') {
          const tn = (activeFloor.textNotes || []).find((t) => t.id === selectedEntity.id);
          if (tn) updateTextNote(tn.id, { rotation: ((tn.rotation || 0) + 90) % 360 });
        } else if (selectedEntity.type === 'circuitPointer') {
          const ptr = activeFloor.circuitPointers.find((p) => p.id === selectedEntity.id);
          if (ptr) {
            const curAngle = resolvePointerAngleDeg(ptr);
            updateCircuitPointer(ptr.id, {
              manualAngle: true,
              angleDeg: (curAngle + 45) % 360,
            });
          }
        }
        return;
      }

      if (key === 'f' && selectedEntity) {
        e.preventDefault();
        if (selectedEntity.type === 'symbol') {
          rotateSymbol(selectedEntity.id, 180);
        } else if (selectedEntity.type === 'opening') {
          const op = activeFloor.openings.find((o) => o.id === selectedEntity.id);
          if (op) updateOpening(op.id, { rotation: (op.rotation + 180) % 360 });
        } else if (selectedEntity.type === 'textNote') {
          const tn = (activeFloor.textNotes || []).find((t) => t.id === selectedEntity.id);
          if (tn) updateTextNote(tn.id, { rotation: ((tn.rotation || 0) + 90) % 360 });
        } else if (selectedEntity.type === 'circuitPointer') {
          const ptr = activeFloor.circuitPointers.find((p) => p.id === selectedEntity.id);
          if (ptr) {
            const curAngle = resolvePointerAngleDeg(ptr);
            updateCircuitPointer(ptr.id, {
              manualAngle: true,
              angleDeg: (curAngle + 180) % 360,
            });
          }
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpaceDown(false);
        setIsPanning(false);
        panStartRef.current = null;
      }
      if (e.key === 'Alt') {
        setIsAltDown(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    isReadOnly,
    selectedEntity,
    selectedSymbolIds.length,
    multiSelectMode,
    activeFloor.openings,
    activeFloor.circuitPointers,
    activeFloor.textNotes,
    deleteSymbol,
    deleteSelectedSymbols,
    deleteWall,
    deleteOpening,
    deleteRevisionCloud,
    deleteTextNote,
    deleteConnection,
    deleteCircuitPointer,
    deleteRiser,
    rotateSymbol,
    updateOpening,
    updateCircuitPointer,
    updateTextNote,
    resolvePointerAngleDeg,
    setActiveTool,
    setSelectedEntity,
    clearMultiSelection,
    setMultiSelectMode,
    viewSettings.showGrid,
    viewSettings.lockArchitecture,
    isArchitectureLocked,
    activeTool,
    draftWall,
    wallLengthInput,
    wallAngleInput,
    applyWallAngleAndLength,
    commitDraftWall,
    updateViewSettings,
    fitToView,
    zoomByFactor,
    onOpenShortcutsModal,
    onNotify,
  ]);

  // Global mouse listeners for rock-solid zero-rerender panning
  useEffect(() => {
    const handleWindowMouseMove = (evt: MouseEvent) => {
      const pan = panStartRef.current;
      if (!pan) return;
      const dx = evt.clientX - pan.clientX;
      const dy = evt.clientY - pan.clientY;
      if (!pan.moved && Math.hypot(dx, dy) > 3) {
        pan.moved = true;
      }
      applyStageTransformImperative(
        Math.round(pan.stageX + dx),
        Math.round(pan.stageY + dy)
      );
    };

    const handleWindowMouseUp = () => {
      const pan = panStartRef.current;
      if (!pan) return;
      if (!pan.moved && pan.deselectOnClick) {
        setSelectedEntity(null);
        clearMultiSelection();
      }
      panStartRef.current = null;
      commitStageTransformToReact();
      setIsPanning(false);
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [setSelectedEntity, clearMultiSelection, applyStageTransformImperative, commitStageTransformToReact]);

  const getWorldPointer = useCallback((): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const pointer = stage.getPointerPosition();
    if (!pointer) return null;
    const curPos = stagePosRef.current;
    const curScale = stageScaleRef.current;
    return {
      x: (pointer.x - curPos.x) / curScale,
      y: (pointer.y - curPos.y) / curScale,
    };
  }, [stageRef]);

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const curScale = stageScaleRef.current;
    const curPos = stagePosRef.current;
    const scaleBy = 1.09;
    const direction = e.evt.deltaY > 0 ? -1 : 1;
    const nextScale = Math.max(
      0.2,
      Math.min(8, direction > 0 ? curScale * scaleBy : curScale / scaleBy)
    );

    const mousePointTo = {
      x: (pointer.x - curPos.x) / curScale,
      y: (pointer.y - curPos.y) / curScale,
    };

    applyStageTransformImperative(
      pointer.x - mousePointTo.x * nextScale,
      pointer.y - mousePointTo.y * nextScale,
      nextScale
    );

    if (wheelSyncTimerRef.current !== null) {
      window.clearTimeout(wheelSyncTimerRef.current);
    }
    wheelSyncTimerRef.current = window.setTimeout(() => {
      wheelSyncTimerRef.current = null;
      commitStageTransformToReact();
    }, 90);
  };

  const confirmPendingTouchPlacement = useCallback(() => {
    if (!pendingTouch || isReadOnly) return;
    lastPlacedAtRef.current = Date.now();

    if (pendingTouch.kind === 'symbol' && pendingTouch.symbolTypeId) {
      const def = findSymbolDefinition(pendingTouch.symbolTypeId, project.customSymbols);
      addSymbol({
        symbolTypeId: pendingTouch.symbolTypeId,
        x: pendingTouch.x,
        y: pendingTouch.y,
        rotation: pendingTouch.rotation,
        scale: 1,
        metadata: {
          heightCm: def?.defaultHeightCm,
          dimensionsMm: def?.defaultDimensionsMm
            ? { ...def.defaultDimensionsMm }
            : undefined,
        },
        inspection: { status: 'pending' },
        checklist: {},
      });
    } else if (pendingTouch.kind === 'door' || pendingTouch.kind === 'window') {
      const op = addOpening({
        type: pendingTouch.kind,
        x: pendingTouch.x,
        y: pendingTouch.y,
        rotation: pendingTouch.rotation,
        width:
          pendingTouch.kind === 'door'
            ? Math.round(0.9 * pixelsPerMeter)
            : Math.round(1.2 * pixelsPerMeter),
        noDoor: pendingTouch.kind === 'door' ? doorNoDoorDefault : undefined,
      });
      if (op && !viewSettings.suppressInspectorOnPlace) {
        setSelectedEntity({ type: 'opening', id: op.id });
      }
    } else if (pendingTouch.kind === 'riser') {
      const res = addRiser(
        {
          x: pendingTouch.x,
          y: pendingTouch.y,
          direction: riserDefaults.direction,
          label: '',
          syncPosition: true,
        },
        riserDefaults.autoCreateMirror
      );
      if (res) {
        onNotify?.(
          res.mirroredFloorName
            ? `Opprettet stigepunkt og speilet punkt i ${res.mirroredFloorName}.`
            : `Opprettet stigepunkt i ${activeFloor.name}.`
        );
      }
    }

    setPendingTouch(null);
  }, [
    pendingTouch,
    isReadOnly,
    project.customSymbols,
    addSymbol,
    addOpening,
    addRiser,
    pixelsPerMeter,
    viewSettings.suppressInspectorOnPlace,
    setSelectedEntity,
    activeRevision.floors,
    riserDefaults,
    activeFloor.name,
    onNotify,
    doorNoDoorDefault,
  ]);

  const snapMeasurePoint = useCallback(
    (wx: number, wy: number): { x: number; y: number } => {
      const tol = Math.max(8, Math.min(20, 12 / Math.max(0.4, stageScale)));
      let bestDist = tol;
      let bestPt: { x: number; y: number } | null = null;
      const check = (px: number, py: number) => {
        const d = Math.hypot(wx - px, wy - py);
        if (d < bestDist) {
          bestDist = d;
          bestPt = { x: Math.round(px), y: Math.round(py) };
        }
      };
      for (const w of displayFloor.walls) {
        check(w.points[0], w.points[1]);
        check(w.points[2], w.points[3]);
      }
      for (const s of displayFloor.symbols) {
        check(s.x, s.y);
      }
      for (const op of displayFloor.openings) {
        check(op.x, op.y);
      }
      return bestPt ?? { x: Math.round(wx), y: Math.round(wy) };
    },
    [displayFloor.walls, displayFloor.symbols, displayFloor.openings, stageScale]
  );

  const handlePointerDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const touchEvt = 'touches' in e.evt ? e.evt : null;
    const mouseEvt = touchEvt ? null : (e.evt as MouseEvent);

    if (touchEvt) {
      lastTouchTimeRef.current = Date.now();
    } else if (Date.now() - lastTouchTimeRef.current < 500) {
      // Ignore synthetic mouse events fired right after touch on mobile browsers (prevents double placement!)
      return;
    }

    if (touchEvt && touchEvt.touches.length >= 2) {
      e.evt.preventDefault();
      isTwoFingerGestureRef.current = true;
      // Clear any active 1-finger pan/tap state so lifting fingers after pinch NEVER jumps back!
      panStartRef.current = null;
      touchTapStartRef.current = null;
      setIsPanning(false);
      setDraftWall((prev) => (prev && prev.phase === 'placing-end' ? prev : null));
      setDraftCloud(null);
      setDraftScaleLine(null);
      setMeasureLine((prev) => (prev && prev.phase === 'dragging' ? null : prev));
      setDraftMarquee(null);
      const t1 = touchEvt.touches[0];
      const t2 = touchEvt.touches[1];
      lastTouchDistRef.current = getTouchDistance(t1, t2);
      lastTouchCenterRef.current = getTouchCenter(t1, t2);
      return;
    }

    // Ignore stray touch bounce immediately after finishing a 2-finger pinch
    if (touchEvt && (isTwoFingerGestureRef.current || Date.now() < pinchCooldownUntilRef.current)) {
      return;
    }

    // MOBILE / TOUCH PLACEMENT TOOLS: allow 1-finger pan when dragging, and show preview-before-confirm on tap!
    const isCoarseOrNarrow =
      Boolean(touchEvt) ||
      (typeof window !== 'undefined' && window.innerWidth < 768);
    const isPrimaryPointer =
      (touchEvt && touchEvt.touches.length === 1) ||
      (mouseEvt && mouseEvt.button === 0);
    const isTouchPlaceTool =
      isCoarseOrNarrow &&
      isPrimaryPointer &&
      !isReadOnly &&
      (activeTool === 'symbol' ||
        activeTool === 'door' ||
        activeTool === 'window' ||
        activeTool === 'riser' ||
        (activeTool === 'wall' && !isArchitectureLocked && Boolean(touchEvt)));

    if (isTouchPlaceTool) {
      e.evt.preventDefault();
      const clientX = touchEvt ? touchEvt.touches[0].clientX : mouseEvt!.clientX;
      const clientY = touchEvt ? touchEvt.touches[0].clientY : mouseEvt!.clientY;
      touchTapStartRef.current = {
        clientX,
        clientY,
        stageX: stagePosRef.current.x,
        stageY: stagePosRef.current.y,
        moved: false,
        tool: activeTool,
      };
      return;
    }

    const isMiddleClick = Boolean(mouseEvt && mouseEvt.button === 1);
    const isRightClick = Boolean(mouseEvt && mouseEvt.button === 2);
    const isShiftDrag = Boolean(mouseEvt && mouseEvt.shiftKey && mouseEvt.button === 0);
    const clickedOnEmpty =
      e.target === e.target.getStage() || e.target.name() === 'bg-hit-rect';

    // Marquee selection box: Shift+drag on PC OR drag on empty space when "Velg flere"-modus is active!
    if (
      activeTool === 'select' &&
      clickedOnEmpty &&
      !isMiddleClick &&
      !isRightClick &&
      !isSpaceDown &&
      !diffMode.enabled &&
      (isShiftDrag || multiSelectMode)
    ) {
      const worldPt = getWorldPointer();
      if (worldPt) {
        if (touchEvt) e.evt.preventDefault();
        setDraftMarquee({
          x1: Math.round(worldPt.x),
          y1: Math.round(worldPt.y),
          x2: Math.round(worldPt.x),
          y2: Math.round(worldPt.y),
          additive: isShiftDrag,
        });
        return;
      }
    }

    const shouldPan =
      isMiddleClick ||
      isRightClick ||
      isSpaceDown ||
      activeTool === 'pan' ||
      (activeTool === 'select' && clickedOnEmpty);

    if (shouldPan) {
      e.evt.preventDefault();
      let clientX = 0;
      let clientY = 0;
      if (touchEvt && touchEvt.touches.length === 1) {
        clientX = touchEvt.touches[0].clientX;
        clientY = touchEvt.touches[0].clientY;
      } else if (mouseEvt) {
        clientX = mouseEvt.clientX;
        clientY = mouseEvt.clientY;
      } else {
        return;
      }

      setIsPanning(true);
      panStartRef.current = {
        clientX,
        clientY,
        stageX: stagePosRef.current.x,
        stageY: stagePosRef.current.y,
        moved: false,
        deselectOnClick:
          activeTool === 'select' && clickedOnEmpty && !isMiddleClick && !isRightClick,
      };
      return;
    }

    if (activeTool === 'select') return;
    if (activeTool === 'connection') {
      if (clickedOnEmpty) setConnectionStartSymbolId(null);
      return;
    }

    const world = getWorldPointer();
    if (!world) return;

    // Setting floor alignment Reference Point (works anytime!)
    if (activeTool === 'origin') {
      const snapped = snapStartPoint(
        world.x,
        world.y,
        activeFloor.walls,
        5,
        Math.max(16, snapDistancePx)
      );
      setFloorOriginPoint(snapped);
      setActiveTool('select');
      onNotify?.(
        `Referansepunkt for ${activeFloor.name} satt til (${snapped.x}, ${snapped.y}). Etasjene er nå innrettet etter dette punktet.`
      );
      return;
    }

    if (isReadOnly && activeTool !== 'scale' && activeTool !== 'measure') return;

    if (activeTool === 'measure') {
      if (touchEvt) e.evt.preventDefault();
      const pt = snapMeasurePoint(world.x, world.y);
      if (measureLine && measureLine.phase === 'awaiting-second') {
        setMeasureLine({
          ...measureLine,
          x2: pt.x,
          y2: pt.y,
          phase: 'done',
        });
      } else {
        setMeasureLine({
          x1: pt.x,
          y1: pt.y,
          x2: pt.x,
          y2: pt.y,
          phase: 'dragging',
        });
      }
      return;
    }

    if (activeTool === 'wall') {
      if (isArchitectureLocked) return;
      const endpointRadius = Math.round(snapDistancePx * 0.6);
      // Click-click second click: finalize the wall cleanly!
      if (draftWall && draftWall.phase === 'placing-end') {
        let finalWall = draftWall;
        if (parseWallLengthMeters(wallLengthInput) === null) {
          if (draftWall.lockedAngleDeg !== null && draftWall.lockedAngleDeg !== undefined) {
            const rad = (draftWall.lockedAngleDeg * Math.PI) / 180;
            const projLen =
              (world.x - draftWall.x1) * Math.cos(rad) +
              (world.y - draftWall.y1) * Math.sin(rad);
            if (projLen >= 6) {
              finalWall = {
                ...draftWall,
                x2: Math.round(draftWall.x1 + Math.cos(rad) * projLen),
                y2: Math.round(draftWall.y1 + Math.sin(rad) * projLen),
                angleDeg: draftWall.lockedAngleDeg,
              };
            }
          } else {
            const snapped = snapWallPoint(
              draftWall.x1,
              draftWall.y1,
              world.x,
              world.y,
              activeFloor.walls,
              endpointRadius
            );
            finalWall = {
              ...draftWall,
              x2: snapped.x,
              y2: snapped.y,
              angleDeg: snapped.angleDeg,
            };
          }
        }
        commitDraftWall(finalWall, { chain: wallChainMode });
        return;
      }

      const snappedStart = snapStartPoint(
        world.x,
        world.y,
        activeFloor.walls,
        10,
        endpointRadius
      );
      setWallLengthInput('');
      setWallAngleInput('');
      setDraftWall({
        x1: snappedStart.x,
        y1: snappedStart.y,
        x2: snappedStart.x,
        y2: snappedStart.y,
        angleDeg: 0,
        phase: 'dragging',
        lockedAngleDeg: null,
      });
      return;
    }

    if (activeTool === 'scale') {
      setDraftScaleLine({
        x1: Math.round(world.x),
        y1: Math.round(world.y),
        x2: Math.round(world.x),
        y2: Math.round(world.y),
      });
      return;
    }

    if (activeTool === 'circuitPointer') {
      let inheritedCircuit = defaultPointerCircuit;
      for (const s of activeFloor.symbols) {
        if (Math.hypot(s.x - world.x, s.y - world.y) <= 28 && s.metadata.circuit) {
          inheritedCircuit = s.metadata.circuit;
          break;
        }
      }
      setDraftPointer({
        x1: Math.round(world.x),
        y1: Math.round(world.y),
        x2: Math.round(world.x),
        y2: Math.round(world.y),
        circuit: inheritedCircuit,
      });
      return;
    }

    if (activeTool === 'riser') {
      const res = addRiser(
        {
          x: Math.round(world.x),
          y: Math.round(world.y),
          direction: riserDefaults.direction,
          label: '',
          syncPosition: true,
        },
        riserDefaults.autoCreateMirror
      );
      if (res) {
        onNotify?.(
          res.mirroredFloorName
            ? `Opprettet stigepunkt og speilet punkt i ${res.mirroredFloorName} på eksakt samme referansekoordinat.`
            : `Opprettet stigepunkt i ${activeFloor.name}.`
        );
      }
      return;
    }

    if (activeTool === 'revisionCloud') {
      setDraftCloud({
        x1: Math.round(world.x),
        y1: Math.round(world.y),
        x2: Math.round(world.x),
        y2: Math.round(world.y),
      });
      return;
    }

    if (activeTool === 'text') {
      lastPlacedAtRef.current = Date.now();
      const created = addTextNote({
        x: Math.round(world.x),
        y: Math.round(world.y),
        text: 'Nytt notat',
        fontSize: 14,
        color: '#0f172a',
        background: 'none',
        bold: false,
        rotation: 0,
      });
      if (created) {
        setActiveTool('select');
        onNotify?.('Tekstnotat plassert – skriv inn teksten i panelet.');
      }
      return;
    }

    if (activeTool === 'room') {
      if (isArchitectureLocked) return;
      if (roomDrawMode === 'rect') {
        setDraftRoom({
          x1: Math.round(world.x),
          y1: Math.round(world.y),
          x2: Math.round(world.x),
          y2: Math.round(world.y),
        });
      } else {
        const endpointRadius = Math.round(snapDistancePx * 0.7);
        // Check if clicking close to the start vertex to close the polygon
        if (draftRoomPoly.length >= 3) {
          const first = draftRoomPoly[0];
          const closeDist = Math.max(14, 18 / Math.max(0.25, stageScale));
          if (Math.hypot(world.x - first.x, world.y - first.y) <= closeDist) {
            const flatPts = draftRoomPoly.flatMap((p) => [p.x, p.y]);
            const bounds = computePointsBounds(flatPts);
            const nextIdx = (activeFloor.rooms || []).length + 1;
            const color = ROOM_COLORS[(nextIdx - 1) % ROOM_COLORS.length];
            setDraftRoomPoly([]);
            addRoom(
              {
                name: `Rom ${nextIdx}`,
                description: '',
                color,
                ...bounds,
                points: flatPts,
              },
              true
            );
            setActiveTool('select');
            onNotify?.(
              `Opprettet «Rom ${nextIdx}» (${draftRoomPoly.length} hjørner) og koblet punkter inne i rommet.`
            );
            return;
          }
        }

        const nextPt =
          draftRoomPoly.length === 0
            ? snapStartPoint(world.x, world.y, activeFloor.walls, 5, endpointRadius)
            : snapWallPoint(
                draftRoomPoly[draftRoomPoly.length - 1].x,
                draftRoomPoly[draftRoomPoly.length - 1].y,
                world.x,
                world.y,
                activeFloor.walls,
                endpointRadius
              );
        setDraftRoomPoly((prev) => [...prev, { x: nextPt.x, y: nextPt.y }]);
      }
      return;
    }

    if (activeTool === 'door' || activeTool === 'window') {
      if (isArchitectureLocked) return;
      lastPlacedAtRef.current = Date.now();
      const proj =
        snapDistancePx > 0
          ? projectPointOntoNearestWall(
              world.x,
              world.y,
              activeFloor.walls,
              snapDistancePx
            )
          : null;
      const op = addOpening({
        type: activeTool,
        x: proj ? proj.projX : Math.round(world.x),
        y: proj ? proj.projY : Math.round(world.y),
        rotation: proj ? proj.wallAngleDeg : 0,
        width:
          activeTool === 'door'
            ? Math.round(0.9 * pixelsPerMeter)
            : Math.round(1.2 * pixelsPerMeter),
        noDoor: activeTool === 'door' ? doorNoDoorDefault : undefined,
      });
      if (op && !viewSettings.suppressInspectorOnPlace) {
        setSelectedEntity({ type: 'opening', id: op.id });
      }
      return;
    }

    if (activeTool === 'symbol') {
      lastPlacedAtRef.current = Date.now();
      const def = findSymbolDefinition(activeSymbolTypeId, project.customSymbols);
      const snapped = snapSymbolToWall(world.x, world.y, activeFloor.walls, def, {
        maxDist: snapDistancePx,
        lock: hoverSnapLockRef.current,
        existingSymbols: activeFloor.symbols,
      });
      const guideRes = runSmartGuides(
        snapped.x,
        snapped.y,
        snapped.snapped,
        snapped.normalX,
        snapped.normalY
      );
      const finalX = guideRes ? guideRes.x : snapped.x;
      const finalY = guideRes ? guideRes.y : snapped.y;
      addSymbol({
        symbolTypeId: activeSymbolTypeId,
        x: finalX,
        y: finalY,
        rotation: snapped.rotation,
        scale: 1,
        metadata: {
          heightCm: def?.defaultHeightCm,
          dimensionsMm: def?.defaultDimensionsMm
            ? { ...def.defaultDimensionsMm }
            : undefined,
        },
        inspection: { status: 'pending' },
        checklist: {},
      });
    }
  };

  const handlePointerMove = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if ('touches' in e.evt && e.evt.touches.length >= 2) {
      e.evt.preventDefault();
      isTwoFingerGestureRef.current = true;
      panStartRef.current = null;
      touchTapStartRef.current = null;
      const t1 = e.evt.touches[0];
      const t2 = e.evt.touches[1];
      const newDist = getTouchDistance(t1, t2);
      const newCenter = getTouchCenter(t1, t2);

      const containerRect = containerRef.current?.getBoundingClientRect();
      if (!containerRect) return;

      const localCenter = {
        x: newCenter.x - containerRect.left,
        y: newCenter.y - containerRect.top,
      };

      if (lastTouchDistRef.current && lastTouchDistRef.current > 5 && lastTouchCenterRef.current) {
        const curScale = stageScaleRef.current;
        const curPos = stagePosRef.current;
        const scaleFactor = newDist / lastTouchDistRef.current;
        const nextScale = Math.max(0.2, Math.min(8, curScale * scaleFactor));
        const prevLocalCenter = {
          x: lastTouchCenterRef.current.x - containerRect.left,
          y: lastTouchCenterRef.current.y - containerRect.top,
        };
        const pointTo = {
          x: (prevLocalCenter.x - curPos.x) / curScale,
          y: (prevLocalCenter.y - curPos.y) / curScale,
        };
        const nextPos = {
          x: localCenter.x - pointTo.x * nextScale,
          y: localCenter.y - pointTo.y * nextScale,
        };
        applyStageTransformImperative(nextPos.x, nextPos.y, nextScale);
      }

      lastTouchDistRef.current = newDist;
      lastTouchCenterRef.current = newCenter;
      return;
    }

    // While finishing a 2-finger pinch (1 finger already lifted, 2nd finger still lifting), ignore single-finger move!
    if (isTwoFingerGestureRef.current) {
      return;
    }

    if (touchTapStartRef.current) {
      const t = touchTapStartRef.current;
      let cx: number | null = null;
      let cy: number | null = null;
      if ('touches' in e.evt && e.evt.touches.length === 1) {
        cx = e.evt.touches[0].clientX;
        cy = e.evt.touches[0].clientY;
      } else if ('clientX' in e.evt) {
        cx = e.evt.clientX;
        cy = e.evt.clientY;
      }
      if (cx !== null && cy !== null) {
        const dx = cx - t.clientX;
        const dy = cy - t.clientY;
        if (!t.moved && Math.hypot(dx, dy) > 8) {
          t.moved = true;
        }
        if (t.moved) {
          applyStageTransformImperative(
            Math.round(t.stageX + dx),
            Math.round(t.stageY + dy)
          );
        }
      }
      return;
    }

    if (panStartRef.current) {
      if ('touches' in e.evt && e.evt.touches.length === 1) {
        const pan = panStartRef.current;
        const dx = e.evt.touches[0].clientX - pan.clientX;
        const dy = e.evt.touches[0].clientY - pan.clientY;
        if (!pan.moved && Math.hypot(dx, dy) > 3) pan.moved = true;
        applyStageTransformImperative(
          Math.round(pan.stageX + dx),
          Math.round(pan.stageY + dy)
        );
      }
      return;
    }

    const world = getWorldPointer();
    if (!world) return;

    if (
      activeTool === 'door' ||
      activeTool === 'window' ||
      activeTool === 'symbol' ||
      (activeTool === 'room' && roomDrawMode === 'polygon') ||
      (activeTool === 'connection' && connectionStartSymbolId)
    ) {
      scheduleHoverWorld(world);
    } else if (hoverWorld !== null || pendingHoverWorldRef.current !== null) {
      scheduleHoverWorld(null);
    }

    if (measureLine && (measureLine.phase === 'dragging' || measureLine.phase === 'awaiting-second')) {
      const pt = snapMeasurePoint(world.x, world.y);
      setMeasureLine({
        ...measureLine,
        x2: pt.x,
        y2: pt.y,
      });
      return;
    }

    if (draftMarquee) {
      setDraftMarquee({
        ...draftMarquee,
        x2: Math.round(world.x),
        y2: Math.round(world.y),
      });
      return;
    }

    if (draftWall) {
      // If user typed an explicit numeric length (e.g. "5"), keep that exact preview length!
      if (
        draftWall.phase === 'placing-end' &&
        parseWallLengthMeters(wallLengthInput) !== null
      ) {
        return;
      }
      if (
        draftWall.phase === 'placing-end' &&
        draftWall.lockedAngleDeg !== null &&
        draftWall.lockedAngleDeg !== undefined
      ) {
        const rad = (draftWall.lockedAngleDeg * Math.PI) / 180;
        const projLen = Math.max(
          0,
          (world.x - draftWall.x1) * Math.cos(rad) +
            (world.y - draftWall.y1) * Math.sin(rad)
        );
        if (projLen >= 4) {
          setDraftWall({
            ...draftWall,
            x2: Math.round(draftWall.x1 + Math.cos(rad) * projLen),
            y2: Math.round(draftWall.y1 + Math.sin(rad) * projLen),
            angleDeg: draftWall.lockedAngleDeg,
          });
        }
        return;
      }
      const snapped = snapWallPoint(
        draftWall.x1,
        draftWall.y1,
        world.x,
        world.y,
        activeFloor.walls,
        Math.round(snapDistancePx * 0.6)
      );
      setDraftWall({
        ...draftWall,
        x2: snapped.x,
        y2: snapped.y,
        angleDeg: snapped.angleDeg,
      });
    } else if (draftScaleLine) {
      setDraftScaleLine({
        ...draftScaleLine,
        x2: Math.round(world.x),
        y2: Math.round(world.y),
      });
    } else if (draftCloud) {
      setDraftCloud({
        ...draftCloud,
        x2: Math.round(world.x),
        y2: Math.round(world.y),
      });
    } else if (draftRoom) {
      setDraftRoom({
        ...draftRoom,
        x2: Math.round(world.x),
        y2: Math.round(world.y),
      });
    } else if (draftPointer) {
      const dx = world.x - draftPointer.x1;
      const dy = world.y - draftPointer.y1;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        const snapRad = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
        setDraftPointer({
          ...draftPointer,
          x2: Math.round(draftPointer.x1 + Math.cos(snapRad) * dist),
          y2: Math.round(draftPointer.y1 + Math.sin(snapRad) * dist),
        });
      }
    }
  };

  const handlePointerUp = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (isTwoFingerGestureRef.current) {
      const remainingTouches = 'touches' in e.evt ? e.evt.touches.length : 0;
      lastTouchDistRef.current = null;
      lastTouchCenterRef.current = null;
      panStartRef.current = null;
      touchTapStartRef.current = null;
      setIsPanning(false);
      // Only exit 2-finger pinch mode once ALL fingers have lifted off the screen!
      if (remainingTouches === 0) {
        isTwoFingerGestureRef.current = false;
        pinchCooldownUntilRef.current = Date.now() + 180;
        commitStageTransformToReact();
      }
      return;
    }

    if (touchTapStartRef.current) {
      const tap = touchTapStartRef.current;
      touchTapStartRef.current = null;
      if (tap.moved) {
        commitStageTransformToReact();
      } else if (!isReadOnly) {
        const containerRect = containerRef.current?.getBoundingClientRect();
        if (containerRect) {
          const localX = tap.clientX - containerRect.left;
          const localY = tap.clientY - containerRect.top;
          const worldX = (localX - stagePosRef.current.x) / stageScaleRef.current;
          const worldY = (localY - stagePosRef.current.y) / stageScaleRef.current;

          if (tap.tool === 'symbol') {
            const def = findSymbolDefinition(activeSymbolTypeId, project.customSymbols);
            const snapped = snapSymbolToWall(worldX, worldY, activeFloor.walls, def, {
              maxDist: snapDistancePx,
              existingSymbols: activeFloor.symbols,
            });
            const guideRes = runSmartGuides(
              snapped.x,
              snapped.y,
              snapped.snapped,
              snapped.normalX,
              snapped.normalY
            );
            setPendingTouch({
              kind: 'symbol',
              symbolTypeId: activeSymbolTypeId,
              x: guideRes ? guideRes.x : snapped.x,
              y: guideRes ? guideRes.y : snapped.y,
              rotation: snapped.rotation,
              snapped: snapped.snapped,
            });
          } else if (tap.tool === 'door' || tap.tool === 'window') {
            const proj =
              snapDistancePx > 0
                ? projectPointOntoNearestWall(
                    worldX,
                    worldY,
                    activeFloor.walls,
                    snapDistancePx
                  )
                : null;
            setPendingTouch({
              kind: tap.tool,
              x: proj ? proj.projX : Math.round(worldX),
              y: proj ? proj.projY : Math.round(worldY),
              rotation: proj ? proj.wallAngleDeg : 0,
              snapped: Boolean(proj),
            });
          } else if (tap.tool === 'riser') {
            setPendingTouch({
              kind: 'riser',
              x: Math.round(worldX),
              y: Math.round(worldY),
              rotation: 0,
              snapped: false,
            });
          } else if (tap.tool === 'wall' && !isArchitectureLocked) {
            const endpointRadius = Math.round(snapDistancePx * 0.6);
            if (draftWall && draftWall.phase === 'placing-end') {
              const snappedEnd = snapWallPoint(
                draftWall.x1,
                draftWall.y1,
                worldX,
                worldY,
                activeFloor.walls,
                endpointRadius
              );
              commitDraftWall(
                {
                  ...draftWall,
                  x2: snappedEnd.x,
                  y2: snappedEnd.y,
                  angleDeg: snappedEnd.angleDeg,
                },
                { chain: wallChainMode }
              );
            } else {
              const snappedStart = snapStartPoint(
                worldX,
                worldY,
                activeFloor.walls,
                10,
                endpointRadius
              );
              setWallLengthInput('');
              setWallAngleInput('');
              setDraftWall({
                x1: snappedStart.x,
                y1: snappedStart.y,
                x2: snappedStart.x,
                y2: snappedStart.y,
                angleDeg: 0,
                phase: 'placing-end',
                lockedAngleDeg: null,
              });
            }
          }
        }
      }
      return;
    }

    if (draftMarquee) {
      const minX = Math.min(draftMarquee.x1, draftMarquee.x2);
      const maxX = Math.max(draftMarquee.x1, draftMarquee.x2);
      const minY = Math.min(draftMarquee.y1, draftMarquee.y2);
      const maxY = Math.max(draftMarquee.y1, draftMarquee.y2);
      const additive = draftMarquee.additive;
      setDraftMarquee(null);

      if (maxX - minX >= 8 || maxY - minY >= 8) {
        const insideIds = displayFloor.symbols
          .filter((s) => s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY)
          .map((s) => s.id);
        if (additive) {
          const base =
            selectedSymbolIds.length > 0
              ? selectedSymbolIds
              : selectedEntity?.type === 'symbol'
              ? [selectedEntity.id]
              : [];
          setSelectedSymbolIds([...base, ...insideIds]);
        } else {
          setSelectedSymbolIds(insideIds);
        }
      } else if (!additive && !multiSelectMode) {
        clearMultiSelection();
        setSelectedEntity(null);
      }
      return;
    }

    if (panStartRef.current) {
      if (!panStartRef.current.moved && panStartRef.current.deselectOnClick) {
        setSelectedEntity(null);
        clearMultiSelection();
      }
      panStartRef.current = null;
      commitStageTransformToReact();
      setIsPanning(false);
      return;
    }

    if (measureLine && measureLine.phase === 'dragging') {
      const len = Math.hypot(
        measureLine.x2 - measureLine.x1,
        measureLine.y2 - measureLine.y1
      );
      if (len >= 8) {
        setMeasureLine({ ...measureLine, phase: 'done' });
      } else {
        setMeasureLine({ ...measureLine, phase: 'awaiting-second' });
      }
      return;
    }

    if (draftWall && draftWall.phase === 'dragging') {
      const len = Math.hypot(draftWall.x2 - draftWall.x1, draftWall.y2 - draftWall.y1);
      if (len >= 12) {
        commitDraftWall(draftWall, { chain: wallChainMode });
      } else {
        // Click in place -> enter precision Click-Click & keyboard CAD mode!
        setDraftWall({
          ...draftWall,
          x2: draftWall.x1,
          y2: draftWall.y1,
          phase: 'placing-end',
          lockedAngleDeg: null,
        });
      }
      return;
    }

    if (draftScaleLine) {
      const len = Math.hypot(
        draftScaleLine.x2 - draftScaleLine.x1,
        draftScaleLine.y2 - draftScaleLine.y1
      );
      const anchor = { x: draftScaleLine.x1, y: draftScaleLine.y1 };
      setDraftScaleLine(null);
      if (len >= 15) onScaleLineDrawn(len, anchor);
      return;
    }

    if (draftPointer) {
      const dx = draftPointer.x2 - draftPointer.x1;
      const dy = draftPointer.y2 - draftPointer.y1;
      const dist = Math.hypot(dx, dy);

      let angleDeg = 135;
      let length = 25;
      const nearestBoard = findNearestDistributionBoard(
        draftPointer.x1,
        draftPointer.y1
      );
      let targetBoardId: string | null = nearestBoard?.id || null;
      let manualAngle = false;

      if (dist >= 14) {
        angleDeg = ((Math.round((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360;
        length = Math.max(15, Math.min(220, Math.round(dist)));
        manualAngle = true;
      } else if (nearestBoard) {
        targetBoardId = nearestBoard.id;
        angleDeg =
          ((Math.round(
            (Math.atan2(
              nearestBoard.y - draftPointer.y1,
              nearestBoard.x - draftPointer.x1
            ) *
              180) /
              Math.PI
          ) %
            360) +
            360) %
          360;
      }

      addCircuitPointer({
        x: draftPointer.x1,
        y: draftPointer.y1,
        angleDeg,
        length,
        targetBoardId,
        manualAngle,
        circuit: draftPointer.circuit.trim() || 'K1',
      });
      setDraftPointer(null);
      return;
    }

    if (draftRoom) {
      const x = Math.min(draftRoom.x1, draftRoom.x2);
      const y = Math.min(draftRoom.y1, draftRoom.y2);
      const width = Math.abs(draftRoom.x2 - draftRoom.x1);
      const height = Math.abs(draftRoom.y2 - draftRoom.y1);
      setDraftRoom(null);
      if (width >= 30 && height >= 30) {
        const nextIdx = (activeFloor.rooms || []).length + 1;
        const color = ROOM_COLORS[(nextIdx - 1) % ROOM_COLORS.length];
        addRoom(
          {
            name: `Rom ${nextIdx}`,
            description: '',
            color,
            x,
            y,
            width,
            height,
          },
          true
        );
        setActiveTool('select');
        onNotify?.(
          `Opprettet «Rom ${nextIdx}» og koblet punkter innenfor sonen. Gi rommet navn og beskrivelse i panelet til høyre.`
        );
      }
      return;
    }

    if (draftCloud) {
      const x = Math.min(draftCloud.x1, draftCloud.x2);
      const y = Math.min(draftCloud.y1, draftCloud.y2);
      const width = Math.abs(draftCloud.x2 - draftCloud.x1);
      const height = Math.abs(draftCloud.y2 - draftCloud.y1);
      setDraftCloud(null);
      if (width >= 24 && height >= 24) {
        const nextIndex = activeFloor.revisionClouds.length + 1;
        addRevisionCloud({
          x,
          y,
          width,
          height,
          label: `Δ${nextIndex}`,
          note: '',
        });
      }
    }
  };

  // Redraw canvas grid promptly when Light/Dark theme or Dark Canvas mode toggles
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      stageRef.current?.batchDraw();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [viewSettings.themeMode, isDarkCanvas, stageRef]);

  // Single-shape infinite grid renderer (2 Canvas2D stroke calls, zero React re-renders on pan/zoom!)
  const gridSceneFunc = useCallback((ctx: Konva.Context, shape: Konva.Shape) => {
    const stage = shape.getStage();
    if (!stage) return;
    const darkBoard = isDarkCanvasRef.current;
    const isDarkTheme =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark');
    const scale = stage.scaleX() || 1;
    const posX = stage.x();
    const posY = stage.y();
    const w = stage.width();
    const h = stage.height();
    if (w < 1 || h < 1) return;

    const step = 40;
    const majorEvery = 4;
    const effectiveStep = scale < 0.35 ? step * 2 : step;

    const startX = Math.floor(-posX / scale / effectiveStep) * effectiveStep - effectiveStep;
    const endX = Math.ceil((w - posX) / scale / effectiveStep) * effectiveStep + effectiveStep;
    const startY = Math.floor(-posY / scale / effectiveStep) * effectiveStep - effectiveStep;
    const endY = Math.ceil((h - posY) / scale / effectiveStep) * effectiveStep + effectiveStep;

    ctx.beginPath();
    for (let x = startX; x <= endX; x += effectiveStep) {
      if (Math.round(x / step) % majorEvery !== 0) {
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
      }
    }
    for (let y = startY; y <= endY; y += effectiveStep) {
      if (Math.round(y / step) % majorEvery !== 0) {
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
      }
    }
    ctx.strokeStyle = darkBoard ? '#1e293b' : isDarkTheme ? '#b2bfcf' : '#e2e8f0';
    ctx.lineWidth = 0.7 / scale;
    ctx.stroke();

    ctx.beginPath();
    for (let x = startX; x <= endX; x += effectiveStep) {
      if (Math.round(x / step) % majorEvery === 0) {
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
      }
    }
    for (let y = startY; y <= endY; y += effectiveStep) {
      if (Math.round(y / step) % majorEvery === 0) {
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
      }
    }
    ctx.strokeStyle = darkBoard ? '#2c3c52' : isDarkTheme ? '#98a8bc' : '#cbd5e1';
    ctx.lineWidth = 1 / scale;
    ctx.stroke();
  }, []);

  const hoverOpeningGhost = useMemo(() => {
    if (!hoverWorld || isReadOnly) return null;
    if (activeTool !== 'door' && activeTool !== 'window') return null;
    const proj =
      snapDistancePx > 0
        ? projectPointOntoNearestWall(
            hoverWorld.x,
            hoverWorld.y,
            activeFloor.walls,
            snapDistancePx
          )
        : null;
    return {
      id: 'ghost-opening',
      type: activeTool as 'door' | 'window',
      x: proj ? proj.projX : Math.round(hoverWorld.x),
      y: proj ? proj.projY : Math.round(hoverWorld.y),
      rotation: proj ? proj.wallAngleDeg : 0,
      width:
        activeTool === 'door'
          ? Math.round(0.9 * pixelsPerMeter)
          : Math.round(1.2 * pixelsPerMeter),
      noDoor: activeTool === 'door' ? doorNoDoorDefault : undefined,
      snapped: Boolean(proj),
    };
  }, [
    hoverWorld,
    isReadOnly,
    activeTool,
    activeFloor.walls,
    pixelsPerMeter,
    snapDistancePx,
    doorNoDoorDefault,
  ]);

  const hoverSymbolGhost = useMemo(() => {
    if (!hoverWorld || isReadOnly || activeTool !== 'symbol') {
      hoverSnapLockRef.current = null;
      return null;
    }
    const def = findSymbolDefinition(activeSymbolTypeId, project.customSymbols);
    const snapped = snapSymbolToWall(hoverWorld.x, hoverWorld.y, activeFloor.walls, def, {
      maxDist: snapDistancePx,
      lock: hoverSnapLockRef.current,
      existingSymbols: activeFloor.symbols,
    });
    if (
      snapped.snapped &&
      snapped.wallId &&
      snapped.normalX !== undefined &&
      snapped.normalY !== undefined
    ) {
      if (!hoverSnapLockRef.current || hoverSnapLockRef.current.wallId !== snapped.wallId) {
        hoverSnapLockRef.current = {
          wallId: snapped.wallId,
          normalX: snapped.normalX,
          normalY: snapped.normalY,
          rotation: snapped.rotation,
        };
      }
    } else {
      hoverSnapLockRef.current = null;
    }
    const guideRes = runSmartGuides(
      snapped.x,
      snapped.y,
      snapped.snapped,
      snapped.normalX,
      snapped.normalY
    );
    return {
      def,
      x: guideRes ? guideRes.x : snapped.x,
      y: guideRes ? guideRes.y : snapped.y,
      rotation: snapped.rotation,
      snapped: snapped.snapped,
      stackIndex: snapped.stackIndex ?? 0,
      guides: guideRes,
    };
  }, [
    hoverWorld,
    isReadOnly,
    activeTool,
    activeSymbolTypeId,
    project.customSymbols,
    activeFloor.walls,
    activeFloor.symbols,
    snapDistancePx,
    runSmartGuides,
  ]);

  // Resolves symbols, circuitPointers, AND risers as cable endpoints!
  const getConnectionEndpoint = useCallback(
    (nodeId: string): { x: number; y: number } | null => {
      const sym = symbolById.get(nodeId);
      if (sym) {
        const def = allSymbolsMap.get(sym.symbolTypeId);
        if (def?.mountType === 'wall-recessed') {
          return { x: sym.x, y: sym.y };
        }
        const off = getSymbolVisualCenterOffset(
          sym,
          def,
          pixelsPerMeter,
          projectSymbolScale
        );
        return { x: sym.x + off.dx, y: sym.y + off.dy };
      }

      const ptr = pointerById.get(nodeId);
      if (ptr) return { x: ptr.x, y: ptr.y };

      const riser = riserById.get(nodeId);
      if (riser) return { x: riser.x, y: riser.y };

      return null;
    },
    [symbolById, pointerById, riserById, allSymbolsMap, pixelsPerMeter, projectSymbolScale]
  );

  const handleConnectionEndpointClick = useCallback(
    (nodeId: string, nodeCircuit?: string) => {
      if (isReadOnly) return;
      if (!connectionStartSymbolId) {
        setConnectionStartSymbolId(nodeId);
      } else if (connectionStartSymbolId === nodeId) {
        setConnectionStartSymbolId(null);
      } else {
        const fromSym = symbolById.get(connectionStartSymbolId);
        const fromPtr = pointerById.get(connectionStartSymbolId);
        const fromRiser = riserById.get(connectionStartSymbolId);
        addConnection({
          fromSymbolId: connectionStartSymbolId,
          toSymbolId: nodeId,
          installationType: connectionDefaults.installationType,
          routingStyle: connectionDefaults.routingStyle,
          orthogonalMode: 'hv',
          circuit:
            fromSym?.metadata.circuit ||
            fromPtr?.circuit ||
            fromRiser?.circuit ||
            nodeCircuit ||
            undefined,
          cableType:
            connectionDefaults.installationType === 'concealed'
              ? 'IX 3G2,5 i 16mm K-rør'
              : 'IFLI 3G2,5',
          showLabel: false,
        });
        setConnectionStartSymbolId(null);
      }
    },
    [
      isReadOnly,
      connectionStartSymbolId,
      symbolById,
      pointerById,
      riserById,
      addConnection,
      connectionDefaults,
    ]
  );

  // Memoized geometry lookups so pan/zoom/hover never re-run O(N²) wall/opening/cable math!
  const wallLineCapById = useMemo(() => {
    const map = new Map<string, 'round' | 'square'>();
    for (const w of displayFloor.walls) {
      map.set(w.id, getWallLineCap(w, displayFloor.walls));
    }
    return map;
  }, [displayFloor.walls]);

  const openingThicknessById = useMemo(() => {
    const map = new Map<string, number>();
    for (const op of displayFloor.openings) {
      map.set(op.id, resolveOpeningWallThickness(op, displayFloor.walls, lastWallThickness));
    }
    return map;
  }, [displayFloor.openings, displayFloor.walls, lastWallThickness]);

  const renderedConnections = useMemo(() => {
    const out: Array<{
      conn: (typeof displayFloor.connections)[number];
      geom: ReturnType<typeof computeConnectionGeometry>;
    }> = [];
    for (const conn of displayFloor.connections) {
      const fromPt = getConnectionEndpoint(conn.fromSymbolId);
      const toPt = getConnectionEndpoint(conn.toSymbolId);
      if (!fromPt || !toPt) continue;
      out.push({ conn, geom: computeConnectionGeometry(fromPt, toPt, conn) });
    }
    return out;
  }, [displayFloor.connections, getConnectionEndpoint]);

  const noop = useCallback(() => {}, []);

  const handleOpeningSelect = useCallback(
    (opening: Opening) => {
      if (Date.now() - lastPlacedAtRef.current < 250) return;
      if (activeTool !== 'select' || diffMode.enabled) return;
      setSelectedEntity({ type: 'opening', id: opening.id });
    },
    [activeTool, diffMode.enabled, setSelectedEntity]
  );

  const handleOpeningDragMove = useCallback(
    (_opening: Opening, nx: number, ny: number, node: Konva.Node) => {
      if (snapDistancePx <= 0) return;
      const proj = projectPointOntoNearestWall(
        nx,
        ny,
        activeFloor.walls,
        snapDistancePx
      );
      if (proj) {
        node.x(proj.projX);
        node.y(proj.projY);
        node.rotation(proj.wallAngleDeg);
      }
    },
    [snapDistancePx, activeFloor.walls]
  );

  const handleOpeningDragEnd = useCallback(
    (opening: Opening, nx: number, ny: number) => {
      const proj =
        snapDistancePx > 0
          ? projectPointOntoNearestWall(nx, ny, activeFloor.walls, snapDistancePx)
          : null;
      updateOpening(opening.id, {
        x: proj ? proj.projX : nx,
        y: proj ? proj.projY : ny,
        rotation: proj ? proj.wallAngleDeg : opening.rotation,
      });
    },
    [snapDistancePx, activeFloor.walls, updateOpening]
  );

  const handleRiserSelect = useCallback(
    (riser: RiserPoint) => {
      if (diffMode.enabled) return;
      if (activeTool === 'connection' && !isReadOnly) {
        handleConnectionEndpointClick(riser.id, riser.circuit);
        return;
      }
      if (activeTool !== 'select') return;
      setSelectedEntity({ type: 'riser', id: riser.id });
    },
    [diffMode.enabled, activeTool, isReadOnly, handleConnectionEndpointClick, setSelectedEntity]
  );

  const handleRiserDragEnd = useCallback(
    (riser: RiserPoint, nx: number, ny: number) => {
      updateRiser(riser.id, { x: nx, y: ny });
    },
    [updateRiser]
  );

  const handleSymbolSelect = useCallback(
    (sym: PlacedSymbol, shiftKey?: boolean) => {
      if (Date.now() - lastPlacedAtRef.current < 250) return;
      if (diffMode.enabled) return;
      if (activeTool === 'connection' && !isReadOnly) {
        handleConnectionEndpointClick(sym.id, sym.metadata.circuit);
        return;
      }
      if (
        activeTool === 'symbol' ||
        activeTool === 'door' ||
        activeTool === 'window' ||
        activeTool === 'riser'
      ) {
        return;
      }
      if (quickCheckMode && viewSettings.activeProgressStepId && !isReadOnly) {
        toggleSymbolChecklist(sym.id, viewSettings.activeProgressStepId);
        return;
      }
      if (shiftKey || multiSelectMode) {
        toggleSymbolInSelection(sym.id);
        if (activeTool !== 'select') setActiveTool('select');
        return;
      }
      setSelectedEntity({ type: 'symbol', id: sym.id });
      if (activeTool !== 'select') setActiveTool('select');
    },
    [
      diffMode.enabled,
      activeTool,
      isReadOnly,
      handleConnectionEndpointClick,
      quickCheckMode,
      viewSettings.activeProgressStepId,
      toggleSymbolChecklist,
      multiSelectMode,
      toggleSymbolInSelection,
      setActiveTool,
      setSelectedEntity,
    ]
  );

  const handleSymbolDragStart = useCallback(
    (sym: PlacedSymbol) => {
      const isInMulti = !diffMode.enabled && selectedSymbolIdSet.has(sym.id);
      if (isInMulti && selectedSymbolIds.length >= 2) {
        dragSnapLockRef.current = null;
        setDragSmartGuides(null);
        setMultiDragState({
          anchorId: sym.id,
          startX: sym.x,
          startY: sym.y,
          dx: 0,
          dy: 0,
        });
        return;
      }
      const def = allSymbolsMap.get(sym.symbolTypeId);
      if (snapDistancePx > 0 && def?.mountType && def.mountType !== 'ceiling') {
        const initProj = projectPointOntoNearestWall(
          sym.x,
          sym.y,
          activeFloor.walls,
          Math.max(snapDistancePx, 24)
        );
        if (initProj) {
          const outward = getSymbolOutwardNormal(sym.rotation, def);
          dragSnapLockRef.current = {
            wallId: initProj.wall.id,
            normalX: outward.nx,
            normalY: outward.ny,
            rotation: sym.rotation,
          };
          return;
        }
      }
      dragSnapLockRef.current = null;
    },
    [
      diffMode.enabled,
      selectedSymbolIdSet,
      selectedSymbolIds.length,
      allSymbolsMap,
      snapDistancePx,
      activeFloor.walls,
    ]
  );

  const handleSymbolDragMove = useCallback(
    (sym: PlacedSymbol, nx: number, ny: number, node: Konva.Node) => {
      const isInMulti = !diffMode.enabled && selectedSymbolIdSet.has(sym.id);
      if (isInMulti && selectedSymbolIds.length >= 2) {
        const dx = Math.round(nx - sym.x);
        const dy = Math.round(ny - sym.y);
        setMultiDragState((prev) =>
          prev && prev.anchorId === sym.id
            ? { ...prev, dx, dy }
            : {
                anchorId: sym.id,
                startX: sym.x,
                startY: sym.y,
                dx,
                dy,
              }
        );
        return;
      }

      const def = allSymbolsMap.get(sym.symbolTypeId);
      let targetX = nx;
      let targetY = ny;
      let wallSnapped = false;
      let wallNormalX: number | undefined;
      let wallNormalY: number | undefined;

      if (snapDistancePx > 0) {
        const snapped = snapSymbolToWall(nx, ny, activeFloor.walls, def, {
          maxDist: snapDistancePx,
          lock: dragSnapLockRef.current,
          existingSymbols: activeFloor.symbols,
          excludeSymbolId: sym.id,
        });
        if (snapped.snapped) {
          targetX = snapped.x;
          targetY = snapped.y;
          wallSnapped = true;
          wallNormalX = snapped.normalX;
          wallNormalY = snapped.normalY;
          if (
            snapped.wallId &&
            snapped.normalX !== undefined &&
            snapped.normalY !== undefined &&
            (!dragSnapLockRef.current ||
              dragSnapLockRef.current.wallId !== snapped.wallId)
          ) {
            dragSnapLockRef.current = {
              wallId: snapped.wallId,
              normalX: snapped.normalX,
              normalY: snapped.normalY,
              rotation: snapped.rotation,
            };
          }
          setDragPreviewRot((prev) =>
            prev?.id === sym.id && prev.rotation === snapped.rotation
              ? prev
              : { id: sym.id, rotation: snapped.rotation }
          );
        } else {
          dragSnapLockRef.current = null;
          setDragPreviewRot((prev) => (prev?.id === sym.id ? null : prev));
        }
      }

      const guides = runSmartGuides(
        targetX,
        targetY,
        wallSnapped,
        wallNormalX,
        wallNormalY,
        [sym.id]
      );
      if (guides && (guides.snappedX || guides.snappedY)) {
        targetX = guides.x;
        targetY = guides.y;
        setDragSmartGuides(guides);
      } else {
        setDragSmartGuides(null);
      }

      if (wallSnapped || (guides && (guides.snappedX || guides.snappedY))) {
        node.x(targetX);
        node.y(targetY);
      }
    },
    [
      diffMode.enabled,
      selectedSymbolIdSet,
      selectedSymbolIds.length,
      allSymbolsMap,
      snapDistancePx,
      activeFloor.walls,
      activeFloor.symbols,
      runSmartGuides,
    ]
  );

  const handleSymbolDragEnd = useCallback(
    (sym: PlacedSymbol, nx: number, ny: number) => {
      const isInMulti = !diffMode.enabled && selectedSymbolIdSet.has(sym.id);
      if (isInMulti && selectedSymbolIds.length >= 2) {
        const dx = Math.round(nx - sym.x);
        const dy = Math.round(ny - sym.y);
        setMultiDragState(null);
        if (dx !== 0 || dy !== 0) {
          moveSelectedSymbols(dx, dy);
        }
        return;
      }

      const def = allSymbolsMap.get(sym.symbolTypeId);
      const snapped = snapSymbolToWall(nx, ny, activeFloor.walls, def, {
        maxDist: snapDistancePx,
        lock: dragSnapLockRef.current,
        existingSymbols: activeFloor.symbols,
        excludeSymbolId: sym.id,
      });
      const baseX = snapped.snapped ? snapped.x : nx;
      const baseY = snapped.snapped ? snapped.y : ny;
      const guides = runSmartGuides(
        baseX,
        baseY,
        snapped.snapped,
        snapped.normalX,
        snapped.normalY,
        [sym.id]
      );
      const finalX = guides ? guides.x : baseX;
      const finalY = guides ? guides.y : baseY;

      dragSnapLockRef.current = null;
      setDragPreviewRot(null);
      setDragSmartGuides(null);

      if (snapped.snapped) {
        updateSymbol(sym.id, {
          x: finalX,
          y: finalY,
          rotation: snapped.rotation,
        });
      } else {
        updateSymbol(sym.id, { x: finalX, y: finalY });
      }
    },
    [
      diffMode.enabled,
      selectedSymbolIdSet,
      selectedSymbolIds.length,
      moveSelectedSymbols,
      allSymbolsMap,
      activeFloor.walls,
      activeFloor.symbols,
      snapDistancePx,
      runSmartGuides,
      updateSymbol,
    ]
  );

  const isPanOnly = activeTool === 'pan' || isSpaceDown;

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : isPanOnly
    ? 'cursor-grab'
    : activeTool === 'select'
    ? 'cursor-default'
    : 'cursor-crosshair';

  const activeProgressStep = project.settings.checklistSteps.find(
    (s) => s.id === viewSettings.activeProgressStepId
  );

  const toolHint = useMemo(() => {
    if (diffResult) {
      return {
        tone: 'indigo',
        text: `Sammenligning (${displayFloor.name}): ${diffResult.baseRevision.versionLabel} → ${diffResult.targetRevision.versionLabel}`,
      };
    }
    if (activeTool === 'origin') {
      return {
        tone: 'teal',
        text: `Referansepunkt (${activeFloor.name}): Klikk på et fast punkt (f.eks. et ytterhjørne eller sjakthjørne) som er felles for alle etasjer.`,
      };
    }
    if (isReadOnly) {
      return {
        tone: 'amber',
        text: `${activeRevision.versionLabel} er låst som godkjent (skrivebeskyttet). Klikk «Opprett ny revisjon» for å gjøre endringer.`,
      };
    }
    if (quickCheckMode && activeProgressStep) {
      return {
        tone: 'emerald',
        text: `Hurtigavkryssing aktiv (${activeProgressStep.label}): Klikk/trykk direkte på symboler i tegningen for å huke av.`,
      };
    }
    if (activeTool === 'wall') {
      if (isArchitectureLocked) return;
      return {
        tone: 'blue',
        text: 'Veggverktøy: Klikk og dra for å tegne vegg (snapping til 0° / 45° / 90° og hjørner).',
      };
    }
    if (activeTool === 'room') {
      if (isArchitectureLocked) return;
      return {
        tone: 'emerald',
        text: 'Romverktøy (B): Klikk og dra en firkant over rommet for å definere romnavn og beskrivelse (kobles automatisk til kurslisten).',
      };
    }
    if (activeTool === 'door') {
      return {
        tone: 'blue',
        text: 'Dørverktøy: Hold nær en vegg for automatisk veggsnap og klikk for å plassere. Trykk R for å rotere.',
      };
    }
    if (activeTool === 'window') {
      return {
        tone: 'blue',
        text: 'Vindusverktøy: Hold nær en vegg for automatisk veggsnap og klikk for å plassere.',
      };
    }
    if (activeTool === 'scale') {
      return {
        tone: 'purple',
        text: 'Målestokk-kalibrering: Dra en linje mellom to punkter med kjent avstand på tegningen.',
      };
    }
    if (activeTool === 'symbol') {
      const def = findSymbolDefinition(activeSymbolTypeId, project.customSymbols);
      return {
        tone: 'blue',
        text: `Plasser ${def?.name || activeSymbolTypeId}: Hold inntil en vegg for automatisk innfesting og riktig retning.`,
      };
    }
    return null;
  }, [
    diffResult,
    displayFloor.name,
    activeFloor.name,
    isReadOnly,
    activeRevision.versionLabel,
    quickCheckMode,
    activeProgressStep,
    activeTool,
    activeSymbolTypeId,
    project.customSymbols,
  ]);

  const removedDiffSymbols = useMemo(
    () => currentFloorDiffItems.filter((i) => i.kind === 'removed' && i.baseSymbol),
    [currentFloorDiffItems]
  );

  const movedDiffItems = useMemo(
    () =>
      currentFloorDiffItems.filter(
        (i) =>
          (i.kind === 'moved' || i.kind === 'modified') &&
          i.baseSymbol &&
          i.targetSymbol &&
          Math.hypot(i.targetSymbol.x - i.baseSymbol.x, i.targetSymbol.y - i.baseSymbol.y) > 6
      ),
    [currentFloorDiffItems]
  );

  const showConnectionsLayer = viewSettings.showConnections !== false;

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      onMouseLeave={() => setHoverWorld(null)}
      onTouchCancel={() => {
        isTwoFingerGestureRef.current = false;
        lastTouchDistRef.current = null;
        lastTouchCenterRef.current = null;
        panStartRef.current = null;
        touchTapStartRef.current = null;
        commitStageTransformToReact();
        setIsPanning(false);
      }}
      style={{ contain: 'layout style paint' }}
      className={`relative flex-1 h-full w-full ${
        isDarkCanvas ? 'canvas-dark-surface' : 'bg-slate-100 canvas-paper-surface'
      } overflow-hidden touch-none select-none ${cursorClass}`}
    >
      {size.width > 0 && size.height > 0 && (
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          scaleX={stageScaleRef.current}
          scaleY={stageScaleRef.current}
          x={stagePosRef.current.x}
          y={stagePosRef.current.y}
          onWheel={handleWheel}
          onMouseDown={handlePointerDown}
          onMouseMove={handlePointerMove}
          onMouseUp={handlePointerUp}
          onTouchStart={handlePointerDown}
          onTouchMove={handlePointerMove}
          onTouchEnd={handlePointerUp}
        >
          {/* COMPOSITE LAYER 1: Grid, Background PDF, Kalkerpapir, Romsoner & Bygg (Vegger/Dører/Vinduer) */}
          <Layer name="baseLayer" listening={!isPanOnly}>
            <Shape
              name="grid"
              visible={viewSettings.showGrid}
              listening={false}
              perfectDrawEnabled={false}
              sceneFunc={gridSceneFunc}
            />

            <Group
              name="background"
              visible={viewSettings.showBackground !== false}
              listening={!isPanOnly}
            >
            {displayFloor.background?.dataUrl && bgImage && (
              <KonvaImage
                name="bg-hit-rect"
                image={bgImage}
                x={displayFloor.background.x || 0}
                y={displayFloor.background.y || 0}
                width={displayFloor.background.width}
                height={displayFloor.background.height}
                opacity={displayFloor.background.opacity}
                draggable={
                  !displayFloor.background.locked &&
                  !isReadOnly &&
                  activeTool === 'select' &&
                  !isSpaceDown
                }
                onDragEnd={(e) => {
                  updateBackground({
                    x: Math.round(e.target.x()),
                    y: Math.round(e.target.y()),
                  });
                }}
              />
            )}

            {draftScaleLine && (
              <Group listening={false}>
                <Line
                  points={[
                    draftScaleLine.x1,
                    draftScaleLine.y1,
                    draftScaleLine.x2,
                    draftScaleLine.y2,
                  ]}
                  stroke="#7c3aed"
                  strokeWidth={3 / stageScale}
                  dash={[8 / stageScale, 4 / stageScale]}
                />
                <Circle
                  x={draftScaleLine.x1}
                  y={draftScaleLine.y1}
                  radius={5 / stageScale}
                  fill="#7c3aed"
                />
                <Circle
                  x={draftScaleLine.x2}
                  y={draftScaleLine.y2}
                  radius={5 / stageScale}
                  fill="#7c3aed"
                />
                <Group
                  x={(draftScaleLine.x1 + draftScaleLine.x2) / 2}
                  y={(draftScaleLine.y1 + draftScaleLine.y2) / 2 - 22 / stageScale}
                >
                  <Rect
                    x={-40 / stageScale}
                    width={80 / stageScale}
                    height={20 / stageScale}
                    cornerRadius={4 / stageScale}
                    fill="#5b21b6"
                  />
                  <Text
                    text={`${(
                      Math.hypot(
                        draftScaleLine.x2 - draftScaleLine.x1,
                        draftScaleLine.y2 - draftScaleLine.y1
                      ) / pixelsPerMeter
                    )
                      .toFixed(2)
                      .replace('.', ',')} m`}
                    x={-40 / stageScale}
                    y={4 / stageScale}
                    width={80 / stageScale}
                    align="center"
                    fontSize={11 / stageScale}
                    fontStyle="bold"
                    fill="#ffffff"
                  />
                </Group>
              </Group>
            )}
            </Group>

            {/* Kalkerpapir – underlagsetasje innrettet via Referansepunkt */}
            <Group name="floorOverlay" listening={false}>
            {overlayFloor && overlayTransform && (
              <Group
                x={overlayTransform.x}
                y={overlayTransform.y}
                scaleX={overlayTransform.scale}
                scaleY={overlayTransform.scale}
                opacity={viewSettings.overlayOpacity ?? 0.28}
              >
                {overlayFloor.background?.dataUrl && overlayBgImage && (
                  <KonvaImage
                    image={overlayBgImage}
                    x={overlayFloor.background.x || 0}
                    y={overlayFloor.background.y || 0}
                    width={overlayFloor.background.width}
                    height={overlayFloor.background.height}
                    opacity={overlayFloor.background.opacity}
                  />
                )}
                {overlayFloor.walls.map((w) => (
                  <Line
                    key={`ov-w-${w.id}`}
                    points={sampleWallPolyline(w, 24)}
                    stroke="#4f46e5"
                    strokeWidth={w.thickness}
                    lineCap={isCurvedWall(w) ? 'round' : 'square'}
                    lineJoin="round"
                  />
                ))}
                {overlayFloor.symbols.map((s) => (
                  <Circle
                    key={`ov-s-${s.id}`}
                    x={s.x}
                    y={s.y}
                    radius={10}
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fill="rgba(79, 70, 229, 0.25)"
                  />
                ))}
                {overlayFloor.risers.map((r) => (
                  <Group key={`ov-r-${r.id}`} x={r.x} y={r.y}>
                    <Circle
                      radius={13}
                      stroke="#0d9488"
                      strokeWidth={2.5}
                      dash={[4, 3]}
                      fill="rgba(13, 148, 136, 0.2)"
                    />
                    {r.label?.trim() && (
                      <Text
                        text={r.label.trim()}
                        x={-16}
                        y={14}
                        width={32}
                        align="center"
                        fontSize={9}
                        fontStyle="bold"
                        fill="#0f766e"
                      />
                    )}
                  </Group>
                ))}
              </Group>
            )}
            </Group>

            {/* Romsoner – støtter både rektangler og L-form/flerkant, interiør slipper gjennom panorering */}
            <Group
              name="rooms"
              visible={viewSettings.showRooms !== false}
              listening={!isArchitectureLocked && !multiSelectMode && !isPanOnly}
            >
            {(displayFloor.rooms || []).map((room) => {
              const isSelected =
                selectedEntity?.type === 'room' && selectedEntity.id === room.id;
              const isDraggingVerts = roomVertexDrag?.roomId === room.id;
              const pts = isDraggingVerts
                ? roomVertexDrag.points
                : getRoomPolygonPoints(room);
              const activeBounds = computePointsBounds(pts);
              const areaM2 = (
                computePolygonAreaPx2(pts) /
                (pixelsPerMeter * pixelsPerMeter)
              )
                .toFixed(1)
                .replace('.', ',');
              const labelText = `${room.name} · ${areaM2} m²`;
              const labelMaxW = Math.max(150, activeBounds.width - 14);
              const labelHitW = Math.min(
                labelMaxW,
                Math.max(105, labelText.length * 6.8 + 10)
              );
              const labelPos = getRoomLabelAnchor({
                ...room,
                ...activeBounds,
                points: pts,
              });

              return (
                <Group key={room.id}>
                  {/* Translucent polygon room tint (non-listening so dragging inside still pans smoothly!) */}
                  <Line
                    points={pts}
                    closed
                    fill={isDarkCanvas ? `${room.color}24` : `${room.color}16`}
                    stroke={room.color}
                    strokeWidth={isSelected ? 2.4 : 1.3}
                    dash={isSelected ? undefined : [8, 5]}
                    lineJoin="round"
                    listening={false}
                  />

                  {/* Clickable & draggable room label pill guaranteed inside the room */}
                  <Group
                    x={labelPos.x}
                    y={labelPos.y}
                    listening={!multiSelectMode}
                    draggable={
                      !isReadOnly &&
                      activeTool === 'select' &&
                      !isSpaceDown &&
                      !multiSelectMode
                    }
                    onClick={(e) => {
                      if (activeTool !== 'select' || diffMode.enabled) return;
                      e.cancelBubble = true;
                      setSelectedEntity({ type: 'room', id: room.id });
                    }}
                    onTap={(e) => {
                      if (activeTool !== 'select' || diffMode.enabled) return;
                      e.cancelBubble = true;
                      setSelectedEntity({ type: 'room', id: room.id });
                    }}
                    onDragEnd={(e) => {
                      const dx = Math.round(e.target.x() - labelPos.x);
                      const dy = Math.round(e.target.y() - labelPos.y);
                      e.target.x(labelPos.x);
                      e.target.y(labelPos.y);
                      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
                      const movedPts = pts.map((val, idx) =>
                        idx % 2 === 0 ? val + dx : val + dy
                      );
                      const nextBounds = computePointsBounds(movedPts);
                      updateRoom(
                        room.id,
                        {
                          ...nextBounds,
                          points: room.points ? movedPts : undefined,
                        },
                        false
                      );
                    }}
                  >
                    {/* Boxless clean room label (transparent hit area for clicking/dragging, crisp white halo for readability) */}
                    <Rect
                      x={-4}
                      y={-3}
                      width={labelHitW + 8}
                      height={room.description ? 34 : 19}
                      cornerRadius={4}
                      fill="rgba(255, 255, 255, 0.001)"
                      stroke={isSelected ? room.color : undefined}
                      strokeWidth={isSelected ? 1.2 : 0}
                      dash={isSelected ? [4, 3] : undefined}
                    />
                    <Text
                      text={labelText}
                      x={0}
                      y={0}
                      width={labelMaxW}
                      fontSize={10.5}
                      fontStyle="bold"
                      fill={isSelected ? room.color : isDarkCanvas ? '#f1f5f9' : '#0f172a'}
                      stroke={isDarkCanvas ? 'rgba(20,27,38,0.92)' : 'rgba(255,255,255,0.92)'}
                      strokeWidth={3.2}
                      fillAfterStrokeEnabled
                    />
                    {room.description && (
                      <Text
                        text={room.description}
                        x={0}
                        y={14}
                        width={labelMaxW}
                        fontSize={8.8}
                        lineHeight={1.2}
                        wrap="word"
                        fill={isSelected ? room.color : isDarkCanvas ? '#cbd5e1' : '#475569'}
                        stroke={isDarkCanvas ? 'rgba(20,27,38,0.88)' : 'rgba(255,255,255,0.9)'}
                        strokeWidth={2.6}
                        fillAfterStrokeEnabled
                      />
                    )}
                  </Group>
                </Group>
              );
            })}

            {draftRoom && (
              <Group
                x={Math.min(draftRoom.x1, draftRoom.x2)}
                y={Math.min(draftRoom.y1, draftRoom.y2)}
                listening={false}
              >
                <Rect
                  width={Math.abs(draftRoom.x2 - draftRoom.x1)}
                  height={Math.abs(draftRoom.y2 - draftRoom.y1)}
                  fill="rgba(16, 185, 129, 0.14)"
                  stroke="#059669"
                  strokeWidth={2}
                  dash={[6, 4]}
                  cornerRadius={4}
                />
              </Group>
            )}
            </Group>

            {/* Vegger, dører og vinduer – helt beskyttet mot klikk/flytting når bygningen er låst */}
            <Group name="architecture" listening={!isArchitectureLocked && !isPanOnly}>
            {displayFloor.walls.map((wall) => {
              const isSelected =
                selectedEntity?.type === 'wall' && selectedEntity.id === wall.id;
              const isDraggingThis = wallEndpointDrag?.wallId === wall.id;
              const isDraggingCurve = wallCurveDrag?.wallId === wall.id;
              const pts = isDraggingThis ? wallEndpointDrag.points : wall.points;
              const activeCurveOffset = isDraggingCurve
                ? wallCurveDrag.curveOffset
                : wall.curveOffset || 0;
              const activeWallGeom = { points: pts, curveOffset: activeCurveOffset };
              const renderPoints = sampleWallPolyline(activeWallGeom, 28);
              const arcMid = getWallCurveMidpoint(activeWallGeom);
              const chordMidX = (pts[0] + pts[2]) / 2;
              const chordMidY = (pts[1] + pts[3]) / 2;
              const invScale = 1 / Math.max(0.25, stageScale);
              const handleRadius = Math.max(6, Math.min(11, 7.5 * invScale));
              const wallLenMeters = (
                computeWallArcLengthPx(activeWallGeom) / pixelsPerMeter
              )
                .toFixed(2)
                .replace('.', ',');
              const curveMeters = (Math.abs(activeCurveOffset) / pixelsPerMeter)
                .toFixed(2)
                .replace('.', ',');
              const otherWalls = displayFloor.walls.filter((w) => w.id !== wall.id);
              const endpointSnapRadius = Math.round(snapDistancePx * 0.65);

              const renderEndpointHandle = (endIndex: 0 | 1) => {
                const hx = endIndex === 0 ? pts[0] : pts[2];
                const hy = endIndex === 0 ? pts[1] : pts[3];
                const fixedX = endIndex === 0 ? pts[2] : pts[0];
                const fixedY = endIndex === 0 ? pts[3] : pts[1];

                return (
                  <Circle
                    key={`${wall.id}-end-${endIndex}`}
                    x={hx}
                    y={hy}
                    radius={handleRadius}
                    fill="#ffffff"
                    stroke="#2563eb"
                    strokeWidth={2.5 * invScale}
                    hitStrokeWidth={18 * invScale}
                    shadowColor="rgba(37,99,235,0.35)"
                    shadowBlur={6 * invScale}
                    draggable
                    onMouseDown={(e) => {
                      e.cancelBubble = true;
                    }}
                    onTouchStart={(e) => {
                      e.cancelBubble = true;
                    }}
                    onDragMove={(e) => {
                      e.cancelBubble = true;
                      const snapped = snapWallPoint(
                        fixedX,
                        fixedY,
                        e.target.x(),
                        e.target.y(),
                        otherWalls,
                        endpointSnapRadius
                      );
                      e.target.x(snapped.x);
                      e.target.y(snapped.y);
                      const nextPts: [number, number, number, number] =
                        endIndex === 0
                          ? [snapped.x, snapped.y, fixedX, fixedY]
                          : [fixedX, fixedY, snapped.x, snapped.y];
                      setWallEndpointDrag({
                        wallId: wall.id,
                        points: nextPts,
                        angleDeg: snapped.angleDeg,
                      });
                    }}
                    onDragEnd={(e) => {
                      e.cancelBubble = true;
                      const snapped = snapWallPoint(
                        fixedX,
                        fixedY,
                        e.target.x(),
                        e.target.y(),
                        otherWalls,
                        endpointSnapRadius
                      );
                      const finalLen = Math.hypot(
                        snapped.x - fixedX,
                        snapped.y - fixedY
                      );
                      setWallEndpointDrag(null);
                      if (finalLen >= 10) {
                        const nextPts: [number, number, number, number] =
                          endIndex === 0
                            ? [snapped.x, snapped.y, fixedX, fixedY]
                            : [fixedX, fixedY, snapped.x, snapped.y];
                        updateWall(wall.id, { points: nextPts });
                      } else {
                        e.target.x(hx);
                        e.target.y(hy);
                      }
                    }}
                  />
                );
              };

              return (
                <Group key={wall.id}>
                  <Line
                    points={renderPoints}
                    stroke={isSelected ? '#3b82f6' : isDarkCanvas ? '#e2e8f0' : '#1e293b'}
                    strokeWidth={wall.thickness}
                    lineCap={
                      Math.abs(activeCurveOffset) >= 1
                        ? 'round'
                        : wallLineCapById.get(wall.id) || 'square'
                    }
                    lineJoin="round"
                    hitStrokeWidth={18}
                    perfectDrawEnabled={false}
                    shadowForStrokeEnabled={false}
                    onClick={(e) => {
                      if (activeTool !== 'select' || diffMode.enabled) return;
                      e.cancelBubble = true;
                      setSelectedEntity({ type: 'wall', id: wall.id });
                    }}
                    onTap={(e) => {
                      if (activeTool !== 'select' || diffMode.enabled) return;
                      e.cancelBubble = true;
                      setSelectedEntity({ type: 'wall', id: wall.id });
                    }}
                  />

                  {/* Length badge + draggable endpoint & curve handles when wall is selected */}
                  {isSelected && !isReadOnly && activeTool === 'select' && (
                    <>
                      {/* Subtle guide chord when curved or bending */}
                      {(Math.abs(activeCurveOffset) >= 1 || isDraggingCurve) && (
                        <Line
                          points={[chordMidX, chordMidY, arcMid.x, arcMid.y]}
                          stroke="#f59e0b"
                          strokeWidth={1.3 * invScale}
                          dash={[4 * invScale, 3 * invScale]}
                          listening={false}
                          perfectDrawEnabled={false}
                        />
                      )}

                      <Group
                        x={arcMid.x}
                        y={arcMid.y - 24 * invScale}
                        listening={false}
                      >
                        <Rect
                          x={-54 * invScale}
                          width={108 * invScale}
                          height={20 * invScale}
                          cornerRadius={4 * invScale}
                          fill={isDraggingCurve ? '#b45309' : '#1d4ed8'}
                        />
                        <Text
                          text={
                            isDraggingCurve
                              ? Math.abs(activeCurveOffset) < 1
                                ? 'Rett vegg'
                                : `Bue ${curveMeters} m · ${wallLenMeters} m`
                              : isDraggingThis
                              ? `${wallLenMeters} m · ${wallEndpointDrag.angleDeg}°`
                              : Math.abs(activeCurveOffset) >= 1
                              ? `${wallLenMeters} m (buet)`
                              : `${wallLenMeters} m`
                          }
                          x={-54 * invScale}
                          y={4 * invScale}
                          width={108 * invScale}
                          align="center"
                          fontSize={10 * invScale}
                          fontStyle="bold"
                          fill="#ffffff"
                        />
                      </Group>

                      {/* Draggable midpoint curve handle (amber) – dra for å gjøre veggen buet */}
                      <Circle
                        key={`${wall.id}-curve-handle`}
                        x={arcMid.x}
                        y={arcMid.y}
                        radius={handleRadius * 0.92}
                        fill={Math.abs(activeCurveOffset) >= 1 ? '#fef3c7' : '#ffffff'}
                        stroke="#d97706"
                        strokeWidth={2.2 * invScale}
                        hitStrokeWidth={18 * invScale}
                        shadowColor="rgba(217,119,6,0.35)"
                        shadowBlur={6 * invScale}
                        draggable
                        onMouseDown={(e) => {
                          e.cancelBubble = true;
                        }}
                        onTouchStart={(e) => {
                          e.cancelBubble = true;
                        }}
                        onDragMove={(e) => {
                          e.cancelBubble = true;
                          const nextOffset = computeWallCurveOffsetFromPoint(
                            pts,
                            e.target.x(),
                            e.target.y(),
                            6
                          );
                          const snappedMid = getWallCurveMidpoint({
                            points: pts,
                            curveOffset: nextOffset,
                          });
                          e.target.x(snappedMid.x);
                          e.target.y(snappedMid.y);
                          setWallCurveDrag({ wallId: wall.id, curveOffset: nextOffset });
                        }}
                        onDragEnd={(e) => {
                          e.cancelBubble = true;
                          const nextOffset = computeWallCurveOffsetFromPoint(
                            pts,
                            e.target.x(),
                            e.target.y(),
                            6
                          );
                          setWallCurveDrag(null);
                          updateWall(wall.id, {
                            curveOffset: nextOffset === 0 ? undefined : nextOffset,
                          });
                        }}
                      />

                      {renderEndpointHandle(0)}
                      {renderEndpointHandle(1)}
                    </>
                  )}
                </Group>
              );
            })}

            {displayFloor.openings.map((opening) => (
              <OpeningNode
                key={opening.id}
                opening={opening}
                wallThickness={openingThicknessById.get(opening.id) ?? lastWallThickness}
                isSelected={
                  selectedEntity?.type === 'opening' && selectedEntity.id === opening.id
                }
                canDrag={!isReadOnly && activeTool === 'select' && !isSpaceDown}
                darkCanvas={isDarkCanvas}
                onSelect={handleOpeningSelect}
                onDragMove={handleOpeningDragMove}
                onDragEnd={handleOpeningDragEnd}
              />
            ))}

            {hoverOpeningGhost && (
              <OpeningNode
                opening={hoverOpeningGhost}
                wallThickness={resolveOpeningWallThickness(
                  hoverOpeningGhost,
                  displayFloor.walls,
                  lastWallThickness
                )}
                isSelected={false}
                canDrag={false}
                isGhost
                darkCanvas={isDarkCanvas}
                onSelect={() => {}}
                onDragEnd={() => {}}
              />
            )}

            {/* Mobile touch pending door/window preview */}
            {pendingTouch &&
              (pendingTouch.kind === 'door' || pendingTouch.kind === 'window') && (
                <OpeningNode
                  opening={{
                    id: 'pending-touch-opening',
                    type: pendingTouch.kind,
                    x: pendingTouch.x,
                    y: pendingTouch.y,
                    rotation: pendingTouch.rotation,
                    width:
                      pendingTouch.kind === 'door'
                        ? Math.round(0.9 * pixelsPerMeter)
                        : Math.round(1.2 * pixelsPerMeter),
                    noDoor: pendingTouch.kind === 'door' ? doorNoDoorDefault : undefined,
                  }}
                  wallThickness={resolveOpeningWallThickness(
                    pendingTouch,
                    displayFloor.walls,
                    lastWallThickness
                  )}
                  isSelected={true}
                  canDrag={false}
                  isGhost
                  darkCanvas={isDarkCanvas}
                  onSelect={() => {}}
                  onDragEnd={() => {}}
                />
              )}

            {draftWall && (() => {
              const inv = 1 / Math.max(0.35, stageScale);
              const draftLenPx = Math.hypot(
                draftWall.x2 - draftWall.x1,
                draftWall.y2 - draftWall.y1
              );
              const draftLenM = (draftLenPx / pixelsPerMeter).toFixed(2).replace('.', ',');
              const shownAngle =
                draftWall.lockedAngleDeg !== null && draftWall.lockedAngleDeg !== undefined
                  ? draftWall.lockedAngleDeg
                  : draftWall.angleDeg ?? 0;
              return (
                <Group listening={false}>
                  {draftLenPx >= 2 && (
                    <Line
                      points={[draftWall.x1, draftWall.y1, draftWall.x2, draftWall.y2]}
                      stroke="#2563eb"
                      strokeWidth={lastWallThickness}
                      lineCap={
                        Math.abs(draftWall.x2 - draftWall.x1) > 1.5 &&
                        Math.abs(draftWall.y2 - draftWall.y1) > 1.5
                          ? 'round'
                          : 'square'
                      }
                      opacity={0.78}
                      perfectDrawEnabled={false}
                    />
                  )}
                  {/* Startpunkt-markør (tydelig i klikk-klikk og mobil-modus) */}
                  <Circle
                    x={draftWall.x1}
                    y={draftWall.y1}
                    radius={6 * inv}
                    fill="#ffffff"
                    stroke="#2563eb"
                    strokeWidth={2.2 * inv}
                    perfectDrawEnabled={false}
                  />
                  {draftLenPx >= 4 ? (
                    <>
                      <Circle
                        x={draftWall.x2}
                        y={draftWall.y2}
                        radius={4.5 * inv}
                        fill="#2563eb"
                        stroke="#ffffff"
                        strokeWidth={1.4 * inv}
                        perfectDrawEnabled={false}
                      />
                      <Group
                        x={(draftWall.x1 + draftWall.x2) / 2}
                        y={(draftWall.y1 + draftWall.y2) / 2 - 24 * inv}
                      >
                        <Rect
                          x={-54 * inv}
                          width={108 * inv}
                          height={20 * inv}
                          cornerRadius={4 * inv}
                          fill="#1d4ed8"
                          perfectDrawEnabled={false}
                        />
                        <Text
                          text={`${draftLenM} m · ${shownAngle}°`}
                          x={-54 * inv}
                          y={4 * inv}
                          width={108 * inv}
                          align="center"
                          fontSize={10.5 * inv}
                          fontStyle="bold"
                          fill="#ffffff"
                        />
                      </Group>
                    </>
                  ) : (
                    <Group x={draftWall.x1 + 10 * inv} y={draftWall.y1 - 24 * inv}>
                      <Rect
                        width={118 * inv}
                        height={19 * inv}
                        cornerRadius={4 * inv}
                        fill="#1d4ed8"
                        perfectDrawEnabled={false}
                      />
                      <Text
                        text="Startpunkt satt"
                        x={0}
                        y={3.5 * inv}
                        width={118 * inv}
                        align="center"
                        fontSize={10 * inv}
                        fontStyle="bold"
                        fill="#ffffff"
                      />
                    </Group>
                  )}
                </Group>
              );
            })()}

            {/* Floor Alignment Reference Point ⊕ */}
            {viewSettings.showOriginPoint !== false && (
              <Group
                x={displayFloor.originPoint.x}
                y={displayFloor.originPoint.y}
                listening={false}
              >
                <Circle
                  radius={7}
                  stroke={isDarkCanvas ? '#2dd4bf' : '#0d9488'}
                  strokeWidth={1.6}
                  fill={isDarkCanvas ? 'rgba(20, 27, 38, 0.85)' : 'rgba(255, 255, 255, 0.85)'}
                />
                <Line points={[-12, 0, 12, 0]} stroke={isDarkCanvas ? '#2dd4bf' : '#0d9488'} strokeWidth={1.5} />
                <Line points={[0, -12, 0, 12]} stroke={isDarkCanvas ? '#2dd4bf' : '#0d9488'} strokeWidth={1.5} />
                <Text
                  text="Ref"
                  x={9}
                  y={-14}
                  fontSize={9}
                  fontStyle="bold"
                  fill={isDarkCanvas ? '#2dd4bf' : '#0f766e'}
                />
              </Group>
            )}
            </Group>
          </Layer>

          {/* COMPOSITE LAYER 2: Kabler, Symboler, Revisjonsskyer, Tekstnotater & Tittelfelt/Symbolliste */}
          <Layer name="electricalLayer" listening={!isPanOnly}>
            <Group name="connections">
            {showConnectionsLayer &&
              renderedConnections.map(({ conn, geom }) => {
                const isSelected =
                  selectedEntity?.type === 'connection' && selectedEntity.id === conn.id;
                const isConcealed = conn.installationType === 'concealed';
                const strokeColor = isSelected
                  ? '#3b82f6'
                  : isConcealed
                  ? isDarkCanvas
                    ? '#60a5fa'
                    : '#1d4ed8'
                  : isDarkCanvas
                  ? '#e2e8f0'
                  : '#0f172a';
                const dashPattern = isConcealed ? [8, 5] : undefined;

                const handleConnClick = (e: Konva.KonvaEventObject<MouseEvent | Event>) => {
                  if (activeTool !== 'select' || diffMode.enabled) return;
                  e.cancelBubble = true;
                  setSelectedEntity({ type: 'connection', id: conn.id });
                };

                return (
                  <Group key={conn.id}>
                    {geom.svgPath ? (
                      <Path
                        data={geom.svgPath}
                        stroke={strokeColor}
                        strokeWidth={isSelected ? 3.2 : 2}
                        dash={dashPattern}
                        hitStrokeWidth={14}
                        lineCap="round"
                        perfectDrawEnabled={false}
                        shadowForStrokeEnabled={false}
                        onClick={handleConnClick}
                        onTap={handleConnClick}
                      />
                    ) : geom.orthoPoints ? (
                      <Line
                        points={geom.orthoPoints}
                        stroke={strokeColor}
                        strokeWidth={isSelected ? 3.2 : 2}
                        dash={dashPattern}
                        hitStrokeWidth={14}
                        lineCap="round"
                        lineJoin="miter"
                        perfectDrawEnabled={false}
                        shadowForStrokeEnabled={false}
                        onClick={handleConnClick}
                        onTap={handleConnClick}
                      />
                    ) : null}

                    {(conn.showLabel === true || viewSettings.showConnectionCircuits === true) &&
                      conn.circuit && (
                        <Group x={geom.labelX - 22} y={geom.labelY - 8} listening={false}>
                          <Rect
                            width={44}
                            height={15}
                            cornerRadius={4}
                            fill={
                              isSelected
                                ? isDarkCanvas
                                  ? '#1e3a8a'
                                  : '#eff6ff'
                                : isDarkCanvas
                                ? 'rgba(30,41,59,0.94)'
                                : 'rgba(255,255,255,0.92)'
                            }
                            stroke={isSelected ? '#3b82f6' : isDarkCanvas ? '#475569' : '#cbd5e1'}
                            strokeWidth={1}
                          />
                          <Text
                            text={conn.circuit}
                            width={44}
                            y={2.5}
                            align="center"
                            fontSize={8.5}
                            fontStyle="bold"
                            fill={
                              isSelected
                                ? isDarkCanvas
                                  ? '#93c5fd'
                                  : '#1d4ed8'
                                : isDarkCanvas
                                ? '#e2e8f0'
                                : '#334155'
                            }
                            ellipsis
                          />
                        </Group>
                      )}
                  </Group>
                );
              })}

            {/* Circuit Pointers (Kurspekere) */}
            {showConnectionsLayer &&
              displayFloor.circuitPointers.map((ptr) => {
                const isSelected =
                  selectedEntity?.type === 'circuitPointer' && selectedEntity.id === ptr.id;
                const isConnSource = connectionStartSymbolId === ptr.id;
                const effectiveAngle = resolvePointerAngleDeg(ptr);
                const rad = (effectiveAngle * Math.PI) / 180;
                const ex = Math.cos(rad) * ptr.length;
                const ey = Math.sin(rad) * ptr.length;
                const color =
                  isSelected || isConnSource
                    ? '#3b82f6'
                    : isDarkCanvas
                    ? '#e2e8f0'
                    : '#0f172a';
                const lblX = Math.cos(rad) * (ptr.length + 14) - 18;
                const lblY = Math.sin(rad) * (ptr.length + 14) - 8;

                const handlePtrClick = (e: Konva.KonvaEventObject<MouseEvent | Event>) => {
                  if (diffMode.enabled) return;
                  e.cancelBubble = true;
                  if (activeTool === 'connection' && !isReadOnly) {
                    handleConnectionEndpointClick(ptr.id, ptr.circuit);
                    return;
                  }
                  if (activeTool !== 'select') return;
                  setSelectedEntity({ type: 'circuitPointer', id: ptr.id });
                };

                return (
                  <Group
                    key={ptr.id}
                    x={ptr.x}
                    y={ptr.y}
                    draggable={!isReadOnly && activeTool === 'select' && !isSpaceDown}
                    onClick={handlePtrClick}
                    onTap={handlePtrClick}
                    onDragEnd={(e) => {
                      updateCircuitPointer(ptr.id, {
                        x: Math.round(e.target.x()),
                        y: Math.round(e.target.y()),
                      });
                    }}
                  >
                    {isConnSource && (
                      <Circle
                        radius={11}
                        stroke="#2563eb"
                        strokeWidth={2}
                        fill="rgba(37, 99, 235, 0.14)"
                      />
                    )}
                    <Circle radius={3.5} fill={color} hitStrokeWidth={12} />
                    <Arrow
                      points={[0, 0, ex, ey]}
                      stroke={color}
                      fill={color}
                      strokeWidth={isSelected || isConnSource ? 2.4 : 1.9}
                      pointerLength={7}
                      pointerWidth={6}
                      hitStrokeWidth={16}
                    />
                    <Group x={lblX} y={lblY}>
                      <Rect
                        width={36}
                        height={15}
                        cornerRadius={4}
                        fill={
                          isSelected || isConnSource
                            ? isDarkCanvas
                              ? '#1e3a8a'
                              : '#dbeafe'
                            : isDarkCanvas
                            ? '#1e293b'
                            : '#ffffff'
                        }
                        stroke={
                          isSelected || isConnSource
                            ? '#3b82f6'
                            : isDarkCanvas
                            ? '#64748b'
                            : '#0f172a'
                        }
                        strokeWidth={1.1}
                      />
                      <Text
                        text={ptr.circuit || 'K?'}
                        width={36}
                        y={2}
                        align="center"
                        fontSize={9.5}
                        fontStyle="bold"
                        fill={
                          isSelected || isConnSource
                            ? isDarkCanvas
                              ? '#93c5fd'
                              : '#1d4ed8'
                            : isDarkCanvas
                            ? '#f1f5f9'
                            : '#0f172a'
                        }
                        ellipsis
                      />
                    </Group>
                  </Group>
                );
              })}

            {/* Risers (Stigepunkter: Før opp / Før ned mellom etasjer) */}
            {showConnectionsLayer &&
              displayFloor.risers.map((riser) => (
                <RiserNode
                  key={riser.id}
                  riser={riser}
                  darkCanvas={isDarkCanvas}
                  isSelected={
                    selectedEntity?.type === 'riser' && selectedEntity.id === riser.id
                  }
                  isConnectionSource={connectionStartSymbolId === riser.id}
                  canDrag={!isReadOnly && activeTool === 'select' && !isSpaceDown}
                  onSelect={handleRiserSelect}
                  onDragEnd={handleRiserDragEnd}
                />
              ))}

            {/* Mobile touch pending riser preview */}
            {pendingTouch && pendingTouch.kind === 'riser' && (
              <Group opacity={0.8} listening={false}>
                <RiserNode
                  riser={{
                    id: 'pending-touch-riser',
                    pairId: 'pending',
                    x: pendingTouch.x,
                    y: pendingTouch.y,
                    direction: riserDefaults.direction,
                    label: 'Ny',
                    syncPosition: true,
                  }}
                  isSelected={true}
                  canDrag={false}
                  darkCanvas={isDarkCanvas}
                  onSelect={noop}
                  onDragEnd={noop}
                />
              </Group>
            )}

            {/* Live Kurspeker draft preview */}
            {draftPointer && (
              <Group listening={false}>
                <Circle x={draftPointer.x1} y={draftPointer.y1} radius={3.5} fill="#2563eb" />
                <Arrow
                  points={[
                    draftPointer.x1,
                    draftPointer.y1,
                    draftPointer.x2 === draftPointer.x1 && draftPointer.y2 === draftPointer.y1
                      ? draftPointer.x1 + 20
                      : draftPointer.x2,
                    draftPointer.x2 === draftPointer.x1 && draftPointer.y2 === draftPointer.y1
                      ? draftPointer.y1 + 20
                      : draftPointer.y2,
                  ]}
                  stroke="#2563eb"
                  fill="#2563eb"
                  strokeWidth={2}
                  pointerLength={7}
                  pointerWidth={6}
                />
              </Group>
            )}

            {/* Live connection preview */}
            {activeTool === 'connection' &&
              connectionStartSymbolId &&
              hoverWorld &&
              (() => {
                const startPt = getConnectionEndpoint(connectionStartSymbolId);
                if (!startPt) return null;
                const geom = computeConnectionGeometry(startPt, hoverWorld, {
                  routingStyle: connectionDefaults.routingStyle,
                  orthogonalMode: 'hv',
                });
                const isConcealed = connectionDefaults.installationType === 'concealed';
                return (
                  <Group listening={false}>
                    {geom.svgPath ? (
                      <Path
                        data={geom.svgPath}
                        stroke="#2563eb"
                        strokeWidth={2.2}
                        dash={isConcealed ? [8, 5] : [4, 3]}
                      />
                    ) : geom.orthoPoints ? (
                      <Line
                        points={geom.orthoPoints}
                        stroke="#2563eb"
                        strokeWidth={2.2}
                        dash={isConcealed ? [8, 5] : undefined}
                      />
                    ) : null}
                  </Group>
                );
              })()}
            </Group>

            <Group name="symbols">
            {hoverSymbolGhost && (
              <Group opacity={0.55} listening={false}>
                <SymbolNode
                  symbol={{
                    id: 'ghost-symbol',
                    symbolTypeId: activeSymbolTypeId,
                    x: hoverSymbolGhost.x,
                    y: hoverSymbolGhost.y,
                    rotation: hoverSymbolGhost.rotation,
                    scale: 1,
                    metadata: {
                      dimensionsMm: hoverSymbolGhost.def?.defaultDimensionsMm,
                      ...(isGenericBoxSymbol(activeSymbolTypeId) && activeGenericLetter
                        ? { customLetter: activeGenericLetter }
                        : {}),
                    },
                    inspection: { status: 'pending' },
                    checklist: {},
                  }}
                  definition={hoverSymbolGhost.def}
                  viewSettings={{
                    ...viewSettings,
                    showInspection: false,
                    showProgress: false,
                  }}
                  pixelsPerMeter={pixelsPerMeter}
                  projectSymbolScale={projectSymbolScale}
                  isSelected={false}
                  isReadOnly={true}
                  canDrag={false}
                  quickCheckMode={false}
                  darkCanvas={isDarkCanvas}
                  onSelect={() => {}}
                  onDragEnd={() => {}}
                />
                {hoverSymbolGhost.snapped && (
                  <Circle
                    x={hoverSymbolGhost.x}
                    y={hoverSymbolGhost.y}
                    radius={4}
                    fill="#2563eb"
                  />
                )}
              </Group>
            )}

            {/* Mobile touch pending symbol preview */}
            {pendingTouch &&
              pendingTouch.kind === 'symbol' &&
              pendingTouch.symbolTypeId && (() => {
                const pDef = findSymbolDefinition(
                  pendingTouch.symbolTypeId,
                  project.customSymbols
                );
                return (
                  <Group listening={false}>
                    <Circle
                      x={pendingTouch.x}
                      y={pendingTouch.y}
                      radius={24}
                      stroke="#16a34a"
                      strokeWidth={2}
                      dash={[5, 4]}
                      fill="rgba(34, 197, 94, 0.12)"
                    />
                    <SymbolNode
                      symbol={{
                        id: 'pending-touch-symbol',
                        symbolTypeId: pendingTouch.symbolTypeId,
                        x: pendingTouch.x,
                        y: pendingTouch.y,
                        rotation: pendingTouch.rotation,
                        scale: 1,
                        metadata: {
                          dimensionsMm: pDef?.defaultDimensionsMm,
                          ...(isGenericBoxSymbol(pendingTouch.symbolTypeId) &&
                          activeGenericLetter
                            ? { customLetter: activeGenericLetter }
                            : {}),
                        },
                        inspection: { status: 'pending' },
                        checklist: {},
                      }}
                      definition={pDef}
                      viewSettings={{
                        ...viewSettings,
                        showInspection: false,
                        showProgress: false,
                      }}
                      pixelsPerMeter={pixelsPerMeter}
                      projectSymbolScale={projectSymbolScale}
                      isSelected={false}
                      isReadOnly={true}
                      canDrag={false}
                      quickCheckMode={false}
                      onSelect={() => {}}
                      onDragEnd={() => {}}
                    />
                  </Group>
                );
              })()}

            {movedDiffItems.map((item) =>
              item.baseSymbol && item.targetSymbol ? (
                <Group key={`move-${item.id}`} listening={false}>
                  <Circle
                    x={item.baseSymbol.x}
                    y={item.baseSymbol.y}
                    radius={6}
                    stroke="#f97316"
                    strokeWidth={2}
                    dash={[3, 2]}
                  />
                  <Line
                    points={[
                      item.baseSymbol.x,
                      item.baseSymbol.y,
                      item.targetSymbol.x,
                      item.targetSymbol.y,
                    ]}
                    stroke="#f97316"
                    strokeWidth={2}
                    dash={[6, 4]}
                  />
                </Group>
              ) : null
            )}

            {removedDiffSymbols.map((item) =>
              item.baseSymbol ? (
                <SymbolNode
                  key={`removed-${item.id}`}
                  symbol={item.baseSymbol}
                  definition={allSymbolsMap.get(item.baseSymbol.symbolTypeId)}
                  viewSettings={viewSettings}
                  pixelsPerMeter={pixelsPerMeter}
                  projectSymbolScale={projectSymbolScale}
                  isSelected={false}
                  isReadOnly={true}
                  canDrag={false}
                  quickCheckMode={false}
                  darkCanvas={isDarkCanvas}
                  diffKind="removed"
                  onSelect={noop}
                  onDragEnd={noop}
                />
              ) : null
            )}

            {displayFloor.symbols.map((sym) => {
              const def = allSymbolsMap.get(sym.symbolTypeId);
              const isInMulti = !diffMode.enabled && selectedSymbolIdSet.has(sym.id);
              const groupDelta =
                multiDragState &&
                isInMulti &&
                multiDragState.anchorId !== sym.id
                  ? { dx: multiDragState.dx, dy: multiDragState.dy }
                  : null;
              const hasDragRot = Boolean(dragPreviewRot && dragPreviewRot.id === sym.id);
              const effectiveSym =
                groupDelta || hasDragRot
                  ? {
                      ...sym,
                      x: groupDelta ? sym.x + groupDelta.dx : sym.x,
                      y: groupDelta ? sym.y + groupDelta.dy : sym.y,
                      rotation:
                        hasDragRot && dragPreviewRot
                          ? dragPreviewRot.rotation
                          : sym.rotation,
                    }
                  : sym;
              let heatingCableBadge: string | undefined;
              if (sym.symbolTypeId === 'heating-cable') {
                const hcCalc = computeHeatingCableMetrics(
                  effectiveSym,
                  displayFloor,
                  pixelsPerMeter
                );
                const parts: string[] = [];
                if (hcCalc.ccCm !== null) {
                  parts.push(`CC ${formatNoDecimal(hcCalc.ccCm, 1)}cm`);
                }
                if (hcCalc.wattPerM2 !== null) {
                  parts.push(`${Math.round(hcCalc.wattPerM2)} W/m²`);
                }
                if (parts.length > 0) {
                  heatingCableBadge = parts.join(' · ');
                }
              }
              return (
                <SymbolNode
                  key={sym.id}
                  symbol={effectiveSym}
                  definition={def}
                  viewSettings={viewSettings}
                  pixelsPerMeter={pixelsPerMeter}
                  projectSymbolScale={projectSymbolScale}
                  isSelected={
                    !diffMode.enabled &&
                    !isInMulti &&
                    selectedEntity?.type === 'symbol' &&
                    selectedEntity.id === sym.id
                  }
                  darkCanvas={isDarkCanvas}
                  isMultiSelected={isInMulti}
                  isConnectionSource={connectionStartSymbolId === sym.id}
                  heatingCableBadge={heatingCableBadge}
                  isReadOnly={isReadOnly}
                  canDrag={activeTool === 'select' && !isSpaceDown}
                  quickCheckMode={quickCheckMode}
                  diffKind={diffKindBySymbolId.get(sym.id)}
                  onSelect={handleSymbolSelect}
                  onDragStart={handleSymbolDragStart}
                  onDragMove={handleSymbolDragMove}
                  onDragEnd={handleSymbolDragEnd}
                />
              );
            })}
            </Group>

            <Group name="revisionClouds">
            {(viewSettings.showRevisionClouds || diffMode.enabled) &&
              displayFloor.revisionClouds.map((cloud) => {
                const isSelected =
                  selectedEntity?.type === 'cloud' && selectedEntity.id === cloud.id;
                const cloudPath = buildRevisionCloudSvgPath(cloud.width, cloud.height);

                return (
                  <Group
                    key={cloud.id}
                    x={cloud.x}
                    y={cloud.y}
                    draggable={!isReadOnly && activeTool === 'select' && !isSpaceDown}
                    onClick={(e) => {
                      if (diffMode.enabled || activeTool !== 'select') return;
                      e.cancelBubble = true;
                      setSelectedEntity({ type: 'cloud', id: cloud.id });
                    }}
                    onTap={(e) => {
                      if (diffMode.enabled || activeTool !== 'select') return;
                      e.cancelBubble = true;
                      setSelectedEntity({ type: 'cloud', id: cloud.id });
                    }}
                    onDragEnd={(e) => {
                      updateRevisionCloud(cloud.id, {
                        x: Math.round(e.target.x()),
                        y: Math.round(e.target.y()),
                      });
                    }}
                  >
                    <Path
                      data={cloudPath}
                      stroke={isSelected ? '#991b1b' : '#dc2626'}
                      strokeWidth={isSelected ? 3 : 2.2}
                      fill="rgba(220, 38, 38, 0.06)"
                    />

                    <Group x={14} y={-10}>
                      <RegularPolygon
                        sides={3}
                        radius={15}
                        fill="#ffffff"
                        stroke="#dc2626"
                        strokeWidth={2}
                      />
                      <Text
                        text={cloud.label}
                        x={-14}
                        y={-5}
                        width={28}
                        align="center"
                        fontSize={9.5}
                        fontStyle="bold"
                        fill="#dc2626"
                      />
                    </Group>

                    {cloud.note && (
                      <Group x={34} y={-19}>
                        <Rect
                          width={Math.min(190, cloud.note.length * 6.2 + 16)}
                          height={18}
                          cornerRadius={4}
                          fill="#fef2f2"
                          stroke="#fecaca"
                          strokeWidth={1}
                        />
                        <Text
                          text={cloud.note}
                          x={6}
                          y={4}
                          width={Math.min(178, cloud.note.length * 6.2 + 4)}
                          fontSize={9.5}
                          fill="#991b1b"
                          ellipsis
                        />
                      </Group>
                    )}

                    {isSelected && !isReadOnly && (
                      <Rect
                        x={cloud.width - 7}
                        y={cloud.height - 7}
                        width={14}
                        height={14}
                        cornerRadius={3}
                        fill="#2563eb"
                        stroke="#ffffff"
                        strokeWidth={2}
                        draggable
                        onMouseDown={(e) => {
                          e.cancelBubble = true;
                        }}
                        onTouchStart={(e) => {
                          e.cancelBubble = true;
                        }}
                        onDragMove={(e) => {
                          e.cancelBubble = true;
                          const nextW = Math.max(40, Math.round(e.target.x() + 7));
                          const nextH = Math.max(40, Math.round(e.target.y() + 7));
                          updateRevisionCloud(cloud.id, { width: nextW, height: nextH });
                        }}
                        onDragEnd={(e) => {
                          e.cancelBubble = true;
                          const nextW = Math.max(40, Math.round(e.target.x() + 7));
                          const nextH = Math.max(40, Math.round(e.target.y() + 7));
                          e.target.x(nextW - 7);
                          e.target.y(nextH - 7);
                          updateRevisionCloud(cloud.id, { width: nextW, height: nextH });
                        }}
                      />
                    )}
                  </Group>
                );
              })}

            {draftCloud && (
              <Group
                x={Math.min(draftCloud.x1, draftCloud.x2)}
                y={Math.min(draftCloud.y1, draftCloud.y2)}
                listening={false}
              >
                <Path
                  data={buildRevisionCloudSvgPath(
                    Math.abs(draftCloud.x2 - draftCloud.x1),
                    Math.abs(draftCloud.y2 - draftCloud.y1)
                  )}
                  stroke="#dc2626"
                  strokeWidth={2.2}
                  dash={[6, 3]}
                  fill="rgba(220, 38, 38, 0.08)"
                />
              </Group>
            )}
            </Group>

            <Group
              name="textNotes"
              visible={viewSettings.showTextNotes !== false}
            >
            {(displayFloor.textNotes || []).map((note) => {
              const isSelected =
                !diffMode.enabled &&
                selectedEntity?.type === 'textNote' &&
                selectedEntity.id === note.id;
              const bgMode = note.background ?? 'none';
              const layout = measureTextNoteLayout(
                note.text || 'Skriv tekst...',
                note.fontSize,
                {
                  bold: note.bold,
                  background: bgMode,
                  maxBoxWidth: 420,
                }
              );
              const bgFill =
                bgMode === 'yellow'
                  ? '#fef9c3'
                  : bgMode === 'white'
                  ? 'rgba(255, 255, 255, 0.94)'
                  : 'rgba(255, 255, 255, 0.001)';
              const bgStroke = isSelected
                ? '#2563eb'
                : bgMode === 'yellow'
                ? '#eab308'
                : bgMode === 'white'
                ? '#cbd5e1'
                : undefined;

              return (
                <Group
                  key={note.id}
                  x={note.x}
                  y={note.y}
                  rotation={note.rotation || 0}
                  draggable={
                    !isReadOnly &&
                    activeTool === 'select' &&
                    !isSpaceDown &&
                    !multiSelectMode
                  }
                  onClick={(e) => {
                    if (diffMode.enabled || activeTool !== 'select' || multiSelectMode)
                      return;
                    e.cancelBubble = true;
                    setSelectedEntity({ type: 'textNote', id: note.id });
                  }}
                  onTap={(e) => {
                    if (diffMode.enabled || activeTool !== 'select' || multiSelectMode)
                      return;
                    e.cancelBubble = true;
                    setSelectedEntity({ type: 'textNote', id: note.id });
                  }}
                  onDragEnd={(e) => {
                    updateTextNote(note.id, {
                      x: Math.round(e.target.x()),
                      y: Math.round(e.target.y()),
                    });
                  }}
                >
                  <Rect
                    width={layout.width}
                    height={layout.height}
                    cornerRadius={bgMode === 'none' ? 3 : 6}
                    fill={bgFill}
                    stroke={bgStroke}
                    strokeWidth={isSelected ? 2 : 1.2}
                    dash={isSelected ? [5, 3] : undefined}
                    perfectDrawEnabled={false}
                  />
                  <Text
                    text={layout.lines.join('\n')}
                    x={layout.padX}
                    y={layout.padY}
                    width={layout.width - layout.padX * 2}
                    fontSize={note.fontSize}
                    lineHeight={1.32}
                    fontStyle={note.bold ? 'bold' : 'normal'}
                    fontFamily="sans-serif"
                    fill={resolveTextNoteDisplayColor(note.color, bgMode, isDarkCanvas)}
                    wrap="none"
                  />
                </Group>
              );
            })}
            </Group>

            <Group name="titleBlock">
            {viewSettings.showTitleBlock && (
              <TitleBlockNode
                settings={project.settings}
                activeRevision={displayRevision}
                activeFloor={displayFloor}
                allRevisions={project.revisions}
                position={displayFloor.titleBlockPosition}
                snapPosition={(rawPos) =>
                  snapTitleBlockInsideIfNearFrame(
                    rawPos,
                    printFrameMetrics,
                    approvedRevisionCount
                  )
                }
                onDragEnd={(pos) => updateTitleBlockPosition(pos)}
              />
            )}
            {viewSettings.showSymbolLegend && (
              <SymbolLegendNode
                floor={displayFloor}
                customSymbols={project.customSymbols}
                position={
                  displayFloor.symbolLegendPosition || {
                    x: Math.round(printFrameMetrics.innerX + 10),
                    y: Math.round(printFrameMetrics.innerY + 10),
                  }
                }
                onDragEnd={(pos) => updateSymbolLegendPosition(pos)}
              />
            )}
            </Group>
          </Layer>

          {/* COMPOSITE LAYER 3: Redigeringshåndtak, Smarte hjelpelinjer & Utskriftsramme */}
          <Layer name="overlayLayer" listening={!isPanOnly}>
            <Group name="roomHandles">
            {selectedEntity?.type === 'room' &&
              !isReadOnly &&
              !isArchitectureLocked &&
              activeTool === 'select' &&
              viewSettings.showRooms !== false &&
              (() => {
                const room = (displayFloor.rooms || []).find(
                  (r) => r.id === selectedEntity.id
                );
                if (!room) return null;
                const pts =
                  roomVertexDrag?.roomId === room.id
                    ? roomVertexDrag.points
                    : getRoomPolygonPoints(room);
                const n = Math.floor(pts.length / 2);
                const inv = 1 / Math.max(0.25, stageScale);
                const vRadius = Math.max(6, Math.min(11, 7.5 * inv));
                const plusRadius = Math.max(5.5, Math.min(9.5, 6.5 * inv));
                const snapRad = Math.round(snapDistancePx * 0.65);

                return (
                  <Group>
                    {/* '+' Midpoint handles to insert new corners on any edge (create L-shapes / alcoves!) */}
                    {Array.from({ length: n }).map((_, i) => {
                      const j = (i + 1) % n;
                      const x1 = pts[i * 2];
                      const y1 = pts[i * 2 + 1];
                      const x2 = pts[j * 2];
                      const y2 = pts[j * 2 + 1];
                      if (Math.hypot(x2 - x1, y2 - y1) < 36) return null;
                      const mx = Math.round((x1 + x2) / 2);
                      const my = Math.round((y1 + y2) / 2);

                      return (
                        <Group
                          key={`rm-mid-${room.id}-${i}`}
                          x={mx}
                          y={my}
                          onMouseDown={(e) => {
                            e.cancelBubble = true;
                          }}
                          onTouchStart={(e) => {
                            e.cancelBubble = true;
                          }}
                          onClick={(e) => {
                            e.cancelBubble = true;
                            const nextPts = [
                              ...pts.slice(0, (i + 1) * 2),
                              mx,
                              my,
                              ...pts.slice((i + 1) * 2),
                            ];
                            updateRoom(
                              room.id,
                              { ...computePointsBounds(nextPts), points: nextPts },
                              false
                            );
                          }}
                          onTap={(e) => {
                            e.cancelBubble = true;
                            const nextPts = [
                              ...pts.slice(0, (i + 1) * 2),
                              mx,
                              my,
                              ...pts.slice((i + 1) * 2),
                            ];
                            updateRoom(
                              room.id,
                              { ...computePointsBounds(nextPts), points: nextPts },
                              false
                            );
                          }}
                        >
                          <Circle
                            radius={plusRadius}
                            fill="#10b981"
                            stroke="#ffffff"
                            strokeWidth={1.8 * inv}
                            hitStrokeWidth={12 * inv}
                          />
                          <Text
                            text="+"
                            x={-plusRadius}
                            y={-plusRadius * 0.72}
                            width={plusRadius * 2}
                            align="center"
                            fontSize={11 * inv}
                            fontStyle="bold"
                            fill="#ffffff"
                            listening={false}
                          />
                        </Group>
                      );
                    })}

                    {/* Draggable vertex handles for every corner (double-click removes corner if > 3) */}
                    {Array.from({ length: n }).map((_, i) => {
                      const vx = pts[i * 2];
                      const vy = pts[i * 2 + 1];
                      return (
                        <Circle
                          key={`rm-v-${room.id}-${i}`}
                          x={vx}
                          y={vy}
                          radius={vRadius}
                          fill="#ffffff"
                          stroke="#2563eb"
                          strokeWidth={2.4 * inv}
                          hitStrokeWidth={16 * inv}
                          shadowColor="rgba(37,99,235,0.35)"
                          shadowBlur={6 * inv}
                          draggable
                          onMouseDown={(e) => {
                            e.cancelBubble = true;
                          }}
                          onTouchStart={(e) => {
                            e.cancelBubble = true;
                          }}
                          onDblClick={(e) => {
                            e.cancelBubble = true;
                            if (n <= 3) return;
                            const nextPts = [
                              ...pts.slice(0, i * 2),
                              ...pts.slice(i * 2 + 2),
                            ];
                            updateRoom(
                              room.id,
                              { ...computePointsBounds(nextPts), points: nextPts },
                              false
                            );
                          }}
                          onDragMove={(e) => {
                            e.cancelBubble = true;
                            const snapped = snapStartPoint(
                              e.target.x(),
                              e.target.y(),
                              activeFloor.walls,
                              5,
                              snapRad
                            );
                            e.target.x(snapped.x);
                            e.target.y(snapped.y);
                            const nextPts = [...pts];
                            nextPts[i * 2] = snapped.x;
                            nextPts[i * 2 + 1] = snapped.y;
                            setRoomVertexDrag({ roomId: room.id, points: nextPts });
                          }}
                          onDragEnd={(e) => {
                            e.cancelBubble = true;
                            const snapped = snapStartPoint(
                              e.target.x(),
                              e.target.y(),
                              activeFloor.walls,
                              5,
                              snapRad
                            );
                            const nextPts = [...pts];
                            nextPts[i * 2] = snapped.x;
                            nextPts[i * 2 + 1] = snapped.y;
                            setRoomVertexDrag(null);
                            updateRoom(
                              room.id,
                              { ...computePointsBounds(nextPts), points: nextPts },
                              false
                            );
                          }}
                        />
                      );
                    })}
                  </Group>
                );
              })()}

            {/* Live Polygon Room Draft Preview */}
            {activeTool === 'room' &&
              roomDrawMode === 'polygon' &&
              draftRoomPoly.length > 0 &&
              (() => {
                const inv = 1 / Math.max(0.25, stageScale);
                const flat = draftRoomPoly.flatMap((p) => [p.x, p.y]);
                const lastPt = draftRoomPoly[draftRoomPoly.length - 1];
                const previewEnd = hoverWorld
                  ? snapWallPoint(
                      lastPt.x,
                      lastPt.y,
                      hoverWorld.x,
                      hoverWorld.y,
                      activeFloor.walls,
                      Math.round(snapDistancePx * 0.7)
                    )
                  : null;
                const liveFlat = previewEnd
                  ? [...flat, previewEnd.x, previewEnd.y]
                  : flat;

                return (
                  <Group listening={false}>
                    {draftRoomPoly.length >= 2 && (
                      <Line
                        points={liveFlat}
                        closed={draftRoomPoly.length >= 3}
                        fill="rgba(16, 185, 129, 0.14)"
                        stroke="#059669"
                        strokeWidth={2.2 * inv}
                        dash={[7 * inv, 4 * inv]}
                        lineJoin="round"
                      />
                    )}
                    {draftRoomPoly.length === 1 && previewEnd && (
                      <Line
                        points={[lastPt.x, lastPt.y, previewEnd.x, previewEnd.y]}
                        stroke="#059669"
                        strokeWidth={2.2 * inv}
                        dash={[7 * inv, 4 * inv]}
                      />
                    )}
                    {draftRoomPoly.map((pt, idx) => (
                      <Circle
                        key={`poly-pt-${idx}`}
                        x={pt.x}
                        y={pt.y}
                        radius={(idx === 0 ? 7.5 : 5) * inv}
                        fill={idx === 0 ? '#10b981' : '#ffffff'}
                        stroke="#047857"
                        strokeWidth={2 * inv}
                      />
                    ))}
                  </Group>
                );
              })()}
            </Group>

            {/* Smarte hjelpelinjer, målebånd & marquee-ramme (skjules automatisk ved PDF-eksport) */}
            <Group name="smartGuides" listening={false}>
            {/* Live Smart Guides (symbol alignment, room centerlines & equal-spacing brackets) */}
            {(() => {
              const activeGuides =
                dragSmartGuides ||
                hoverSymbolGhost?.guides ||
                (pendingTouch?.kind === 'symbol'
                  ? runSmartGuides(pendingTouch.x, pendingTouch.y, false)
                  : null);
              if (
                !activeGuides ||
                (activeGuides.lines.length === 0 && activeGuides.spacings.length === 0)
              ) {
                return null;
              }
              const inv = 1 / Math.max(0.3, stageScale);
              return (
                <Group>
                  {activeGuides.lines.map((line, idx) => {
                    const color = line.kind === 'room-center' ? '#059669' : '#0891b2';
                    const pts =
                      line.orientation === 'vertical'
                        ? [line.coord, line.start, line.coord, line.end]
                        : [line.start, line.coord, line.end, line.coord];
                    const midX =
                      line.orientation === 'vertical'
                        ? line.coord
                        : (line.start + line.end) / 2;
                    const midY =
                      line.orientation === 'vertical'
                        ? (line.start + line.end) / 2
                        : line.coord;

                    return (
                      <Group key={`sg-line-${idx}`}>
                        <Line
                          points={pts}
                          stroke={color}
                          strokeWidth={1.6 * inv}
                          dash={[6 * inv, 4 * inv]}
                        />
                        {line.label && (
                          <Group x={midX + 6 * inv} y={midY - 11 * inv}>
                            <Rect
                              width={56 * inv}
                              height={16 * inv}
                              cornerRadius={4 * inv}
                              fill="#059669"
                            />
                            <Text
                              text={line.label}
                              x={0}
                              y={3 * inv}
                              width={56 * inv}
                              align="center"
                              fontSize={9.5 * inv}
                              fontStyle="bold"
                              fill="#ffffff"
                            />
                          </Group>
                        )}
                      </Group>
                    );
                  })}

                  {/* Equal-spacing measurement brackets with live meter labels */}
                  {activeGuides.spacings.map((seg, idx) => {
                    const offset = 26 * inv;
                    const isHoriz = seg.axis === 'horizontal';
                    const ax1 = isHoriz ? seg.x1 : seg.x1 + offset;
                    const ay1 = isHoriz ? seg.y1 - offset : seg.y1;
                    const ax2 = isHoriz ? seg.x2 : seg.x2 + offset;
                    const ay2 = isHoriz ? seg.y2 - offset : seg.y2;
                    const midX = (ax1 + ax2) / 2;
                    const midY = (ay1 + ay2) / 2;
                    const tick = 5 * inv;
                    const pillW = 46 * inv;
                    const pillH = 16 * inv;

                    return (
                      <Group key={`sg-space-${idx}`}>
                        <Line
                          points={[ax1, ay1, ax2, ay2]}
                          stroke="#7c3aed"
                          strokeWidth={1.6 * inv}
                        />
                        {isHoriz ? (
                          <>
                            <Line
                              points={[ax1, ay1 - tick, ax1, ay1 + tick]}
                              stroke="#7c3aed"
                              strokeWidth={1.6 * inv}
                            />
                            <Line
                              points={[ax2, ay2 - tick, ax2, ay2 + tick]}
                              stroke="#7c3aed"
                              strokeWidth={1.6 * inv}
                            />
                          </>
                        ) : (
                          <>
                            <Line
                              points={[ax1 - tick, ay1, ax1 + tick, ay1]}
                              stroke="#7c3aed"
                              strokeWidth={1.6 * inv}
                            />
                            <Line
                              points={[ax2 - tick, ay2, ax2 + tick, ay2]}
                              stroke="#7c3aed"
                              strokeWidth={1.6 * inv}
                            />
                          </>
                        )}
                        <Rect
                          x={midX - pillW / 2}
                          y={midY - pillH / 2}
                          width={pillW}
                          height={pillH}
                          cornerRadius={4 * inv}
                          fill="#7c3aed"
                        />
                        <Text
                          text={seg.label}
                          x={midX - pillW / 2}
                          y={midY - pillH / 2 + 3 * inv}
                          width={pillW}
                          align="center"
                          fontSize={9.5 * inv}
                          fontStyle="bold"
                          fill="#ffffff"
                        />
                      </Group>
                    );
                  })}
                </Group>
              );
            })()}

            {/* Multi-select group bounding frame */}
            {!diffMode.enabled &&
              selectedSymbolsList.length >= 2 &&
              (() => {
                const inv = 1 / Math.max(0.3, stageScale);
                const dx = multiDragState?.dx || 0;
                const dy = multiDragState?.dy || 0;
                const xs = selectedSymbolsList.map((s) => s.x + dx);
                const ys = selectedSymbolsList.map((s) => s.y + dy);
                const pad = 26;
                const minX = Math.min(...xs) - pad;
                const maxX = Math.max(...xs) + pad;
                const minY = Math.min(...ys) - pad;
                const maxY = Math.max(...ys) + pad;
                return (
                  <Rect
                    x={minX}
                    y={minY}
                    width={Math.max(20, maxX - minX)}
                    height={Math.max(20, maxY - minY)}
                    cornerRadius={6 * inv}
                    stroke="#4f46e5"
                    strokeWidth={1.6 * inv}
                    dash={[6 * inv, 4 * inv]}
                    fill="rgba(79, 70, 229, 0.04)"
                  />
                );
              })()}

            {/* Live Distance Measurement Tool Overlay (hidden automatically during PDF export) */}
            {measureLine &&
              (() => {
                const inv = 1 / Math.max(0.3, stageScale);
                const dx = measureLine.x2 - measureLine.x1;
                const dy = measureLine.y2 - measureLine.y1;
                const distPx = Math.hypot(dx, dy);
                const distM = distPx / pixelsPerMeter;
                const distMm = Math.round(distM * 1000);
                const midX = (measureLine.x1 + measureLine.x2) / 2;
                const midY = (measureLine.y1 + measureLine.y2) / 2;
                const angleRad = Math.atan2(dy, dx);
                const perpX = -Math.sin(angleRad) * 7 * inv;
                const perpY = Math.cos(angleRad) * 7 * inv;
                const labelText =
                  distPx >= 2
                    ? `${distM.toFixed(2).replace('.', ',')} m (${distMm} mm)`
                    : 'Klikk punkt B';
                const pillW = Math.max(106, labelText.length * 6.5 + 16) * inv;
                const pillH = 20 * inv;
                return (
                  <Group>
                    <Line
                      points={[
                        measureLine.x1,
                        measureLine.y1,
                        measureLine.x2,
                        measureLine.y2,
                      ]}
                      stroke="#ea580c"
                      strokeWidth={2 * inv}
                      dash={measureLine.phase === 'done' ? undefined : [6 * inv, 4 * inv]}
                    />
                    {distPx >= 4 && (
                      <>
                        <Line
                          points={[
                            measureLine.x1 - perpX,
                            measureLine.y1 - perpY,
                            measureLine.x1 + perpX,
                            measureLine.y1 + perpY,
                          ]}
                          stroke="#ea580c"
                          strokeWidth={1.8 * inv}
                        />
                        <Line
                          points={[
                            measureLine.x2 - perpX,
                            measureLine.y2 - perpY,
                            measureLine.x2 + perpX,
                            measureLine.y2 + perpY,
                          ]}
                          stroke="#ea580c"
                          strokeWidth={1.8 * inv}
                        />
                      </>
                    )}
                    <Circle
                      x={measureLine.x1}
                      y={measureLine.y1}
                      radius={4.5 * inv}
                      fill="#ffffff"
                      stroke="#ea580c"
                      strokeWidth={2 * inv}
                    />
                    {distPx >= 2 && (
                      <Circle
                        x={measureLine.x2}
                        y={measureLine.y2}
                        radius={4.5 * inv}
                        fill="#ea580c"
                        stroke="#ffffff"
                        strokeWidth={1.5 * inv}
                      />
                    )}
                    <Group x={midX - pillW / 2} y={midY - pillH - 8 * inv}>
                      <Rect
                        width={pillW}
                        height={pillH}
                        cornerRadius={5 * inv}
                        fill="#ea580c"
                        shadowColor="rgba(0,0,0,0.22)"
                        shadowBlur={6 * inv}
                      />
                      <Text
                        text={labelText}
                        x={0}
                        y={4 * inv}
                        width={pillW}
                        align="center"
                        fontSize={10.5 * inv}
                        fontStyle="bold"
                        fill="#ffffff"
                      />
                    </Group>
                  </Group>
                );
              })()}

            {/* Live Marquee selection box (Shift+drag or Velg flere drag) */}
            {draftMarquee &&
              (() => {
                const inv = 1 / Math.max(0.3, stageScale);
                const x = Math.min(draftMarquee.x1, draftMarquee.x2);
                const y = Math.min(draftMarquee.y1, draftMarquee.y2);
                const w = Math.abs(draftMarquee.x2 - draftMarquee.x1);
                const h = Math.abs(draftMarquee.y2 - draftMarquee.y1);
                return (
                  <Rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    stroke="#4f46e5"
                    strokeWidth={1.8 * inv}
                    dash={[5 * inv, 3 * inv]}
                    fill="rgba(79, 70, 229, 0.12)"
                  />
                );
              })()}
            </Group>

            {/* Utskriftsramme (A0–A4 forhåndsvisning, skjules automatisk ved PDF-eksport) */}
            <PrintFrameLayer
              visible={viewSettings.showPrintFrame}
              listening={!isPanOnly}
              frame={printFrameMetrics}
              fits={printFrameCheck.fits}
              suggestedPaperSize={printFrameCheck.suggestedPaperSize}
              suggestedScale={printFrameCheck.suggestedScale}
              stageScale={stageScale}
              onDragEnd={(pos) => setPrintFramePosition(pos)}
            />
          </Layer>
        </Stage>
      )}

      {/* Interactive Room Tool Controls Pill (Rektangel vs Flerkant / L-form) */}
      {activeTool === 'room' && !isReadOnly && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 bg-white/88 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3.5 py-2 text-xs max-w-[95%]">
          <span className="font-bold text-slate-900 flex items-center gap-1.5">
            <LayoutGrid className="w-4 h-4 text-blue-600" />
            Rom:
          </span>

          <div className="flex items-center bg-slate-100/90 rounded-lg p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setRoomDrawMode('polygon');
                setDraftRoom(null);
              }}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                roomDrawMode === 'polygon'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Flerkant / L-form
            </button>
            <button
              type="button"
              onClick={() => {
                setRoomDrawMode('rect');
                setDraftRoomPoly([]);
              }}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                roomDrawMode === 'rect'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rektangel
            </button>
          </div>

          {roomDrawMode === 'polygon' ? (
            <>
              <span className="text-slate-600 hidden sm:inline">
                {draftRoomPoly.length === 0
                  ? 'Klikk hjørne for hjørne langs rommets vegger.'
                  : draftRoomPoly.length < 3
                  ? `${draftRoomPoly.length} hjørner satt – legg til minst ${
                      3 - draftRoomPoly.length
                    } til.`
                  : `${draftRoomPoly.length} hjørner – klikk startpunktet (grønt) eller Fullfør.`}
              </span>
              {draftRoomPoly.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftRoomPoly((prev) => prev.slice(0, -1))}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold"
                >
                  Angre hjørne
                </button>
              )}
              {draftRoomPoly.length >= 3 && (
                <button
                  type="button"
                  onClick={() => {
                    const flatPts = draftRoomPoly.flatMap((p) => [p.x, p.y]);
                    const bounds = computePointsBounds(flatPts);
                    const nextIdx = (activeFloor.rooms || []).length + 1;
                    const color = ROOM_COLORS[(nextIdx - 1) % ROOM_COLORS.length];
                    setDraftRoomPoly([]);
                    addRoom(
                      {
                        name: `Rom ${nextIdx}`,
                        description: '',
                        color,
                        ...bounds,
                        points: flatPts,
                      },
                      true
                    );
                    setActiveTool('select');
                    onNotify?.(
                      `Opprettet «Rom ${nextIdx}» (${draftRoomPoly.length} hjørner) og koblet punkter inne i rommet.`
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm"
                >
                  ✓ Fullfør rom
                </button>
              )}
            </>
          ) : (
            <span className="text-slate-600 hidden sm:inline">
              Klikk og dra for å tegne rektangulært rom (kan gjøres om til L-form etterpå med «+»).
            </span>
          )}
        </div>
      )}

      {/* Multi-select & Alignment / Distribution Floating Bar (PC & Mobile) */}
      {!diffMode.enabled &&
        !isReadOnly &&
        (selectedSymbolsList.length >= 2 || multiSelectMode) && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-1 sm:gap-1.5 bg-white/88 backdrop-blur-md border border-blue-300/90 shadow-lg rounded-2xl px-2.5 py-2 text-xs max-w-[96%]">
            <span className="font-bold text-slate-900 flex items-center gap-1 px-1">
              <BoxSelect className="w-4 h-4 text-blue-600" />
              {selectedSymbolsList.length >= 2
                ? `${selectedSymbolsList.length} valgt`
                : `Velg flere (${selectedSymbolsList.length})`}
            </span>

            {selectedSymbolsList.length < 2 ? (
              <span className="text-slate-600 text-[11px] px-1">
                Klikk/trykk på symboler eller dra en boks rundt dem
              </span>
            ) : (
              <>
                {sameTypeSelectionInfo?.canExpand && (
                  <>
                    <div className="w-px h-5 bg-slate-200 mx-0.5 hidden sm:block" />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSymbolIds(sameTypeSelectionInfo.matchingIds);
                        onNotify?.(
                          `Merket alle ${sameTypeSelectionInfo.totalCount} stk «${sameTypeSelectionInfo.label}» på etasjen.`
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-sm transition"
                      title={`Merk alle ${sameTypeSelectionInfo.totalCount} stk «${sameTypeSelectionInfo.label}» på denne etasjen (nyttig for å bytte El-nr, kurs eller høyde samlet)`}
                    >
                      <BoxSelect className="w-3.5 h-3.5" />
                      <span>Merk alle ({sameTypeSelectionInfo.totalCount})</span>
                    </button>
                  </>
                )}

                <div className="w-px h-5 bg-slate-200 mx-0.5 hidden sm:block" />

                {/* Align Horizontal (same Y) & Vertical (same X) */}
                <button
                  type="button"
                  onClick={() => {
                    const n = alignSelectedSymbols('centerY');
                    if (n > 0) onNotify?.(`Justerte ${n} symboler på vannrett linje.`);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-blue-50/80 hover:bg-blue-100 text-blue-900 font-semibold border border-blue-200/90 transition"
                  title="Juster på vannrett linje (samme Y-høyde)"
                >
                  <AlignCenterHorizontal className="w-3.5 h-3.5 text-blue-600" />
                  <span>Linje ↔</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const n = alignSelectedSymbols('centerX');
                    if (n > 0) onNotify?.(`Justerte ${n} symboler på loddrett linje.`);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-blue-50/80 hover:bg-blue-100 text-blue-900 font-semibold border border-blue-200/90 transition"
                  title="Juster på loddrett linje (samme X-posisjon)"
                >
                  <AlignCenterVertical className="w-3.5 h-3.5 text-blue-600" />
                  <span>Linje ↕</span>
                </button>

                {/* Equal c/c Distribution (enabled for >= 3 symbols) */}
                <button
                  type="button"
                  disabled={selectedSymbolsList.length < 3}
                  onClick={() => {
                    const res = distributeSelectedSymbols('horizontal');
                    if (res) {
                      onNotify?.(
                        `Fordelte ${res.count} symboler vannrett (${formatMetersShort(
                          res.spacingPx,
                          pixelsPerMeter
                        )} c/c).`
                      );
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg font-semibold border transition ${
                    selectedSymbolsList.length >= 3
                      ? 'bg-white hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300'
                      : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                  }`}
                  title={
                    selectedSymbolsList.length >= 3
                      ? 'Fordel med eksakt lik avstand vannrett mellom ytterpunktene'
                      : 'Velg minst 3 symboler for å fordele jevnt'
                  }
                >
                  <AlignHorizontalDistributeCenter className="w-3.5 h-3.5 text-blue-600" />
                  <span>Fordel ↔</span>
                </button>

                <button
                  type="button"
                  disabled={selectedSymbolsList.length < 3}
                  onClick={() => {
                    const res = distributeSelectedSymbols('vertical');
                    if (res) {
                      onNotify?.(
                        `Fordelte ${res.count} symboler loddrett (${formatMetersShort(
                          res.spacingPx,
                          pixelsPerMeter
                        )} c/c).`
                      );
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg font-semibold border transition ${
                    selectedSymbolsList.length >= 3
                      ? 'bg-white hover:bg-blue-50 text-slate-800 border-slate-200 hover:border-blue-300'
                      : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                  }`}
                  title={
                    selectedSymbolsList.length >= 3
                      ? 'Fordel med eksakt lik avstand loddrett mellom ytterpunktene'
                      : 'Velg minst 3 symboler for å fordele jevnt'
                  }
                >
                  <AlignVerticalDistributeCenter className="w-3.5 h-3.5 text-blue-600" />
                  <span>Fordel ↕</span>
                </button>

                {/* Electrician Room Symmetry (½ c/c from wall, 1 c/c between points!) */}
                {commonSelectedRoom && (
                  <>
                    <div className="w-px h-5 bg-slate-200 mx-0.5 hidden sm:block" />
                    <button
                      type="button"
                      onClick={() => {
                        const res = distributeSelectedSymbolsInRoom('horizontal');
                        if (res) {
                          onNotify?.(
                            `Symmetrisk i «${res.roomName}» vannrett: ${formatMetersShort(
                              res.edgePx,
                              pixelsPerMeter
                            )} fra vegg, ${formatMetersShort(
                              res.spacingPx,
                              pixelsPerMeter
                            )} c/c.`
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold transition"
                      title={`Fordel symmetrisk i «${commonSelectedRoom.name}» vannrett (½ c/c fra vegg, 1 c/c mellom punkt)`}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-300" />
                      <span>Rom ↔</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = distributeSelectedSymbolsInRoom('vertical');
                        if (res) {
                          onNotify?.(
                            `Symmetrisk i «${res.roomName}» loddrett: ${formatMetersShort(
                              res.edgePx,
                              pixelsPerMeter
                            )} fra vegg, ${formatMetersShort(
                              res.spacingPx,
                              pixelsPerMeter
                            )} c/c.`
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold transition"
                      title={`Fordel symmetrisk i «${commonSelectedRoom.name}» loddrett (½ c/c fra vegg, 1 c/c mellom punkt)`}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-300" />
                      <span>Rom ↕</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const removed = deleteSelectedSymbols();
                    if (removed > 0) {
                      onNotify?.(
                        `Slettet ${removed} merkede symboler (Ctrl+Z for å angre).`
                      );
                    }
                  }}
                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition"
                  title="Slett alle merkede symboler (Delete)"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => clearMultiSelection()}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
              title="Avslutt flervalg (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

      {/* Generic Box Code Preset Pill (when placing open or concealed generic-box symbols) */}
      {activeTool === 'symbol' &&
        isGenericBoxSymbol(activeSymbolTypeId) &&
        !isReadOnly && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1.5 bg-white/88 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3 py-2 text-xs text-slate-900 max-w-[95%]">
            <span className="font-bold">
              {activeSymbolTypeId === 'generic-box-concealed'
                ? 'Firkantsymbol (skjult):'
                : 'Firkantsymbol:'}
            </span>
            <button
              type="button"
              onClick={() => setActiveGenericLetter('')}
              className={`px-2 py-1 rounded-lg border font-semibold transition ${
                !activeGenericLetter
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
              title="Plasser et nytt, tomt firkantsymbol med ny kode"
            >
              + Ny kode
            </button>
            {genericCodePresets.map((preset) => {
              const isActivePreset = activeGenericLetter === preset.code;
              return (
                <button
                  key={preset.code}
                  type="button"
                  onClick={() => setActiveGenericLetter(preset.code)}
                  className={`px-2 py-1 rounded-lg border font-semibold transition flex items-center gap-1 ${
                    isActivePreset
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                  title={
                    preset.label
                      ? `Plasser ny «${preset.code}» – arver «${preset.label}» og all felles info`
                      : `Plasser ny «${preset.code}» – arver felles info`
                  }
                >
                  <span className="font-mono font-bold">[{preset.code}]</span>
                  {preset.label && (
                    <span className="max-w-[110px] truncate">{preset.label}</span>
                  )}
                  <span className="opacity-70 text-[10px]">({preset.count})</span>
                </button>
              );
            })}
          </div>
        )}

      {/* Text Tool Hint Pill */}
      {activeTool === 'text' && !isReadOnly && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-white/88 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3.5 py-2 text-xs text-slate-800 max-w-[94%]">
          <Type className="w-4 h-4 text-blue-600 shrink-0" />
          <span className="font-semibold">
            Klikk eller trykk på tegningen der du vil legge inn et tekstnotat.
          </span>
        </div>
      )}

      {/* Interactive Wall Tool Controls Pill (thickness + click-click / arrow + exact length & angle CAD input) */}
      {activeTool === 'wall' && !isReadOnly && (() => {
        const currentWallMm = Math.max(
          20,
          Math.round((lastWallThickness / pixelsPerMeter) * 1000 / 10) * 10
        );
        const isPlacingEnd = Boolean(draftWall && draftWall.phase === 'placing-end');
        const activeAngle =
          draftWall?.lockedAngleDeg !== null && draftWall?.lockedAngleDeg !== undefined
            ? draftWall.lockedAngleDeg
            : draftWall?.angleDeg ?? 0;

        const handlePickDirection = (deg: number) => {
          if (!draftWall) return;
          setWallAngleInput(String(deg));
          setDraftWall(applyWallAngleAndLength(draftWall, deg, wallLengthInput));
        };

        const handleApplyCadForm = (e: React.FormEvent) => {
          e.preventDefault();
          if (!draftWall) return;
          const parsedAng =
            wallAngleInput.trim() !== '' && Number.isFinite(Number(wallAngleInput))
              ? Number(wallAngleInput)
              : activeAngle;
          const prepared =
            wallLengthInput.trim() !== ''
              ? applyWallAngleAndLength(draftWall, parsedAng, wallLengthInput)
              : draftWall;
          if (!commitDraftWall(prepared, { chain: true })) {
            onNotify?.('Oppgi lengde (f.eks. 5) eller klikk sluttpunktet på tegningen.');
          }
        };

        return (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 bg-white/90 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3 py-2 text-xs max-w-[96%]">
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              <span className="font-bold text-slate-900">Vegg:</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={40}
                  max={600}
                  step={10}
                  value={currentWallMm}
                  onChange={(e) => {
                    const mm = Number(e.target.value);
                    if (!Number.isFinite(mm) || mm < 20) return;
                    const px = Math.max(
                      3,
                      Math.min(40, Math.round((mm / 1000) * pixelsPerMeter))
                    );
                    setLastWallThickness(px);
                  }}
                  className="w-14 px-1.5 py-1 text-xs font-bold text-right border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  title="Veggtykkelse i millimeter (huskes fra forrige vegg)"
                />
                <span className="text-slate-500 font-medium">mm</span>
              </div>
              <div className="flex items-center gap-1">
                {[100, 150, 200, 250].map((mm) => {
                  const isPreset = Math.abs(currentWallMm - mm) <= 6;
                  return (
                    <button
                      key={mm}
                      type="button"
                      onClick={() =>
                        setLastWallThickness(
                          Math.max(3, Math.min(40, Math.round((mm / 1000) * pixelsPerMeter)))
                        )
                      }
                      className={`px-1.5 sm:px-2 py-1 rounded-lg border font-semibold transition ${
                        isPreset
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {mm}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setWallChainMode((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border font-semibold transition ${
                  wallChainMode
                    ? 'bg-blue-50 text-blue-700 border-blue-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
                title="Kjede vegger – fortsett neste vegg automatisk fra sluttpunktet ved klikk"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Kjede</span>
              </button>
              {!isPlacingEnd && (
                <span className="text-slate-500 hidden md:inline">
                  Klikk startpunkt (eller dra) – deretter klikk sluttpunkt eller bruk piltast + lengde
                </span>
              )}
            </div>

            {isPlacingEnd && draftWall && (
              <form
                onSubmit={handleApplyCadForm}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    e.nativeEvent.stopImmediatePropagation();
                    setDraftWall(null);
                    setWallLengthInput('');
                    setWallAngleInput('');
                  }
                }}
                className="flex flex-wrap items-center justify-center gap-1.5 pt-1.5 border-t border-slate-200/80 w-full"
              >
                {/* Retningsknapper (← ↑ ↓ →) – fungerer på både PC og mobil */}
                <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                  {[
                    { deg: 180, label: 'Venstre (←)', icon: <ArrowLeft className="w-3.5 h-3.5" /> },
                    { deg: 270, label: 'Opp (↑)', icon: <ArrowUp className="w-3.5 h-3.5" /> },
                    { deg: 90, label: 'Ned (↓)', icon: <ArrowDown className="w-3.5 h-3.5" /> },
                    { deg: 0, label: 'Høyre (→)', icon: <ArrowRight className="w-3.5 h-3.5" /> },
                  ].map((dir) => {
                    const active = draftWall.lockedAngleDeg === dir.deg;
                    return (
                      <button
                        key={dir.deg}
                        type="button"
                        onClick={() => handlePickDirection(dir.deg)}
                        className={`p-1 rounded-md transition ${
                          active
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                        title={dir.label}
                      >
                        {dir.icon}
                      </button>
                    );
                  })}
                </div>

                {/* Eksakt lengde (m / cm / mm) */}
                <div className="flex items-center gap-1">
                  <span className="text-slate-500 font-medium hidden sm:inline">Lengde:</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={wallLengthInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWallLengthInput(val);
                      const meters = parseWallLengthMeters(val);
                      if (meters !== null) {
                        const ang =
                          wallAngleInput.trim() !== '' && Number.isFinite(Number(wallAngleInput))
                            ? Number(wallAngleInput)
                            : activeAngle;
                        setDraftWall(applyWallAngleAndLength(draftWall, ang, val));
                      }
                    }}
                    placeholder="f.eks. 5"
                    className="w-16 sm:w-20 px-2 py-1 text-xs font-bold border border-blue-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    title="Skriv lengde i meter (f.eks. 5, 4,2, 250cm eller 1200mm) og trykk Enter"
                  />
                  <span className="text-slate-500 font-medium">m</span>
                </div>

                {/* Valgfri vinkel (°) */}
                <div className="flex items-center gap-1">
                  <span className="text-slate-500 font-medium hidden sm:inline">Vinkel:</span>
                  <input
                    type="number"
                    step={5}
                    value={wallAngleInput !== '' ? wallAngleInput : Math.round(activeAngle)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setWallAngleInput(raw);
                      const num = Number(raw);
                      if (raw.trim() !== '' && Number.isFinite(num)) {
                        setDraftWall(applyWallAngleAndLength(draftWall, num, wallLengthInput));
                      }
                    }}
                    className="w-14 px-1.5 py-1 text-xs font-bold text-right border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    title="Vinkel i grader (0°=høyre, 90°=ned, 180°=venstre, 270°=opp, eller f.eks. 45°/30°)"
                  />
                  <span className="text-slate-500 font-medium">°</span>
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs transition"
                  title="Plasser vegg og fortsett fra sluttpunkt (Enter)"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Plasser</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftWall(null);
                    setWallLengthInput('');
                    setWallAngleInput('');
                  }}
                  className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-semibold transition"
                  title="Avslutt veggtegning (Esc)"
                >
                  Avslutt
                </button>
              </form>
            )}
          </div>
        );
      })()}

      {/* Interactive Door Tool Controls Pill (Dør m/slag vs Kun åpning uten dør) */}
      {activeTool === 'door' && !isReadOnly && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 bg-white/88 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3.5 py-2 text-xs max-w-[95%]">
          <span className="font-bold text-slate-900">Åpning:</span>
          <div className="flex items-center bg-slate-100/90 rounded-lg p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setDoorNoDoorDefault(false)}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                !doorNoDoorDefault
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dør m/slag
            </button>
            <button
              type="button"
              onClick={() => setDoorNoDoorDefault(true)}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                doorNoDoorDefault
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Kun åpning (uten dør)
            </button>
          </div>
          <span className="text-slate-500 hidden md:inline">
            Klikk på en vegg for å plassere (snappes automatisk)
          </span>
        </div>
      )}

      {/* Interactive Distance Measurement Controls Pill (Mål avstand, U) */}
      {activeTool === 'measure' && (() => {
        const dxPx = measureLine ? measureLine.x2 - measureLine.x1 : 0;
        const dyPx = measureLine ? measureLine.y2 - measureLine.y1 : 0;
        const distPx = Math.hypot(dxPx, dyPx);
        const distM = distPx / pixelsPerMeter;
        const distMm = Math.round(distM * 1000);
        const dxM = Math.abs(dxPx) / pixelsPerMeter;
        const dyM = Math.abs(dyPx) / pixelsPerMeter;
        const deg =
          distPx >= 2
            ? Math.round(
                (((Math.atan2(dyPx, dxPx) * 180) / Math.PI) % 360 + 360) % 360
              )
            : 0;
        return (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 bg-white/90 backdrop-blur-md border border-orange-300/90 shadow-lg rounded-2xl px-3.5 py-2 text-xs max-w-[95%]">
            <span className="font-bold text-orange-700 flex items-center gap-1.5">
              <MoveHorizontal className="w-4 h-4 text-orange-600" />
              Mål avstand:
            </span>
            {measureLine && distPx >= 2 ? (
              <>
                <span className="font-extrabold text-slate-900 tabular-nums">
                  {distM.toFixed(2).replace('.', ',')} m ({distMm} mm)
                </span>
                <span className="text-slate-500 hidden sm:inline tabular-nums">
                  ΔX: {dxM.toFixed(2).replace('.', ',')} m · ΔY:{' '}
                  {dyM.toFixed(2).replace('.', ',')} m · {deg}°
                </span>
                <button
                  type="button"
                  onClick={() => setMeasureLine(null)}
                  className="px-2 py-1 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-800 font-semibold transition"
                >
                  Nullstill
                </button>
              </>
            ) : (
              <span className="text-slate-600">
                {measureLine?.phase === 'awaiting-second'
                  ? 'Klikk eller trykk på sluttpunktet for å måle avstanden.'
                  : 'Dra mellom to punkter (eller klikk punkt A og B) for å måle i meter og mm.'}
              </span>
            )}
          </div>
        );
      })()}

      {/* Print Frame Interactive Controls Pill (when Print Frame is visible!) */}
      {viewSettings.showPrintFrame &&
        selectedSymbolsList.length < 2 &&
        !multiSelectMode &&
        activeTool !== 'wall' &&
        activeTool !== 'door' &&
        activeTool !== 'measure' &&
        activeTool !== 'room' &&
        activeTool !== 'text' &&
        activeTool !== 'connection' &&
        activeTool !== 'circuitPointer' &&
        activeTool !== 'riser' &&
        activeTool !== 'revisionCloud' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 bg-white/88 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3 py-2 text-xs max-w-[96%]">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <Frame className="w-4 h-4 text-blue-600" />
              Utskriftsramme:
            </span>

            <select
              value={printSettings.paperSize}
              onChange={(e) =>
                updatePrintSettings({ paperSize: e.target.value as PaperSize })
              }
              className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-800 text-xs"
              title="Velg arkstørrelse (A4–A0)"
            >
              {PAPER_SIZE_ORDER.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                updatePrintSettings({
                  orientation:
                    printSettings.orientation === 'landscape' ? 'portrait' : 'landscape',
                })
              }
              className="px-2 py-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700"
              title="Bytt mellom liggende og stående ark"
            >
              {printSettings.orientation === 'landscape' ? 'Liggende' : 'Stående'}
            </button>

            <select
              value={
                STANDARD_SCALES.includes(printSettings.scaleDenominator)
                  ? String(printSettings.scaleDenominator)
                  : 'custom'
              }
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) {
                  updatePrintSettings({ scaleDenominator: v });
                }
              }}
              className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-800 text-xs"
              title="Velg målestokk"
            >
              {STANDARD_SCALES.map((s) => (
                <option key={s} value={s}>
                  {formatScaleLabel(s)}
                </option>
              ))}
              {!STANDARD_SCALES.includes(printSettings.scaleDenominator) && (
                <option value="custom">
                  {formatScaleLabel(printSettings.scaleDenominator)}
                </option>
              )}
            </select>

            <button
              type="button"
              onClick={() => {
                updatePrintSettings({ scaleDenominator: printFrameCheck.suggestedScale });
                centerPrintFrameOnFloor();
                onNotify?.(
                  `Målestokk tilpasset til ${formatScaleLabel(
                    printFrameCheck.suggestedScale
                  )} på ${printSettings.paperSize}.`
                );
              }}
              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 font-semibold border border-slate-200 transition"
              title="Velg beste standard målestokk for dette arket og sentrer rammen"
            >
              Auto-skala
            </button>

            <button
              type="button"
              onClick={() => centerPrintFrameOnFloor()}
              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold border border-slate-200 transition"
              title="Sentrer utskriftsrammen på bygget"
            >
              Sentrer
            </button>

            {viewSettings.showTitleBlock && (
              <button
                type="button"
                onClick={() => snapTitleBlockToPrintFrame()}
                className="hidden sm:inline-flex px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold border border-slate-200 transition"
                title="Plasser tittelfeltet nede til venstre og symbollisten til venstre i utskriftsområdet"
              >
                Tittelfelt &amp; liste → venstre
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                updateViewSettings({ showSymbolLegend: !viewSettings.showSymbolLegend })
              }
              className={`px-2 py-1 rounded-lg font-semibold border transition ${
                viewSettings.showSymbolLegend
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
              }`}
              title="Vis eller skjul flyttbar symbolliste (tegnforklaring) på tegningen"
            >
              Symbolliste
            </button>

            {onOpenPdfExportModal && (
              <button
                type="button"
                onClick={onOpenPdfExportModal}
                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1 shadow-sm transition"
              >
                <FileDown className="w-3.5 h-3.5" />
                PDF
              </button>
            )}

            <button
              type="button"
              onClick={() => updateViewSettings({ showPrintFrame: false })}
              className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              title="Skjul utskriftsramme"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

      {/* Interactive Connection Tool Controls Pill */}
      {activeTool === 'connection' && !isReadOnly && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 bg-white/88 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3 py-2 text-xs max-w-[94%]">
          <span className="font-bold text-slate-900 flex items-center gap-1.5">
            <Spline className="w-4 h-4 text-blue-600" />
            Forbindelse:
          </span>

          <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setConnectionInstallationType('concealed')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                connectionDefaults.installationType === 'concealed'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Skjult
            </button>
            <button
              type="button"
              onClick={() => setConnectionInstallationType('surface')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                connectionDefaults.installationType === 'surface'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Åpent
            </button>
          </div>

          <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setConnectionRoutingStyle('curved')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                connectionDefaults.routingStyle === 'curved'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bøyd
            </button>
            <button
              type="button"
              onClick={() => setConnectionRoutingStyle('orthogonal')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                connectionDefaults.routingStyle === 'orthogonal'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rett (90°)
            </button>
          </div>

          <span className="text-slate-600 hidden sm:inline">
            {connectionStartSymbolId
              ? 'Klikk på komponent, kurspeker eller stigepunkt'
              : 'Klikk på komponent, kurspeker eller stigepunkt'}
          </span>
        </div>
      )}

      {/* Interactive Kurspeker Tool Controls Pill */}
      {activeTool === 'circuitPointer' && !isReadOnly && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 bg-white/88 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3.5 py-2 text-xs max-w-[94%]">
          <span className="font-bold text-slate-900 flex items-center gap-1.5">
            <ArrowUpRight className="w-4 h-4 text-blue-600" />
            Kurspeker:
          </span>
          <div className="flex items-center gap-1.5">
            <label className="text-slate-600 font-medium">Kursnr:</label>
            <input
              type="text"
              value={defaultPointerCircuit}
              onChange={(e) => setDefaultPointerCircuit(e.target.value)}
              placeholder="K1"
              className="w-16 px-2 py-1 text-xs font-bold border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <span className="text-slate-600 hidden sm:inline">
            Klikk for standard pil mot nærmeste sikringsskap, eller dra for manuell retning.
          </span>
        </div>
      )}

      {/* Interactive Riser Tool Controls Pill (Før opp / Før ned mellom etasjer) */}
      {activeTool === 'riser' && !isReadOnly && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 bg-white/88 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3.5 py-2 text-xs max-w-[94%]">
          <span className="font-bold text-slate-900 flex items-center gap-1.5">
            <ArrowUpDown className="w-4 h-4 text-blue-600" />
            Etasjeføring:
          </span>

          <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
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
                onClick={() => setRiserDefaults({ direction: opt.id })}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  riserDefaults.direction === opt.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={riserDefaults.autoCreateMirror}
              onChange={(e) => setRiserDefaults({ autoCreateMirror: e.target.checked })}
              className="w-3.5 h-3.5 rounded accent-blue-600"
            />
            <span>Opprett speilet punkt i neste etasje</span>
          </label>
        </div>
      )}

      {/* Interactive Revision Cloud Tool Pill */}
      {activeTool === 'revisionCloud' && !isReadOnly && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 bg-white/88 backdrop-blur-md border border-slate-200/90 shadow-lg rounded-2xl px-3.5 py-2 text-xs max-w-[94%]">
          <span className="font-bold text-slate-900 flex items-center gap-1.5">
            <Cloud className="w-4 h-4 text-red-600" />
            Revisjonssky:
          </span>
          <span className="text-slate-600">
            Dra rundt et endret område, eller bruk automatisk forslag:
          </span>
          {previousApprovedRevision ? (
            <button
              type="button"
              onClick={handleGenerateSuggestedClouds}
              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold flex items-center gap-1 shadow-sm transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Foreslå skyer ({suggestedCloudCount})
            </button>
          ) : (
            <span className="text-[11px] text-slate-400 italic">
              (Lås en revisjon først for automatiske forslag)
            </span>
          )}
        </div>
      )}

      {/* Top contextual status / instruction pill */}
      {toolHint &&
        !viewSettings.showPrintFrame &&
        activeTool !== 'wall' &&
        activeTool !== 'door' &&
        activeTool !== 'measure' &&
        activeTool !== 'room' &&
        activeTool !== 'text' &&
        !(activeTool === 'symbol' && isGenericBoxSymbol(activeSymbolTypeId)) &&
        activeTool !== 'connection' &&
        activeTool !== 'circuitPointer' &&
        activeTool !== 'riser' &&
        activeTool !== 'revisionCloud' && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 max-w-[92%] px-3">
            <div
              className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium shadow-md border backdrop-blur-sm text-center ${
                toolHint.tone === 'amber'
                  ? 'bg-amber-50/95 text-amber-900 border-amber-300'
                  : toolHint.tone === 'emerald'
                  ? 'bg-emerald-50/95 text-emerald-900 border-emerald-300'
                  : toolHint.tone === 'teal'
                  ? 'bg-teal-50/95 text-teal-900 border-teal-300'
                  : toolHint.tone === 'purple'
                  ? 'bg-purple-50/95 text-purple-900 border-purple-300'
                  : toolHint.tone === 'indigo'
                  ? 'bg-indigo-50/95 text-indigo-900 border-indigo-300'
                  : 'bg-blue-50/95 text-blue-900 border-blue-300'
              }`}
            >
              {toolHint.text}
            </div>
          </div>
        )}

      {/* Background quick controls (fixed on mobile so iOS Safari matches bottom nav; absolute on desktop) */}
      {displayFloor.background?.dataUrl && !diffMode.enabled && (
        <div className="fixed md:absolute safe-floating-above-zoom left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-4 z-20 md:z-10 flex items-center gap-1.5 sm:gap-2 bg-white/65 backdrop-blur-md border border-slate-300/60 ring-1 ring-white/60 shadow-lg rounded-2xl px-2.5 py-1.5 text-xs">
          <button
            type="button"
            onClick={() =>
              updateViewSettings({
                showBackground: viewSettings.showBackground === false,
              })
            }
            className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-lg font-semibold transition shrink-0 ${
              viewSettings.showBackground === false
                ? 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
            title={
              viewSettings.showBackground === false
                ? 'Bakgrunnsunderlag er skjult – klikk for å vise det igjen'
                : 'Klikk for å skjule bakgrunnsunderlaget (PDF/innredning)'
            }
          >
            {viewSettings.showBackground === false ? (
              <EyeOff className="w-3.5 h-3.5" />
            ) : (
              <Eye className="w-3.5 h-3.5" />
            )}
            <span className="hidden md:inline text-[11px]">
              {viewSettings.showBackground === false ? 'Skjult' : 'Bakgrunn'}
            </span>
          </button>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            disabled={isReadOnly}
            value={displayFloor.background.opacity}
            onChange={(e) => updateBackground({ opacity: parseFloat(e.target.value) })}
            className="w-12 sm:w-16 accent-blue-600 cursor-pointer"
            title="Gjennomsiktighet på bakgrunnstegning"
          />
          <div className="hidden sm:flex items-center gap-1 border-l border-slate-200 pl-2">
            <span className="text-[11px] text-slate-500">PDF:</span>
            <input
              type="number"
              min={10}
              max={500}
              step={2}
              disabled={isReadOnly}
              value={Math.round(
                (displayFloor.background.width /
                  (displayFloor.background.baseWidth || displayFloor.background.width || 1)) *
                  100
              )}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 10) setBackgroundScalePercent(v);
              }}
              className="w-12 px-1 py-0.5 text-[11px] font-bold text-center border border-slate-300 rounded bg-white"
              title="Skaler bakgrunns-PDF i prosent"
            />
            <span className="text-[11px] text-slate-400">%</span>
          </div>
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setActiveTool('scale')}
              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 font-semibold flex items-center gap-1 transition"
              title="Skaler PDF-underlag etter kjent mål i meter (M)"
            >
              <Ruler className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Skaler</span>
            </button>
          )}
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() =>
              updateBackground({ locked: !displayFloor.background?.locked })
            }
            className={`p-1 rounded transition ${
              displayFloor.background.locked
                ? 'bg-slate-100 text-slate-700'
                : 'bg-blue-50 text-blue-700'
            }`}
            title={
              displayFloor.background.locked
                ? 'Bakgrunn låst (klikk for å låse opp flytting)'
                : 'Bakgrunn ulåst (kan dras i Velg-modus)'
            }
          >
            {displayFloor.background.locked ? (
              <Lock className="w-3.5 h-3.5" />
            ) : (
              <Unlock className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      )}

      {/* Mobile Touch Preview Confirm Bar (positioned above the zoom bar on mobile so neither overlaps!) */}
      {pendingTouch && !isReadOnly && (
        <div className="fixed safe-floating-confirm left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 bg-white/80 backdrop-blur-md border-2 border-emerald-500 shadow-2xl rounded-2xl px-2.5 py-2">
          <button
            type="button"
            onClick={confirmPendingTouchPlacement}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-bold shadow-sm flex items-center gap-1.5"
          >
            <span>✓ Plasser</span>
          </button>
          {pendingTouch.kind !== 'riser' && (
            <button
              type="button"
              onClick={() =>
                setPendingTouch((prev) =>
                  prev ? { ...prev, rotation: (prev.rotation + 90) % 360 } : null
                )
              }
              className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 active:bg-slate-200 text-slate-800 text-xs font-bold"
              title="Roter 90° før plassering"
            >
              ↻ 90°
            </button>
          )}
          <button
            type="button"
            onClick={() => setPendingTouch(null)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white active:bg-slate-100 text-slate-600 text-xs font-bold"
            title="Avbryt plassering"
          >
            Avbryt
          </button>
        </div>
      )}

      {/* Bottom-left (desktop) / bottom-centered (mobile, fixed so iOS Safari always stays clear above nav!) */}
      <div className="fixed md:absolute safe-floating-above-nav left-1/2 -translate-x-1/2 md:left-4 md:translate-x-0 z-20 md:z-10 flex items-center gap-1 bg-white/65 backdrop-blur-md border border-slate-300/60 ring-1 ring-white/60 shadow-lg rounded-2xl p-1">
        <button
          type="button"
          onClick={() => zoomByFactor(1 / 1.2)}
          className="p-1.5 rounded-lg hover:bg-slate-900/5 text-slate-700"
          title="Zoom ut (-)"
        >
          <Minus className="w-4 h-4" />
        </button>
        <span
          ref={zoomBadgeRef}
          className="text-xs font-semibold text-slate-700 w-10 text-center tabular-nums"
        >
          {Math.round(stageScale * 100)}%
        </span>
        <button
          type="button"
          onClick={() => zoomByFactor(1.2)}
          className="p-1.5 rounded-lg hover:bg-slate-900/5 text-slate-700"
          title="Zoom inn (+)"
        >
          <Plus className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-slate-300/70 mx-0.5" />
        <button
          type="button"
          onClick={fitToView}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900/5 hover:bg-blue-50/80 text-slate-800 hover:text-blue-700 text-xs font-semibold transition"
          title="Tilpass zoom – vis hele bygget (0)"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Tilpass</span>
        </button>
        {!isReadOnly && !diffMode.enabled && (
          <>
            <div className="hidden md:block w-px h-4 bg-slate-200 mx-0.5" />
            <button
              type="button"
              onClick={() => setMultiSelectMode(!multiSelectMode)}
              className={`hidden md:flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold transition ${
                multiSelectMode || selectedSymbolsList.length >= 2
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-700'
              }`}
              title="Velg flere symboler for å justere på linje eller fordele symmetrisk (A · eller Shift+klikk/dra)"
            >
              <BoxSelect className="w-3.5 h-3.5" />
              <span>
                {selectedSymbolsList.length >= 2
                  ? `${selectedSymbolsList.length} valgt`
                  : 'Velg flere'}
              </span>
            </button>
          </>
        )}
        {activeTool !== 'select' && (
          <button
            type="button"
            onClick={() => setActiveTool('select')}
            className="p-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 ml-0.5"
            title="Tilbake til Velg-verktøy (Esc)"
          >
            <Crosshair className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
