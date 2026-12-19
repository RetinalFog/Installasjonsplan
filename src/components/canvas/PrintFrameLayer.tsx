import React from 'react';
import { Group, Layer, Line, Rect, Text } from 'react-konva';
import { PaperSize } from '../../types/project';
import { formatScaleLabel, PrintFrameMetrics } from '../../utils/printUtils';

interface PrintFrameLayerProps {
  visible: boolean;
  listening?: boolean;
  frame: PrintFrameMetrics;
  fits: boolean;
  suggestedPaperSize: PaperSize | null;
  suggestedScale: number;
  stageScale: number;
  onDragEnd: (pos: { x: number; y: number }) => void;
}

export const PrintFrameLayer: React.FC<PrintFrameLayerProps> = ({
  visible,
  listening = true,
  frame,
  fits,
  suggestedPaperSize,
  suggestedScale,
  stageScale,
  onDragEnd,
}) => {
  if (!visible) {
    return <Layer name="printFrame" visible={false} listening={false} />;
  }

  const inv = 1 / Math.max(0.2, stageScale);
  const strokeMain = Math.max(1.5, 2.2 * inv);
  const strokeDash = Math.max(1, 1.2 * inv);
  const hitBand = Math.max(18, 22 * inv);
  const handleH = Math.max(24, 28 * inv);
  const fontSize = Math.max(10, 12 * inv);
  const cornerLen = Math.max(16, 22 * inv);

  const borderColor = fits ? '#2563eb' : '#ea580c';
  const fillBadge = fits ? '#1d4ed8' : '#c2410c';
  const orientText = frame.orientation === 'landscape' ? 'liggende' : 'stående';

  const statusSuffix = fits
    ? '✓ Alt innhold er på arket'
    : suggestedPaperSize && suggestedPaperSize !== frame.paperSize
    ? `⚠ Utenfor arket – prøv ${suggestedPaperSize} eller ${formatScaleLabel(suggestedScale)}`
    : `⚠ Utenfor arket – prøv ${formatScaleLabel(suggestedScale)} eller flytt rammen`;

  const headerText = `Utskriftsramme · ${frame.paperSize} ${orientText} · ${formatScaleLabel(
    frame.scaleDenominator
  )} (${frame.paperWidthM.toFixed(1)} × ${frame.paperHeightM.toFixed(1)} m)  |  ${statusSuffix}  (Dra her)`;

  const approxHeaderWidth = Math.min(
    Math.max(frame.outerWidthPx, 280 * inv),
    Math.max(320 * inv, headerText.length * fontSize * 0.56 + 24 * inv)
  );

  return (
    <Layer name="printFrame" visible={visible} listening={listening}>
      <Group
        x={frame.x}
        y={frame.y}
        draggable
        onDragEnd={(e) => {
          onDragEnd({
            x: Math.round(e.target.x()),
            y: Math.round(e.target.y()),
          });
        }}
      >
        {/* Subtle outer sheet tint border (interior is non-listening so user can still edit symbols inside!) */}
        <Rect
          x={0}
          y={0}
          width={frame.outerWidthPx}
          height={frame.outerHeightPx}
          stroke={borderColor}
          strokeWidth={strokeMain}
          listening={false}
        />

        {/* Printable inner margin boundary (dashed) */}
        {frame.marginPx > 1 && (
          <Rect
            x={frame.marginPx}
            y={frame.marginPx}
            width={frame.innerWidthPx}
            height={frame.innerHeightPx}
            stroke={borderColor}
            strokeWidth={strokeDash}
            dash={[8 * inv, 6 * inv]}
            opacity={0.75}
            listening={false}
          />
        )}

        {/* 4 Corner CAD crop brackets */}
        {/* Top-left */}
        <Line
          points={[0, cornerLen, 0, 0, cornerLen, 0]}
          stroke={borderColor}
          strokeWidth={strokeMain * 1.6}
          listening={false}
        />
        {/* Top-right */}
        <Line
          points={[
            frame.outerWidthPx - cornerLen,
            0,
            frame.outerWidthPx,
            0,
            frame.outerWidthPx,
            cornerLen,
          ]}
          stroke={borderColor}
          strokeWidth={strokeMain * 1.6}
          listening={false}
        />
        {/* Bottom-left */}
        <Line
          points={[
            0,
            frame.outerHeightPx - cornerLen,
            0,
            frame.outerHeightPx,
            cornerLen,
            frame.outerHeightPx,
          ]}
          stroke={borderColor}
          strokeWidth={strokeMain * 1.6}
          listening={false}
        />
        {/* Bottom-right */}
        <Line
          points={[
            frame.outerWidthPx - cornerLen,
            frame.outerHeightPx,
            frame.outerWidthPx,
            frame.outerHeightPx,
            frame.outerWidthPx,
            frame.outerHeightPx - cornerLen,
          ]}
          stroke={borderColor}
          strokeWidth={strokeMain * 1.6}
          listening={false}
        />

        {/* Draggable edge hit strips (so dragging any border of the sheet moves the print frame!) */}
        <Rect
          x={0}
          y={-hitBand / 2}
          width={frame.outerWidthPx}
          height={hitBand}
          fill="transparent"
        />
        <Rect
          x={0}
          y={frame.outerHeightPx - hitBand / 2}
          width={frame.outerWidthPx}
          height={hitBand}
          fill="transparent"
        />
        <Rect
          x={-hitBand / 2}
          y={0}
          width={hitBand}
          height={frame.outerHeightPx}
          fill="transparent"
        />
        <Rect
          x={frame.outerWidthPx - hitBand / 2}
          y={0}
          width={hitBand}
          height={frame.outerHeightPx}
          fill="transparent"
        />

        {/* Draggable top header tab */}
        <Rect
          x={0}
          y={-handleH - 2 * inv}
          width={approxHeaderWidth}
          height={handleH}
          cornerRadius={[6 * inv, 6 * inv, 0, 0]}
          fill={fillBadge}
          shadowColor="rgba(15,23,42,0.22)"
          shadowBlur={8 * inv}
        />
        <Text
          x={10 * inv}
          y={-handleH + (handleH - fontSize) / 2 - 1 * inv}
          text={headerText}
          fontSize={fontSize}
          fontStyle="bold"
          fill="#ffffff"
          listening={false}
        />
      </Group>
    </Layer>
  );
};
