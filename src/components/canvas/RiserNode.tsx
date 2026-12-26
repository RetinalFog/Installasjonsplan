import React from 'react';
import { Circle, Group, Line, Text } from 'react-konva';
import type Konva from 'konva';
import { RiserPoint } from '../../types/project';

interface RiserNodeProps {
  riser: RiserPoint;
  isSelected: boolean;
  isConnectionSource?: boolean;
  canDrag: boolean;
  darkCanvas?: boolean;
  onSelect: (riser: RiserPoint) => void;
  onDragEnd: (riser: RiserPoint, x: number, y: number) => void;
}

const UP_ARROW_POINTS = [
  0, -11,
  6.5, -2.5,
  2.6, -2.5,
  2.6, 10,
  -2.6, 10,
  -2.6, -2.5,
  -6.5, -2.5,
];
const DOWN_ARROW_POINTS = [
  0, 11,
  6.5, 2.5,
  2.6, 2.5,
  2.6, -10,
  -2.6, -10,
  -2.6, 2.5,
  -6.5, 2.5,
];
const BOTH_ARROW_POINTS = [
  0, -12,
  5.5, -5,
  2.2, -5,
  2.2, 5,
  5.5, 5,
  0, 12,
  -5.5, 5,
  -2.2, 5,
  -2.2, -5,
  -5.5, -5,
];

/**
 * Kompakt, hul pil for etasjeskille / stigepunkt (Før opp / Før ned / Opp & ned).
 * Hul (hvitfylt) pil med tydelig teal kontur gjør den liten i trange rom
 * og umiddelbart forskjellig fra fylte kurspekere.
 */
const RiserNodeInner: React.FC<RiserNodeProps> = ({
  riser,
  isSelected,
  isConnectionSource,
  canDrag,
  darkCanvas = false,
  onSelect,
  onDragEnd,
}) => {
  const accent = isSelected || isConnectionSource
    ? darkCanvas
      ? '#60a5fa'
      : '#2563eb'
    : darkCanvas
    ? '#2dd4bf'
    : '#0f766e';
  const innerFill = isSelected || isConnectionSource
    ? darkCanvas
      ? '#1e3a5f'
      : '#eff6ff'
    : darkCanvas
    ? '#141b26'
    : '#ffffff';
  const labelText = (riser.label || '').trim();

  const handleClick = (e: Konva.KonvaEventObject<MouseEvent | Event>) => {
    e.cancelBubble = true;
    onSelect(riser);
  };

  const arrowPoints =
    riser.direction === 'up'
      ? UP_ARROW_POINTS
      : riser.direction === 'down'
      ? DOWN_ARROW_POINTS
      : BOTH_ARROW_POINTS;

  return (
    <Group
      x={riser.x}
      y={riser.y}
      draggable={canDrag}
      onClick={handleClick}
      onTap={handleClick}
      onDragEnd={(e) => {
        onDragEnd(riser, Math.round(e.target.x()), Math.round(e.target.y()));
      }}
    >
      {/* Generous invisible hit circle so compact hollow arrow is always easy to tap/click */}
      <Circle radius={15} fill="rgba(0,0,0,0.001)" perfectDrawEnabled={false} />

      {/* Active connection source halo */}
      {isConnectionSource && (
        <Circle
          radius={14}
          stroke="#2563eb"
          strokeWidth={1.8}
          fill="rgba(37, 99, 235, 0.14)"
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {/* Selection ring */}
      {isSelected && (
        <Circle
          radius={13}
          stroke="#2563eb"
          strokeWidth={1.6}
          dash={[3.5, 2.5]}
          fill="rgba(37, 99, 235, 0.08)"
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {/* Compact hollow arrow (white interior, crisp teal/blue outline) */}
      <Line
        points={arrowPoints}
        closed
        fill={innerFill}
        stroke={accent}
        strokeWidth={1.7}
        lineJoin="miter"
        listening={false}
        perfectDrawEnabled={false}
        shadowForStrokeEnabled={false}
      />

      {/* Compact floating label right beside the hollow arrow (only when user entered a label) */}
      {labelText && (
        <Text
          text={labelText}
          x={8.5}
          y={-5}
          fontSize={9.5}
          fontStyle="bold"
          fill={accent}
          stroke={darkCanvas ? '#141b26' : '#ffffff'}
          strokeWidth={2.4}
          fillAfterStrokeEnabled
          listening={false}
          perfectDrawEnabled={false}
        />
      )}
    </Group>
  );
};

export const RiserNode = React.memo(RiserNodeInner);
