import React from 'react';
import { Circle, Group, Line, Text } from 'react-konva';
import type Konva from 'konva';
import { RiserPoint } from '../../types/project';

interface RiserNodeProps {
  riser: RiserPoint;
  isSelected: boolean;
  isConnectionSource?: boolean;
  canDrag: boolean;
  onSelect: () => void;
  onDragEnd: (x: number, y: number) => void;
}

/**
 * Kompakt, hul pil for etasjeskille / stigepunkt (Før opp / Før ned / Opp & ned).
 * Hul (hvitfylt) pil med tydelig teal kontur gjør den liten i trange rom
 * og umiddelbart forskjellig fra fylte kurspekere.
 */
export const RiserNode: React.FC<RiserNodeProps> = ({
  riser,
  isSelected,
  isConnectionSource,
  canDrag,
  onSelect,
  onDragEnd,
}) => {
  const accent = isSelected || isConnectionSource ? '#2563eb' : '#0f766e';
  const innerFill = isSelected || isConnectionSource ? '#eff6ff' : '#ffffff';
  const labelText = riser.label || 'S?';

  const handleClick = (e: Konva.KonvaEventObject<MouseEvent | Event>) => {
    e.cancelBubble = true;
    onSelect();
  };

  // Hollow polygon points for compact crisp arrows (centered on 0,0)
  const upArrowPoints = [
    0, -11,
    6.5, -2.5,
    2.6, -2.5,
    2.6, 10,
    -2.6, 10,
    -2.6, -2.5,
    -6.5, -2.5,
  ];
  const downArrowPoints = [
    0, 11,
    6.5, 2.5,
    2.6, 2.5,
    2.6, -10,
    -2.6, -10,
    -2.6, 2.5,
    -6.5, 2.5,
  ];
  const bothArrowPoints = [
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

  const arrowPoints =
    riser.direction === 'up'
      ? upArrowPoints
      : riser.direction === 'down'
      ? downArrowPoints
      : bothArrowPoints;

  return (
    <Group
      x={riser.x}
      y={riser.y}
      draggable={canDrag}
      onClick={handleClick}
      onTap={handleClick}
      onDragEnd={(e) => {
        onDragEnd(Math.round(e.target.x()), Math.round(e.target.y()));
      }}
    >
      {/* Generous invisible hit circle so compact hollow arrow is always easy to tap/click */}
      <Circle radius={15} fill="rgba(0,0,0,0.001)" />

      {/* Active connection source halo */}
      {isConnectionSource && (
        <Circle
          radius={14}
          stroke="#2563eb"
          strokeWidth={1.8}
          fill="rgba(37, 99, 235, 0.14)"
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
      />

      {/* Compact floating label right beside the hollow arrow */}
      <Text
        text={labelText}
        x={8.5}
        y={-5}
        fontSize={9.5}
        fontStyle="bold"
        fill={accent}
        stroke="#ffffff"
        strokeWidth={2.4}
        fillAfterStrokeEnabled
        listening={false}
      />
    </Group>
  );
};
