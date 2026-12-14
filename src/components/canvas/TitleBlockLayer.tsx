import React from 'react';
import { Group, Image as KonvaImage, Line, Rect, Text } from 'react-konva';
import { FloorPlan, ProjectSettings, Revision } from '../../types/project';
import { useCachedImage } from '../../hooks/useCachedImage';
import { formatNorwegianDate } from '../../utils/geometryUtils';
import {
  computeTitleBlockHeight,
  formatScaleLabel,
  resolvePrintSettings,
  TITLE_BLOCK_WIDTH,
} from '../../utils/printUtils';

interface TitleBlockProps {
  settings: ProjectSettings;
  activeRevision: Revision;
  activeFloor: FloorPlan;
  allRevisions: Revision[];
  position: { x: number; y: number };
  snapPosition?: (pos: { x: number; y: number }) => { x: number; y: number };
  onDragEnd: (pos: { x: number; y: number }) => void;
}

const BLOCK_WIDTH = TITLE_BLOCK_WIDTH;

export const TitleBlockNode: React.FC<TitleBlockProps> = ({
  settings,
  activeRevision,
  activeFloor,
  allRevisions,
  position,
  snapPosition,
  onDragEnd,
}) => {
  const logoImage = useCachedImage(settings.companyLogoDataUrl);

  // Preserve exact aspect ratio (contain-fit + centered) so the logo is NEVER stretched
  const logoLayout = React.useMemo(() => {
    if (!logoImage) return null;
    const boxX = 10;
    const boxY = 7;
    const maxW = 112;
    const maxH = 56;
    const natW = logoImage.naturalWidth || logoImage.width || 0;
    const natH = logoImage.naturalHeight || logoImage.height || 0;
    if (natW <= 0 || natH <= 0) {
      return { x: boxX, y: boxY, width: maxW, height: maxH };
    }
    const scale = Math.min(maxW / natW, maxH / natH);
    const width = natW * scale;
    const height = natH * scale;
    return {
      x: boxX + (maxW - width) / 2,
      y: boxY + (maxH - height) / 2,
      width,
      height,
    };
  }, [logoImage]);

  const lockedRevisions = allRevisions.filter((r) => r.status === 'approved');
  const revRowHeight = 18;
  const revTableHeaderHeight = 20;
  const headerHeight = 104;
  const totalHeight = computeTitleBlockHeight(lockedRevisions.length);

  const isApproved = activeRevision.status === 'approved';
  const printSettings = resolvePrintSettings(settings);
  const scaleText = `${formatScaleLabel(printSettings.scaleDenominator)} (${printSettings.paperSize})`;
  const displayDate = formatNorwegianDate(
    activeRevision.approvedAt || activeRevision.createdAt
  );

  return (
    <Group
      x={position.x}
      y={position.y}
      draggable
      onDragEnd={(e) => {
        const rawPos = {
          x: Math.round(e.target.x()),
          y: Math.round(e.target.y()),
        };
        const finalPos = snapPosition ? snapPosition(rawPos) : rawPos;
        e.target.position(finalPos);
        onDragEnd(finalPos);
      }}
    >
      {/* Outer technical drawing frame (traditional flat CAD style – sharp corners, no drop shadow) */}
      <Rect
        width={BLOCK_WIDTH}
        height={totalHeight}
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth={1.8}
      />

      {/* Logo & Company Box (Left column) */}
      <Rect x={0} y={0} width={132} height={headerHeight} fill="#ffffff" />
      <Line points={[132, 0, 132, headerHeight]} stroke="#0f172a" strokeWidth={1} />
      {logoImage && logoLayout ? (
        <KonvaImage
          image={logoImage}
          x={logoLayout.x}
          y={logoLayout.y}
          width={logoLayout.width}
          height={logoLayout.height}
        />
      ) : (
        <Group x={10} y={14}>
          <Rect
            width={112}
            height={48}
            fill="#ffffff"
            stroke="#94a3b8"
            strokeWidth={0.8}
          />
          <Text
            text="FIRMALOGO"
            x={0}
            y={19}
            width={112}
            align="center"
            fontSize={9}
            fontStyle="bold"
            fill="#64748b"
            letterSpacing={1}
          />
        </Group>
      )}
      <Line points={[0, 70, 132, 70]} stroke="#cbd5e1" strokeWidth={0.75} />
      <Text
        text={(settings.companyName || 'Elektrofirma').toUpperCase()}
        x={6}
        y={78}
        width={120}
        align="center"
        fontSize={9}
        fontStyle="bold"
        fill="#0f172a"
        ellipsis
      />
      <Text
        text="ELEKTROINSTALLASJON"
        x={6}
        y={91}
        width={120}
        align="center"
        fontSize={6.8}
        fill="#475569"
        letterSpacing={0.6}
      />

      {/* Right header content */}
      {/* Top row: Project name + Floor | Status cell */}
      <Text
        text={`PROSJEKT / TEGNING · ${activeFloor.name.toUpperCase()}`}
        x={140}
        y={6}
        fontSize={7}
        fontStyle="bold"
        fill="#475569"
        letterSpacing={0.4}
      />
      <Text
        text={settings.projectName || 'Uten navn'}
        x={140}
        y={18}
        width={212}
        fontSize={12}
        fontStyle="bold"
        fill="#0f172a"
        ellipsis
      />

      {/* Traditional flat Status Cell */}
      <Line points={[358, 0, 358, 42]} stroke="#0f172a" strokeWidth={0.85} />
      <Text text="STATUS" x={364} y={6} fontSize={7} fontStyle="bold" fill="#475569" />
      <Text
        text={isApproved ? 'GODKJENT' : 'UTKAST'}
        x={358}
        y={19}
        width={82}
        align="center"
        fontSize={10}
        fontStyle="bold"
        fill={isApproved ? '#166534' : '#92400e'}
      />

      <Line points={[132, 42, BLOCK_WIDTH, 42]} stroke="#0f172a" strokeWidth={0.85} />

      {/* Middle row: Address & Project Number */}
      <Text text="ADRESSE / ANLEGG" x={140} y={46} fontSize={7} fontStyle="bold" fill="#475569" />
      <Text
        text={settings.address || '–'}
        x={140}
        y={57}
        width={184}
        fontSize={9.8}
        fill="#0f172a"
        ellipsis
      />
      <Line points={[330, 42, 330, 74]} stroke="#0f172a" strokeWidth={0.85} />
      <Text text="PROSJEKTNR." x={336} y={46} fontSize={7} fontStyle="bold" fill="#475569" />
      <Text
        text={settings.projectNumber || '–'}
        x={336}
        y={57}
        width={98}
        fontSize={10}
        fontStyle="bold"
        fill="#0f172a"
        ellipsis
      />

      <Line points={[132, 74, BLOCK_WIDTH, 74]} stroke="#0f172a" strokeWidth={0.85} />

      {/* Bottom meta row: Drawn by | Date | Scale | Active rev */}
      <Text text="TEGNET AV" x={140} y={78} fontSize={6.8} fontStyle="bold" fill="#475569" />
      <Text
        text={settings.drawnBy || '–'}
        x={140}
        y={89}
        width={92}
        fontSize={9.2}
        fill="#0f172a"
        ellipsis
      />

      <Line points={[236, 74, 236, headerHeight]} stroke="#0f172a" strokeWidth={0.85} />
      <Text text="DATO" x={242} y={78} fontSize={6.8} fontStyle="bold" fill="#475569" />
      <Text text={displayDate} x={242} y={89} width={62} fontSize={9.2} fill="#0f172a" />

      <Line points={[308, 74, 308, headerHeight]} stroke="#0f172a" strokeWidth={0.85} />
      <Text text="MÅLESTOKK" x={314} y={78} fontSize={6.8} fontStyle="bold" fill="#475569" />
      <Text text={scaleText} x={314} y={89} width={62} fontSize={8.8} fill="#0f172a" ellipsis />

      <Line points={[380, 74, 380, headerHeight]} stroke="#0f172a" strokeWidth={0.85} />
      <Text text="REV." x={386} y={78} fontSize={6.8} fontStyle="bold" fill="#475569" />
      <Text
        text={activeRevision.versionLabel}
        x={386}
        y={89}
        width={50}
        fontSize={9.5}
        fontStyle="bold"
        fill="#0f172a"
      />

      {/* Revision Table Header (classic technical table strip with hairline dividers) */}
      <Rect
        x={0}
        y={headerHeight}
        width={BLOCK_WIDTH}
        height={revTableHeaderHeight}
        fill="#f1f5f9"
      />
      <Line points={[0, headerHeight, BLOCK_WIDTH, headerHeight]} stroke="#0f172a" strokeWidth={1.2} />
      <Line
        points={[0, headerHeight + revTableHeaderHeight, BLOCK_WIDTH, headerHeight + revTableHeaderHeight]}
        stroke="#0f172a"
        strokeWidth={0.85}
      />
      <Line points={[70, headerHeight, 70, totalHeight]} stroke="#94a3b8" strokeWidth={0.75} />
      <Line points={[138, headerHeight, 138, totalHeight]} stroke="#94a3b8" strokeWidth={0.75} />

      <Text text="REV." x={8} y={headerHeight + 6} fontSize={7.8} fontStyle="bold" fill="#0f172a" />
      <Text text="DATO" x={76} y={headerHeight + 6} fontSize={7.8} fontStyle="bold" fill="#0f172a" />
      <Text
        text="REVISJONSHISTORIKK / ENDRINGSBESKRIVELSE"
        x={144}
        y={headerHeight + 6}
        fontSize={7.8}
        fontStyle="bold"
        fill="#0f172a"
      />

      {/* Revision Rows */}
      {lockedRevisions.length === 0 ? (
        <Text
          text="Ingen godkjente revisjoner registrert ennå."
          x={144}
          y={headerHeight + revTableHeaderHeight + 5}
          width={BLOCK_WIDTH - 152}
          fontSize={8.5}
          fontStyle="italic"
          fill="#64748b"
        />
      ) : (
        lockedRevisions.map((rev, index) => {
          const rowY = headerHeight + revTableHeaderHeight + index * revRowHeight;
          return (
            <Group key={rev.id}>
              {index > 0 && (
                <Line
                  points={[0, rowY, BLOCK_WIDTH, rowY]}
                  stroke="#cbd5e1"
                  strokeWidth={0.75}
                />
              )}
              <Text
                text={rev.versionLabel}
                x={8}
                y={rowY + 4}
                width={58}
                fontSize={8.8}
                fontStyle="bold"
                fill="#0f172a"
              />
              <Text
                text={formatNorwegianDate(rev.approvedAt || rev.createdAt)}
                x={76}
                y={rowY + 4}
                width={58}
                fontSize={8.8}
                fill="#0f172a"
              />
              <Text
                text={rev.changeDescription || 'Godkjent'}
                x={144}
                y={rowY + 4}
                width={BLOCK_WIDTH - 152}
                fontSize={8.8}
                fill="#0f172a"
                ellipsis
              />
            </Group>
          );
        })
      )}
    </Group>
  );
};
