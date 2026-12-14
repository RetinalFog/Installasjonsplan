import React from 'react';
import { Arrow, Circle, Group, Line, Rect, Text } from 'react-konva';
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

export const RiserNode: React.FC<RiserNodeProps> = ({
  riser,
  isSelected,
  isConnectionSource,
  canDrag,
  onSelect,
  onDragEnd,
}) => {
  const accent = isSelected || isConnectionSource ? '#2563eb' : '#0f766e';
  const bgFill = isSelected || isConnectionSource ? '#eff6ff' : '#f0fdfa';
  const dirArrow =
    riser.direction === 'up' ? '↑' : riser.direction === 'down' ? '↓' : '↕';
  const badgeText = `${dirArrow} ${riser.label || 'S?'}`;

  const handleClick = (e: Konva.KonvaEventObject<MouseEvent | Event>) => {
    e.cancelBubble = true;
    onSelect();
  };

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
      {/* Active connection source halo */}
      {isConnectionSource && (
        <Circle
          radius={19}
          stroke="#2563eb"
          strokeWidth={2.2}
          fill="rgba(37, 99, 235, 0.14)"
        />
      )}

      {/* Selection ring */}
      {isSelected && (
        <Circle
          radius={17}
          stroke="#2563eb"
          strokeWidth={2}
          dash={[4, 3]}
          fill="rgba(37, 99, 235, 0.08)"
        />
      )}

      {/* Main technical riser circle */}
      <Circle
        radius={12}
        fill={bgFill}
        stroke={accent}
        strokeWidth={2.2}
      />

      {/* Direction arrow graphic inside circle */}
      {riser.direction === 'up' && (
        <Arrow
          points={[0, 6, 0, -6]}
          stroke={accent}
          fill={accent}
          strokeWidth={2.2}
          pointerLength={5}
          pointerWidth={5}
        />
      )}
      {riser.direction === 'down' && (
        <Arrow
          points={[0, -6, 0, 6]}
          stroke={accent}
          fill={accent}
          strokeWidth={2.2}
          pointerLength={5}
          pointerWidth={5}
        />
      )}
      {riser.direction === 'both' && (
        <Group>
          <Line points={[0, -6, 0, 6]} stroke={accent} strokeWidth={2} />
          <Line points={[-3.5, -3, 0, -7, 3.5, -3]} stroke={accent} strokeWidth={1.8} />
          <Line points={[-3.5, 3, 0, 7, 3.5, 3]} stroke={accent} strokeWidth={1.8} />
        </Group>
      )}

      {/* Label pill below */}
      <Group x={-22} y={14}>
        <Rect
          width={44}
          height={15}
          cornerRadius={4}
          fill={isSelected || isConnectionSource ? '#dbeafe' : '#ffffff'}
          stroke={accent}
          strokeWidth={1.1}
        />
        <Text
          text={badgeText}
          width={44}
          y={2.5}
          align="center"
          fontSize={9}
          fontStyle="bold"
          fill={accent}
          ellipsis
        />
      </Group>
    </Group>
  );
};
