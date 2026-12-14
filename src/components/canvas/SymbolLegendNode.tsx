import React, { useMemo } from 'react';
import { Circle, Group, Image as KonvaImage, Line, Rect, Text } from 'react-konva';
import { CustomSymbol, FloorPlan, SymbolDefinition } from '../../types/project';
import {
  findSymbolDefinition,
  getGenericBoxDisplayInfo,
  isGenericBoxSymbol,
} from '../../data/symbols';
import { useCachedImage } from '../../hooks/useCachedImage';

interface SymbolLegendNodeProps {
  floor: FloorPlan;
  customSymbols: CustomSymbol[];
  position: { x: number; y: number };
  onDragEnd: (pos: { x: number; y: number }) => void;
}

const LEGEND_WIDTH = 340;
const ROW_HEIGHT = 24;

interface LegendRowProps {
  definition?: SymbolDefinition;
  symbolTypeId: string;
  customDisplayName?: string;
  customCode?: string;
  genericLetter?: string;
  count: number;
  y: number;
  index: number;
}

const LegendSymbolRow: React.FC<LegendRowProps> = ({
  definition,
  symbolTypeId,
  customDisplayName,
  customCode,
  genericLetter,
  count,
  y,
  index,
}) => {
  const image = useCachedImage(genericLetter ? undefined : definition?.dataUrl);
  const name = customDisplayName || definition?.name || symbolTypeId;
  const code = customCode ?? definition?.shortLabel ?? '';

  return (
    <Group y={y}>
      {index % 2 === 1 && (
        <Rect x={1} y={0} width={LEGEND_WIDTH - 2} height={ROW_HEIGHT} fill="#f8fafc" />
      )}
      {index > 0 && (
        <Line points={[0, 0, LEGEND_WIDTH, 0]} stroke="#e2e8f0" strokeWidth={0.8} />
      )}

      {/* Symbol icon thumbnail */}
      {genericLetter ? (
        symbolTypeId === 'generic-box-concealed' ? (
          <Group x={11} y={2}>
            <Rect
              x={1}
              y={0}
              width={14}
              height={14}
              fill="#ffffff"
              stroke="#0f172a"
              strokeWidth={1.5}
            />
            <Text
              text={genericLetter}
              x={1}
              y={genericLetter.length <= 1 ? 2.5 : genericLetter.length === 2 ? 3.5 : 4.2}
              width={14}
              align="center"
              fontSize={genericLetter.length <= 1 ? 9 : genericLetter.length === 2 ? 7 : 5.8}
              fontStyle="bold"
              fill="#0f172a"
            />
            <Line points={[8, 14, 8, 16]} stroke="#0f172a" strokeWidth={1.3} />
            <Circle
              x={8}
              y={18.2}
              radius={2.2}
              fill="#ffffff"
              stroke="#0f172a"
              strokeWidth={1.3}
            />
          </Group>
        ) : (
          <Group x={11} y={4}>
            <Rect
              width={16}
              height={16}
              fill="#ffffff"
              stroke="#0f172a"
              strokeWidth={1.6}
            />
            <Text
              text={genericLetter}
              x={0}
              y={genericLetter.length <= 1 ? 3 : genericLetter.length === 2 ? 4 : 5}
              width={16}
              align="center"
              fontSize={genericLetter.length <= 1 ? 10 : genericLetter.length === 2 ? 8 : 6.5}
              fontStyle="bold"
              fill="#0f172a"
            />
          </Group>
        )
      ) : image ? (
        <KonvaImage image={image} x={10} y={3} width={18} height={18} />
      ) : (
        <Circle
          x={19}
          y={12}
          radius={7}
          fill="#ffffff"
          stroke="#0f172a"
          strokeWidth={1.5}
        />
      )}

      {/* Symbol Name */}
      <Text
        text={name}
        x={35}
        y={6}
        width={205}
        fontSize={9.5}
        fontStyle="600"
        fill="#0f172a"
        ellipsis
      />

      {/* Code (e.g. S44017B) */}
      {code && (
        <Text
          text={code}
          x={242}
          y={7}
          width={48}
          align="right"
          fontSize={8.5}
          fill="#64748b"
          ellipsis
        />
      )}

      {/* Count (traditional technical table column) */}
      <Text
        text={`${count} stk`}
        x={LEGEND_WIDTH - 46}
        y={7}
        width={38}
        align="right"
        fontSize={8.8}
        fontStyle="bold"
        fill="#0f172a"
      />
    </Group>
  );
};

export const SymbolLegendNode: React.FC<SymbolLegendNodeProps> = ({
  floor,
  customSymbols,
  position,
  onDragEnd,
}) => {
  const usedSymbols = useMemo(() => {
    const groups = new Map<
      string,
      {
        rowKey: string;
        symbolTypeId: string;
        count: number;
        definition?: SymbolDefinition;
        customDisplayName?: string;
        customCode?: string;
        genericLetter?: string;
      }
    >();

    for (const sym of floor.symbols) {
      if (isGenericBoxSymbol(sym.symbolTypeId)) {
        const isConcealed = sym.symbolTypeId === 'generic-box-concealed';
        const info = getGenericBoxDisplayInfo(sym.metadata, isConcealed);
        const existing = groups.get(info.groupKey);
        if (existing) {
          existing.count += 1;
        } else {
          groups.set(info.groupKey, {
            rowKey: info.groupKey,
            symbolTypeId: sym.symbolTypeId,
            count: 1,
            definition: findSymbolDefinition(sym.symbolTypeId, customSymbols),
            customDisplayName: info.label,
            customCode: `[${info.letter}]`,
            genericLetter: info.letter,
          });
        }
      } else {
        const existing = groups.get(sym.symbolTypeId);
        if (existing) {
          existing.count += 1;
        } else {
          groups.set(sym.symbolTypeId, {
            rowKey: sym.symbolTypeId,
            symbolTypeId: sym.symbolTypeId,
            count: 1,
            definition: findSymbolDefinition(sym.symbolTypeId, customSymbols),
          });
        }
      }
    }

    return Array.from(groups.values()).sort((a, b) => {
      const na = a.customDisplayName || a.definition?.name || a.symbolTypeId;
      const nb = b.customDisplayName || b.definition?.name || b.symbolTypeId;
      return na.localeCompare(nb, 'nb');
    });
  }, [floor.symbols, customSymbols]);

  const hasConcealed = floor.connections.some((c) => c.installationType === 'concealed');
  const hasSurface = floor.connections.some((c) => c.installationType === 'surface');
  const hasPointers = floor.circuitPointers.length > 0;
  const hasRisers = floor.risers.length > 0;

  const extraItems: Array<{ kind: 'concealed' | 'surface' | 'pointer' | 'riser'; label: string }> = [];
  if (hasConcealed) extraItems.push({ kind: 'concealed', label: 'Skjult forlegning (IX i K-rør)' });
  if (hasSurface) extraItems.push({ kind: 'surface', label: 'Åpen forlegning (IFLI / kanal)' });
  if (hasPointers) extraItems.push({ kind: 'pointer', label: 'Kurspeker (tilførsel fra fordeling)' });
  if (hasRisers) extraItems.push({ kind: 'riser', label: 'Etasjeføring (Før opp / Før ned)' });

  const headerH = 26;
  const bodyRowsH = Math.max(1, usedSymbols.length) * ROW_HEIGHT;
  const extraSectionH = extraItems.length > 0 ? 18 + extraItems.length * 18 + 6 : 0;
  const totalHeight = headerH + bodyRowsH + extraSectionH + 4;

  return (
    <Group
      x={position.x}
      y={position.y}
      draggable
      onDragEnd={(e) => {
        onDragEnd({
          x: Math.round(e.target.x()),
          y: Math.round(e.target.y()),
        });
      }}
    >
      {/* Traditional Technical Table Frame (flat, sharp corners, no drop shadow) */}
      <Rect
        width={LEGEND_WIDTH}
        height={totalHeight}
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth={1.6}
      />

      {/* Classic Technical Header Row */}
      <Rect x={0} y={0} width={LEGEND_WIDTH} height={headerH} fill="#f1f5f9" />
      <Line points={[0, headerH, LEGEND_WIDTH, headerH]} stroke="#0f172a" strokeWidth={1.1} />
      <Text
        text={`SYMBOLLISTE · ${floor.name.toUpperCase()}`}
        x={10}
        y={8}
        width={LEGEND_WIDTH - 95}
        fontSize={9}
        fontStyle="bold"
        fill="#0f172a"
        ellipsis
      />
      <Text
        text={`${floor.symbols.length} pkt totalt`}
        x={LEGEND_WIDTH - 86}
        y={8.5}
        width={76}
        align="right"
        fontSize={8.2}
        fill="#475569"
      />

      {/* Used Symbol Rows */}
      {usedSymbols.length === 0 ? (
        <Text
          text="Ingen symboler plassert i denne etasjen ennå."
          x={10}
          y={headerH + 7}
          width={LEGEND_WIDTH - 20}
          fontSize={9}
          fontStyle="italic"
          fill="#64748b"
        />
      ) : (
        usedSymbols.map((item, idx) => (
          <LegendSymbolRow
            key={item.rowKey}
            definition={item.definition}
            symbolTypeId={item.symbolTypeId}
            customDisplayName={item.customDisplayName}
            customCode={item.customCode}
            genericLetter={item.genericLetter}
            count={item.count}
            y={headerH + idx * ROW_HEIGHT}
            index={idx}
          />
        ))
      )}

      {/* Optional Cables & Risers Key */}
      {extraItems.length > 0 && (
        <Group y={headerH + bodyRowsH + 2}>
          <Line points={[0, 0, LEGEND_WIDTH, 0]} stroke="#cbd5e1" strokeWidth={1} />
          <Text
            text="FORBINDELSER & FØRINGER"
            x={10}
            y={5}
            fontSize={7.5}
            fontStyle="bold"
            fill="#64748b"
          />
          {extraItems.map((ext, idx) => {
            const ry = 18 + idx * 18;
            return (
              <Group key={ext.kind} y={ry}>
                {ext.kind === 'concealed' && (
                  <Line
                    points={[10, 7, 30, 7]}
                    stroke="#1d4ed8"
                    strokeWidth={2}
                    dash={[5, 3]}
                  />
                )}
                {ext.kind === 'surface' && (
                  <Line points={[10, 7, 30, 7]} stroke="#0f172a" strokeWidth={2.2} />
                )}
                {ext.kind === 'pointer' && (
                  <Line points={[10, 11, 28, 3]} stroke="#1d4ed8" strokeWidth={2} />
                )}
                {ext.kind === 'riser' && (
                  <Circle
                    x={20}
                    y={7}
                    radius={5.5}
                    fill="#ecfdf5"
                    stroke="#0d9488"
                    strokeWidth={1.6}
                  />
                )}
                <Text
                  text={ext.label}
                  x={38}
                  y={2}
                  width={LEGEND_WIDTH - 48}
                  fontSize={8.5}
                  fill="#334155"
                />
              </Group>
            );
          })}
        </Group>
      )}
    </Group>
  );
};
