import React, { useMemo, useState } from 'react';
import {
  Camera,
  FileDown,
  Loader2,
  MapPin,
  Printer,
  X,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import {
  FloorPlan,
  PlacedSymbol,
  SYMBOL_PHOTO_CATEGORIES,
  SymbolPhotoCategory,
} from '../../types/project';
import {
  formatNorwegianDateTime,
  getWallBezierControlPoint,
  isCurvedWall,
} from '../../utils/geometryUtils';
import {
  collectRevisionPhotoEntries,
  computeMiniMapTransform,
  exportPhotoReportHtml,
  exportPhotoReportPdf,
  PhotoReportOptions,
} from '../../utils/photoReportUtils';
import { sanitizeImageDataUrl } from '../../utils/sanitizeUtils';

const FloorMiniMapPreview: React.FC<{
  floor: FloorPlan;
  targetSymbol: PlacedSymbol;
  width?: number;
  height?: number;
  markerLabel?: string;
}> = ({ floor, targetSymbol, width = 240, height = 168, markerLabel }) => {
  const { scale, tx, ty } = computeMiniMapTransform(floor, targetSymbol, width, height);
  const safeBgHref = sanitizeImageDataUrl(floor.background?.dataUrl);
  const mx = tx(targetSymbol.x);
  const my = ty(targetSymbol.y);

  const floorTag = targetSymbol.metadata.room
    ? `${floor.name} · ${targetSymbol.metadata.room}`
    : floor.name;
  const tagW = Math.min(width - 12, Math.max(54, floorTag.length * 5.6 + 12));

  const pillW = markerLabel ? Math.max(22, markerLabel.length * 6.5 + 10) : 0;
  const lx = mx + 12 + pillW > width - 4 ? mx - 12 - pillW : mx + 12;
  const ly = my - 20 < 20 ? my + 8 : my - 20;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className="block w-full h-auto bg-slate-50 rounded-lg border border-slate-300"
    >
      {safeBgHref && floor.background && floor.background.width > 0 && (
        <image
          href={safeBgHref}
          x={tx(floor.background.x || 0)}
          y={ty(floor.background.y || 0)}
          width={floor.background.width * scale}
          height={floor.background.height * scale}
          opacity={0.34}
          preserveAspectRatio="none"
        />
      )}

      {floor.walls.map((w) => {
        const sw = Math.max(1.6, Math.min(4.5, w.thickness * scale));
        if (isCurvedWall(w)) {
          const cp = getWallBezierControlPoint(w);
          return (
            <path
              key={w.id}
              d={`M ${tx(w.points[0]).toFixed(1)} ${ty(w.points[1]).toFixed(1)} Q ${tx(cp.x).toFixed(1)} ${ty(cp.y).toFixed(1)} ${tx(w.points[2]).toFixed(1)} ${ty(w.points[3]).toFixed(1)}`}
              fill="none"
              stroke="#1e293b"
              strokeWidth={sw}
              strokeLinecap="round"
            />
          );
        }
        return (
          <line
            key={w.id}
            x1={tx(w.points[0])}
            y1={ty(w.points[1])}
            x2={tx(w.points[2])}
            y2={ty(w.points[3])}
            stroke="#1e293b"
            strokeWidth={sw}
            strokeLinecap="square"
          />
        );
      })}

      {floor.openings.map((op) => {
        const ox = tx(op.x);
        const oy = ty(op.y);
        const halfW = Math.max(3, (op.width * scale) / 2);
        const rad = (op.rotation * Math.PI) / 180;
        const dx = Math.cos(rad) * halfW;
        const dy = Math.sin(rad) * halfW;
        return (
          <line
            key={op.id}
            x1={ox - dx}
            y1={oy - dy}
            x2={ox + dx}
            y2={oy + dy}
            stroke={op.type === 'window' ? '#0284c7' : '#ffffff'}
            strokeWidth={op.type === 'window' ? 2.2 : 3}
          />
        );
      })}

      {floor.symbols
        .filter((sym) => sym.id !== targetSymbol.id)
        .map((sym) => (
          <circle
            key={sym.id}
            cx={tx(sym.x)}
            cy={ty(sym.y)}
            r={2.2}
            fill="#94a3b8"
            opacity={0.7}
          />
        ))}

      <circle
        cx={mx}
        cy={my}
        r={15}
        fill="rgba(220,38,38,0.16)"
        stroke="#dc2626"
        strokeWidth={1.6}
        strokeDasharray="3 2"
      />
      <line x1={mx - 19} y1={my} x2={mx - 7} y2={my} stroke="#dc2626" strokeWidth={1.4} />
      <line x1={mx + 7} y1={my} x2={mx + 19} y2={my} stroke="#dc2626" strokeWidth={1.4} />
      <line x1={mx} y1={my - 19} x2={mx} y2={my - 7} stroke="#dc2626" strokeWidth={1.4} />
      <line x1={mx} y1={my + 7} x2={mx} y2={my + 19} stroke="#dc2626" strokeWidth={1.4} />
      <circle cx={mx} cy={my} r={5} fill="#dc2626" stroke="#ffffff" strokeWidth={1.8} />

      {markerLabel && (
        <>
          <rect x={lx} y={ly} width={pillW} height={15} rx={4} fill="#dc2626" />
          <text
            x={lx + pillW / 2}
            y={ly + 10.5}
            textAnchor="middle"
            fontFamily="sans-serif"
            fontSize={9}
            fontWeight={700}
            fill="#ffffff"
          >
            {markerLabel}
          </text>
        </>
      )}

      <rect x={6} y={6} width={tagW} height={16} rx={4} fill="rgba(15,23,42,0.84)" />
      <text
        x={12}
        y={17}
        fontFamily="sans-serif"
        fontSize={9}
        fontWeight={700}
        fill="#ffffff"
      >
        {floorTag}
      </text>
    </svg>
  );
};

interface PhotoReportModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const PhotoReportModal: React.FC<PhotoReportModalProps> = ({
  open,
  onClose,
  onNotify,
}) => {
  const project = useProjectStore((s) => s.project);
  const setActiveFloor = useProjectStore((s) => s.setActiveFloor);
  const setSelectedEntity = useProjectStore((s) => s.setSelectedEntity);
  const requestStageFocus = useProjectStore((s) => s.requestStageFocus);

  const [floorFilter, setFloorFilter] = useState<string | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<SymbolPhotoCategory | 'all'>('all');
  const [includeMiniMap, setIncludeMiniMap] = useState(true);
  const [includeInspectionData, setIncludeInspectionData] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);

  const activeRevision = useMemo(
    () =>
      project.revisions.find((r) => r.id === project.activeRevisionId) ||
      project.revisions[project.revisions.length - 1],
    [project.revisions, project.activeRevisionId]
  );

  const sortedFloors = useMemo(
    () => [...activeRevision.floors].sort((a, b) => a.levelIndex - b.levelIndex),
    [activeRevision.floors]
  );

  const allEntries = useMemo(
    () => collectRevisionPhotoEntries(activeRevision, project.customSymbols),
    [activeRevision, project.customSymbols]
  );

  const filteredEntries = useMemo(
    () =>
      collectRevisionPhotoEntries(activeRevision, project.customSymbols, {
        floorId: floorFilter,
        category: categoryFilter,
      }),
    [activeRevision, project.customSymbols, floorFilter, categoryFilter]
  );

  if (!open) return null;

  const reportOptions: PhotoReportOptions = {
    floorId: floorFilter,
    category: categoryFilter,
    includeMiniMap,
    includeInspectionData,
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const res = await exportPhotoReportPdf(
        project.settings,
        activeRevision,
        filteredEntries,
        reportOptions
      );
      onNotify(res.message);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Kunne ikke generere bilde-PDF. Prøv utskriftsrapport i stedet.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportHtml = () => {
    const res = exportPhotoReportHtml(
      project.settings,
      activeRevision,
      filteredEntries,
      reportOptions,
      'print'
    );
    onNotify(res.message);
  };

  const uniqueSymbolCount = new Set(filteredEntries.map((e) => e.symbol.id)).size;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base text-slate-900 truncate">
                Bildedokumentasjonsrapport – {activeRevision.versionLabel}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {filteredEntries.length} bilder fordelt på {uniqueSymbolCount} elektropunkter
                {allEntries.length !== filteredEntries.length
                  ? ` (av ${allEntries.length} totalt)`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter & Options bar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3 text-xs shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Etasje:</span>
            <select
              value={floorFilter}
              onChange={(e) => setFloorFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800"
            >
              <option value="all">Alle etasjer ({sortedFloors.length})</option>
              {sortedFloors.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Kategori:</span>
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as SymbolPhotoCategory | 'all')
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800"
            >
              <option value="all">Alle kategorier</option>
              {SYMBOL_PHOTO_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer ml-auto">
            <input
              type="checkbox"
              checked={includeMiniMap}
              onChange={(e) => setIncludeMiniMap(e.target.checked)}
              className="w-4 h-4 rounded accent-sky-600"
            />
            <span>Byggskisse med plassering</span>
          </label>

          <label className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includeInspectionData}
              onChange={(e) => setIncludeInspectionData(e.target.checked)}
              className="w-4 h-4 rounded accent-sky-600"
            />
            <span>Sluttkontrollverdier</span>
          </label>
        </div>

        {/* Preview list */}
        <div className="flex-1 overflow-y-auto p-5 bg-slate-100/70 space-y-4">
          {filteredEntries.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2.5">
              <Camera className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-800">
                {allEntries.length === 0
                  ? 'Ingen bilder er lagt til i dette prosjektet ennå'
                  : 'Ingen bilder matcher valgt filter'}
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Klikk på et hvilket som helst symbol i tegningen og åpne{' '}
                <strong>Bilder</strong>-fanen for å ta bilde med mobilen eller laste opp bilde av
                montering, skjultanlegg eller sluttkontroll. Hvert bilde får automatisk en egen
                byggskisse i rapporten!
              </p>
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const safePhotoSrc = sanitizeImageDataUrl(entry.photo.dataUrl);

              return (
                <div
                  key={entry.photo.id}
                  className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
                >
                  {/* Card header */}
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs sm:text-sm">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-bold text-xs">
                        #{entry.index}
                      </span>
                      <span className="font-bold text-slate-900">{entry.symbolName}</span>
                      <span className="text-slate-500 text-xs">
                        {entry.floor.name}
                        {entry.symbol.metadata.room ? ` · ${entry.symbol.metadata.room}` : ''}
                        {entry.symbol.metadata.circuit
                          ? ` · Kurs ${entry.symbol.metadata.circuit}`
                          : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className="px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white"
                        style={{ backgroundColor: entry.categoryColor }}
                      >
                        {entry.categoryLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFloor(entry.floor.id);
                          setSelectedEntity({ type: 'symbol', id: entry.symbol.id });
                          requestStageFocus(entry.symbol.x, entry.symbol.y, 1.5);
                          onClose();
                        }}
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-[11px] font-semibold flex items-center gap-1"
                        title="Hopp rett til dette punktet i tegningen"
                      >
                        <MapPin className="w-3 h-3" />
                        Vis i tegning
                      </button>
                    </div>
                  </div>

                  {/* Card Media: Photo + Mini Floor Plan Sketch side-by-side */}
                  <div
                    className={`p-3.5 grid gap-3.5 ${
                      includeMiniMap
                        ? 'grid-cols-1 md:grid-cols-[1.45fr_1fr]'
                        : 'grid-cols-1'
                    }`}
                  >
                    <div className="bg-slate-100 border border-slate-200 rounded-lg overflow-hidden flex items-center justify-center min-h-[180px] max-h-[260px]">
                      {safePhotoSrc ? (
                        <img
                          src={safePhotoSrc}
                          alt={entry.photo.caption || entry.symbolName}
                          className="max-w-full max-h-[260px] object-contain"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Ugyldig bildeformat</span>
                      )}
                    </div>

                    {includeMiniMap && (
                      <div className="flex flex-col gap-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-red-600" />
                          Plassering i bygg ({entry.floor.name})
                        </div>
                        <div className="w-full">
                          <FloorMiniMapPreview
                            floor={entry.floor}
                            targetSymbol={entry.symbol}
                            width={240}
                            height={168}
                            markerLabel={`#${entry.index}`}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card footer details */}
                  <div className="px-4 py-2.5 border-t border-slate-100 text-xs space-y-1">
                    {entry.photo.caption && (
                      <div className="font-semibold text-slate-900">
                        {entry.photo.caption}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      {entry.symbol.metadata.elNumber && (
                        <span>
                          <strong>El-nr:</strong> {entry.symbol.metadata.elNumber}
                        </span>
                      )}
                      {entry.symbol.metadata.heightCm && (
                        <span>
                          <strong>Høyde:</strong> {entry.symbol.metadata.heightCm} cm
                        </span>
                      )}
                      {entry.symbol.metadata.changeTag && (
                        <span>
                          <strong>Tillegg:</strong> {entry.symbol.metadata.changeTag}
                        </span>
                      )}
                      <span>
                        <strong>Tatt:</strong> {formatNorwegianDateTime(entry.photo.takenAt)}
                      </span>
                    </div>

                    {includeInspectionData && (
                      <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            entry.symbol.inspection.status === 'pass'
                              ? 'bg-emerald-100 text-emerald-800'
                              : entry.symbol.inspection.status === 'fail'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          Sluttkontroll:{' '}
                          {entry.symbol.inspection.status === 'pass'
                            ? 'Godkjent'
                            : entry.symbol.inspection.status === 'fail'
                            ? 'Avvik'
                            : 'Ikke målt'}
                        </span>
                        {entry.symbol.inspection.continuityOhm && (
                          <span className="text-slate-600">
                            R<sub>kont</sub>: {entry.symbol.inspection.continuityOhm} Ω
                          </span>
                        )}
                        {entry.symbol.inspection.ikMinAmp && (
                          <span className="text-slate-600">
                            I<sub>k2pmin</sub>: {entry.symbol.inspection.ikMinAmp} A
                          </span>
                        )}
                        {entry.symbol.inspection.insulationMOhm && (
                          <span className="text-slate-600">
                            Iso: {entry.symbol.inspection.insulationMOhm} MΩ
                          </span>
                        )}
                        {entry.symbol.inspection.rcdMs && (
                          <span className="text-slate-600">
                            JFB: {entry.symbol.inspection.rcdMs} ms
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
          >
            Lukk
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={handleExportHtml}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-800 text-xs sm:text-sm font-semibold flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              Utskriftsvisning (HTML)
            </button>
            <button
              type="button"
              disabled={filteredEntries.length === 0 || exportingPdf}
              onClick={() => void handleExportPdf()}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm"
            >
              {exportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              Last ned Bilde-PDF (A4)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
