import React from 'react';
import { Circle, Group, Image as KonvaImage, Line, Rect, Text } from 'react-konva';
import type Konva from 'konva';
import { DiffChangeKind, PlacedSymbol, SymbolDefinition, ViewSettings } from '../../types/project';
import { isGenericBoxSymbol } from '../../data/symbols';
import { useCachedImage } from '../../hooks/useCachedImage';

interface SymbolNodeProps {
  symbol: PlacedSymbol;
  definition?: SymbolDefinition;
  viewSettings: ViewSettings;
  pixelsPerMeter: number;
  projectSymbolScale?: number;
  isSelected: boolean;
  isMultiSelected?: boolean;
  isConnectionSource?: boolean;
  heatingCableBadge?: string;
  isReadOnly: boolean;
  canDrag: boolean;
  quickCheckMode: boolean;
  darkCanvas?: boolean;
  diffKind?: DiffChangeKind;
  onSelect: (symbol: PlacedSymbol, shiftKey?: boolean) => void;
  onDragStart?: (symbol: PlacedSymbol) => void;
  onDragMove?: (symbol: PlacedSymbol, x: number, y: number, node: Konva.Node) => void;
  onDragEnd: (symbol: PlacedSymbol, x: number, y: number) => void;
}

const SYMBOL_BASE_SIZE = 38;

export function getSymbolVisualCenterOffset(
  symbol: PlacedSymbol,
  definition: SymbolDefinition | undefined,
  pixelsPerMeter: number,
  projectSymbolScale = 1
): { dx: number; dy: number; radius: number } {
  const scale =
    symbol.symbolTypeId === 'distribution-board'
      ? symbol.scale || 1
      : (symbol.scale || 1) * projectSymbolScale;
  const rad = (symbol.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  if (symbol.symbolTypeId === 'distribution-board') {
    const dims = symbol.metadata.dimensionsMm ||
      definition?.defaultDimensionsMm || { widthMm: 600, depthMm: 220, heightMm: 1000 };
    const w = Math.max(24, (dims.widthMm / 1000) * pixelsPerMeter * scale);
    const d = Math.max(12, (dims.depthMm / 1000) * pixelsPerMeter * scale);
    // Board extends from y=-d to y=0, centered at x=0 => local center (0, -d/2)
    const lx = 0;
    const ly = -d / 2;
    return {
      dx: lx * cos - ly * sin,
      dy: lx * sin + ly * cos,
      radius: Math.max(w, d) / 2,
    };
  }

  const size = SYMBOL_BASE_SIZE * scale;
  const ax = (definition?.anchorRatio?.x ?? 0.5) * size;
  const ay = (definition?.anchorRatio?.y ?? 0.5) * size;
  const lx = size / 2 - ax;
  const ly = size / 2 - ay;

  return {
    dx: lx * cos - ly * sin,
    dy: lx * sin + ly * cos,
    radius: size / 2,
  };
}

const SymbolNodeInner: React.FC<SymbolNodeProps> = ({
  symbol,
  definition,
  viewSettings,
  pixelsPerMeter,
  projectSymbolScale = 1,
  isSelected,
  isMultiSelected,
  isConnectionSource,
  heatingCableBadge,
  isReadOnly,
  canDrag,
  quickCheckMode,
  darkCanvas = false,
  diffKind,
  onSelect,
  onDragStart,
  onDragMove,
  onDragEnd,
}) => {
  const image = useCachedImage(definition?.dataUrl, darkCanvas);
  const fgStroke = darkCanvas ? '#f1f5f9' : '#0f172a';
  const shapeFill = darkCanvas ? '#1e293b' : '#ffffff';
  const dotStroke = darkCanvas ? '#141b26' : '#ffffff';
  const isBoard = symbol.symbolTypeId === 'distribution-board';
  const scale = isBoard
    ? symbol.scale || 1
    : (symbol.scale || 1) * projectSymbolScale;
  const size = SYMBOL_BASE_SIZE * scale;

  const isGenericBox = isGenericBoxSymbol(symbol.symbolTypeId);
  const isGenericBoxConcealed = symbol.symbolTypeId === 'generic-box-concealed';
  const genericLetter = (symbol.metadata.customLetter || '').trim().slice(0, 3).toUpperCase() || '?';
  const boardDims = isBoard
    ? symbol.metadata.dimensionsMm ||
      definition?.defaultDimensionsMm || { widthMm: 600, depthMm: 220, heightMm: 1000 }
    : null;
  const boardW = boardDims
    ? Math.max(24, (boardDims.widthMm / 1000) * pixelsPerMeter * scale)
    : 0;
  const boardD = boardDims
    ? Math.max(12, (boardDims.depthMm / 1000) * pixelsPerMeter * scale)
    : 0;

  const ax = (definition?.anchorRatio?.x ?? 0.5) * size;
  const ay = (definition?.anchorRatio?.y ?? 0.5) * size;

  const { dx: vcx, dy: vcy, radius: vRadius } = getSymbolVisualCenterOffset(
    symbol,
    definition,
    pixelsPerMeter,
    projectSymbolScale
  );

  const activeStepId = viewSettings.activeProgressStepId;
  const isStepDone = activeStepId
    ? Boolean(symbol.checklist[activeStepId]?.completed)
    : false;

  const inspectionColor =
    symbol.inspection.status === 'pass'
      ? '#16a34a'
      : symbol.inspection.status === 'fail'
      ? '#dc2626'
      : '#94a3b8';

  const diffRingColor =
    diffKind === 'added'
      ? '#16a34a'
      : diffKind === 'removed'
      ? '#dc2626'
      : diffKind === 'modified' || diffKind === 'moved'
      ? '#f97316'
      : null;

  const diffBadgeChar =
    diffKind === 'added'
      ? '+'
      : diffKind === 'removed'
      ? '−'
      : diffKind === 'modified' || diffKind === 'moved'
      ? '~'
      : null;

  const handleClick = (e: Konva.KonvaEventObject<MouseEvent | Event>) => {
    e.cancelBubble = true;
    const shiftKey =
      'shiftKey' in e.evt ? Boolean((e.evt as MouseEvent).shiftKey) : false;
    onSelect(symbol, shiftKey);
  };

  return (
    <Group
      x={symbol.x}
      y={symbol.y}
      draggable={canDrag && !isReadOnly && !quickCheckMode && diffKind !== 'removed'}
      onClick={handleClick}
      onTap={handleClick}
      onDragStart={() => {
        if (onDragStart) onDragStart(symbol);
      }}
      onDragMove={(e) => {
        if (onDragMove) {
          onDragMove(symbol, e.target.x(), e.target.y(), e.target);
        }
      }}
      onDragEnd={(e) => {
        onDragEnd(symbol, Math.round(e.target.x()), Math.round(e.target.y()));
      }}
      opacity={diffKind === 'removed' ? 0.55 : 1}
    >
      {/* Connection source highlight */}
      {isConnectionSource && (
        <Circle
          x={vcx}
          y={vcy}
          radius={vRadius + 9}
          stroke="#2563eb"
          strokeWidth={2.5}
          fill="rgba(37, 99, 235, 0.14)"
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {/* Diff highlight ring */}
      {diffRingColor && (
        <Circle
          x={vcx}
          y={vcy}
          radius={vRadius + 9}
          stroke={diffRingColor}
          strokeWidth={3}
          dash={diffKind === 'removed' ? [6, 4] : undefined}
          fill={
            diffKind === 'added'
              ? 'rgba(22, 163, 74, 0.14)'
              : diffKind === 'removed'
              ? 'rgba(220, 38, 38, 0.12)'
              : 'rgba(249, 115, 22, 0.14)'
          }
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {/* Progress mode ring */}
      {!diffRingColor && viewSettings.showProgress && activeStepId && (
        <Circle
          x={vcx}
          y={vcy}
          radius={vRadius + 7}
          stroke={isStepDone ? '#16a34a' : '#dc2626'}
          strokeWidth={3}
          fill={isStepDone ? 'rgba(34, 197, 94, 0.14)' : 'rgba(239, 68, 68, 0.12)'}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {/* Selection outline */}
      {(isSelected || isMultiSelected) && (
        <Group rotation={symbol.rotation} listening={false}>
          {isBoard ? (
            <Rect
              x={-boardW / 2 - 5}
              y={-boardD - 5}
              width={boardW + 10}
              height={boardD + 10}
              cornerRadius={5}
              stroke={isMultiSelected ? '#4f46e5' : '#2563eb'}
              strokeWidth={isMultiSelected ? 2.4 : 2}
              dash={isMultiSelected ? undefined : [5, 3]}
              fill={
                isMultiSelected
                  ? 'rgba(79, 70, 229, 0.14)'
                  : 'rgba(37, 99, 235, 0.08)'
              }
              perfectDrawEnabled={false}
            />
          ) : (
            <Rect
              x={-ax - 4}
              y={-ay - 4}
              width={size + 8}
              height={size + 8}
              cornerRadius={6}
              stroke={isMultiSelected ? '#4f46e5' : '#2563eb'}
              strokeWidth={isMultiSelected ? 2.4 : 2}
              dash={isMultiSelected ? undefined : [5, 3]}
              fill={
                isMultiSelected
                  ? 'rgba(79, 70, 229, 0.14)'
                  : 'rgba(37, 99, 235, 0.08)'
              }
              perfectDrawEnabled={false}
            />
          )}
        </Group>
      )}

      {/* Symbol graphic (pivoted cleanly around its wall-mount anchor point!) */}
      <Group rotation={symbol.rotation}>
        {isBoard ? (
          <Group>
            <Rect
              x={-boardW / 2}
              y={-boardD}
              width={boardW}
              height={boardD}
              fill={shapeFill}
              stroke={fgStroke}
              strokeWidth={1.6}
            />
            <Line
              points={[-boardW / 2, 0, boardW / 2, -boardD, boardW / 2, 0]}
              closed
              fill={fgStroke}
            />
          </Group>
        ) : isGenericBox ? (
          (() => {
            if (isGenericBoxConcealed) {
              const boxSize = Math.round(size * (38 / 64));
              const half = boxSize / 2;
              const boxRadius = Math.max(2.2, size * (5 / 64));
              const stemTop = -size * (10 / 64);
              const rectTop = stemTop - boxSize;
              const boxCenterY = rectTop + boxSize / 2;
              const fontSize =
                genericLetter.length <= 1
                  ? Math.round(boxSize * 0.62)
                  : genericLetter.length === 2
                  ? Math.round(boxSize * 0.48)
                  : Math.round(boxSize * 0.36);
              return (
                <Group>
                  {/* Veggboks-sirkel (ligger rett inne i veggen ved anker 0,0) */}
                  <Circle
                    x={0}
                    y={0}
                    radius={boxRadius}
                    fill={darkCanvas ? '#141b26' : '#ffffff'}
                    stroke={fgStroke}
                    strokeWidth={1.5}
                  />
                  <Line
                    points={[0, -boxRadius, 0, stemTop]}
                    stroke={fgStroke}
                    strokeWidth={1.5}
                  />
                  <Rect
                    x={-half}
                    y={rectTop}
                    width={boxSize}
                    height={boxSize}
                    fill={shapeFill}
                    stroke={fgStroke}
                    strokeWidth={1.6}
                  />
                  <Group x={0} y={boxCenterY} rotation={-symbol.rotation}>
                    <Text
                      text={genericLetter}
                      x={-half}
                      y={-fontSize / 2 - 0.5}
                      width={boxSize}
                      align="center"
                      fontSize={fontSize}
                      fontStyle="bold"
                      fill={fgStroke}
                    />
                  </Group>
                </Group>
              );
            }

            const boxSize = Math.round(size * 0.68);
            const half = boxSize / 2;
            const fontSize =
              genericLetter.length <= 1
                ? Math.round(boxSize * 0.62)
                : genericLetter.length === 2
                ? Math.round(boxSize * 0.48)
                : Math.round(boxSize * 0.36);
            return (
              <Group>
                <Rect
                  x={-half}
                  y={-half}
                  width={boxSize}
                  height={boxSize}
                  fill={shapeFill}
                  stroke={fgStroke}
                  strokeWidth={1.6}
                />
                <Group rotation={-symbol.rotation}>
                  <Text
                    text={genericLetter}
                    x={-half}
                    y={-fontSize / 2 - 0.5}
                    width={boxSize}
                    align="center"
                    fontSize={fontSize}
                    fontStyle="bold"
                    fill={fgStroke}
                  />
                </Group>
              </Group>
            );
          })()
        ) : (
          <>
            {/* Transparent hit area so line-art symbols are always easy to click/tap */}
            <Rect
              x={-ax}
              y={-ay}
              width={size}
              height={size}
              fill="rgba(255, 255, 255, 0.001)"
              perfectDrawEnabled={false}
            />
            {image ? (
              <KonvaImage
                image={image}
                x={-ax}
                y={-ay}
                width={size}
                height={size}
                listening={false}
                perfectDrawEnabled={false}
              />
            ) : (
              <Group x={-ax + size / 2} y={-ay + size / 2}>
                <Circle
                  radius={size / 2 - 2}
                  fill={shapeFill}
                  stroke={fgStroke}
                  strokeWidth={2}
                />
                <Text
                  text={definition?.shortLabel?.slice(0, 3) || 'EL'}
                  x={-size / 2}
                  y={-6}
                  width={size}
                  align="center"
                  fontSize={11}
                  fontStyle="bold"
                  fill={fgStroke}
                />
              </Group>
            )}
          </>
        )}
      </Group>

      {/* Diff badge */}
      {diffBadgeChar && diffRingColor && (
        <Group x={vcx + vRadius + 3} y={vcy - vRadius - 4} listening={false}>
          <Circle
            radius={9}
            fill={diffRingColor}
            stroke="#ffffff"
            strokeWidth={1.5}
            perfectDrawEnabled={false}
          />
          <Text
            text={diffBadgeChar}
            x={-9}
            y={-6}
            width={18}
            align="center"
            fontSize={12}
            fontStyle="bold"
            fill="#ffffff"
          />
        </Group>
      )}

      {/* Inspection status dot */}
      {viewSettings.showInspection && !diffBadgeChar && (
        <Circle
          x={vcx + vRadius + 1}
          y={vcy - vRadius + 1}
          radius={4.5}
          fill={inspectionColor}
          stroke={dotStroke}
          strokeWidth={1.5}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {/* Subtle photo documentation badge (shows count of attached photos) */}
      {(symbol.photos?.length || 0) > 0 && !diffBadgeChar && (
        <Group x={vcx - vRadius - 2} y={vcy - vRadius + 1} listening={false}>
          <Circle radius={6.5} fill="#0284c7" stroke={dotStroke} strokeWidth={1.4} />
          <Text
            text={String(symbol.photos!.length)}
            x={-6.5}
            y={-4.5}
            width={13}
            align="center"
            fontSize={8.5}
            fontStyle="bold"
            fill="#ffffff"
          />
        </Group>
      )}

      {/* Distribution board name label (e.g. "Hovedfordeling", "Inntaksskap") */}
      {isBoard && symbol.metadata.boardName?.trim() && (() => {
        const bText = symbol.metadata.boardName.trim();
        const pillW = Math.min(130, Math.max(58, bText.length * 6.2 + 12));
        return (
          <Group x={vcx - pillW / 2} y={vcy + vRadius + 3} listening={false}>
            <Rect
              width={pillW}
              height={15}
              cornerRadius={3}
              fill={darkCanvas ? 'rgba(30, 41, 59, 0.94)' : 'rgba(255, 255, 255, 0.94)'}
              stroke={darkCanvas ? '#64748b' : '#0f172a'}
              strokeWidth={1}
            />
            <Text
              text={bText}
              width={pillW}
              y={2.5}
              align="center"
              fontSize={9}
              fontStyle="bold"
              fill={darkCanvas ? '#f8fafc' : '#0f172a'}
              ellipsis
            />
          </Group>
        );
      })()}

      {/* Circuit label (placed to the left for upward-facing wall switches so stacked panels stay unobstructed) */}
      {viewSettings.showCircuit && symbol.metadata.circuit && !isBoard && (() => {
        const isUpwardWallSwitch =
          definition?.normalAngleDeg === 270 &&
          definition?.mountType !== 'board' &&
          (Math.round(symbol.rotation) % 360 === 0);
        const labelX = isUpwardWallSwitch ? vcx - vRadius - 42 : vcx - 22;
        const labelY = isUpwardWallSwitch ? vcy - 7 : vcy + vRadius + 3;
        return (
          <Group x={labelX} y={labelY} listening={false}>
            <Rect
              width={44}
              height={14}
              cornerRadius={4}
              fill={darkCanvas ? 'rgba(30, 41, 59, 0.94)' : 'rgba(15, 23, 42, 0.86)'}
              stroke={darkCanvas ? '#475569' : undefined}
              strokeWidth={darkCanvas ? 0.8 : 0}
              perfectDrawEnabled={false}
            />
            <Text
              text={symbol.metadata.circuit}
              width={44}
              y={2}
              align="center"
              fontSize={9.5}
              fontStyle="bold"
              fill="#ffffff"
              ellipsis
            />
          </Group>
        );
      })()}

      {/* Heating cable live CC & W/m² badge */}
      {heatingCableBadge && (
        <Group
          x={vcx - 62}
          y={
            vcy +
            vRadius +
            (viewSettings.showCircuit && symbol.metadata.circuit ? 19 : 3) +
            (viewSettings.showElNumber && symbol.metadata.elNumber ? 16 : 0)
          }
          listening={false}
        >
          <Rect
            width={124}
            height={15}
            cornerRadius={4}
            fill="rgba(255, 247, 237, 0.96)"
            stroke="#f97316"
            strokeWidth={1}
          />
          <Text
            text={heatingCableBadge}
            width={124}
            y={2.5}
            align="center"
            fontSize={8.5}
            fontStyle="bold"
            fill="#9a3412"
            ellipsis
          />
        </Group>
      )}

      {/* El-number label */}
      {viewSettings.showElNumber && symbol.metadata.elNumber && (
        <Group
          x={vcx - 32}
          y={
            vcy +
            vRadius +
            (viewSettings.showCircuit && symbol.metadata.circuit ? 19 : 3)
          }
          listening={false}
        >
          <Rect
            width={64}
            height={14}
            cornerRadius={3}
            fill={darkCanvas ? 'rgba(30, 41, 59, 0.94)' : 'rgba(255, 255, 255, 0.92)'}
            stroke={darkCanvas ? '#475569' : '#cbd5e1'}
            strokeWidth={1}
            perfectDrawEnabled={false}
          />
          <Text
            text={`El.${symbol.metadata.elNumber}`}
            width={64}
            y={2}
            align="center"
            fontSize={9}
            fill={darkCanvas ? '#e2e8f0' : '#334155'}
            ellipsis
          />
        </Group>
      )}

      {/* Change tag label */}
      {symbol.metadata.changeTag && (
        <Group x={vcx - 32} y={vcy - vRadius - 17} listening={false}>
          <Rect
            width={64}
            height={14}
            cornerRadius={3}
            fill="#fef3c7"
            stroke="#d97706"
            strokeWidth={1}
            perfectDrawEnabled={false}
          />
          <Text
            text={symbol.metadata.changeTag}
            width={64}
            y={2}
            align="center"
            fontSize={8.5}
            fontStyle="bold"
            fill="#92400e"
            ellipsis
          />
        </Group>
      )}
    </Group>
  );
};

export const SymbolNode = React.memo(SymbolNodeInner);
