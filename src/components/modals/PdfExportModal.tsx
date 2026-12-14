import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Frame,
  History,
  Layers,
  Loader2,
  Maximize2,
  Ruler,
  X,
} from 'lucide-react';
import {
  getActiveFloorFromRevision,
  useProjectStore,
} from '../../store/useProjectStore';
import { PaperSize } from '../../types/project';
import { PdfDrawingExportScope } from '../../utils/exportUtils';
import {
  checkContentFitsPrintFrame,
  computePrintFrameMetrics,
  formatScaleLabel,
  PAPER_SIZE_ORDER,
  PAPER_SIZES_MM,
  resolvePrintSettings,
  STANDARD_SCALES,
} from '../../utils/printUtils';

interface PdfExportModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmExport: (
    scope: PdfDrawingExportScope,
    onProgress?: (current: number, total: number, label: string) => void
  ) => Promise<void> | void;
  onShowPrintFrameOnCanvas: () => void;
}

export const PdfExportModal: React.FC<PdfExportModalProps> = ({
  open,
  onClose,
  onConfirmExport,
  onShowPrintFrameOnCanvas,
}) => {
  const project = useProjectStore((s) => s.project);
  const updatePrintSettings = useProjectStore((s) => s.updatePrintSettings);
  const centerPrintFrameOnFloor = useProjectStore((s) => s.centerPrintFrameOnFloor);
  const snapTitleBlockToPrintFrame = useProjectStore(
    (s) => s.snapTitleBlockToPrintFrame
  );
  const setActiveTool = useProjectStore((s) => s.setActiveTool);

  const printSettings = useMemo(
    () => resolvePrintSettings(project.settings),
    [project.settings]
  );

  const [customScaleText, setCustomScaleText] = useState(
    String(printSettings.scaleDenominator)
  );
  const [includeAllFloors, setIncludeAllFloors] = useState(false);
  const [includeAllRevisions, setIncludeAllRevisions] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    current: number;
    total: number;
    label: string;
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

  const sortedFloors = useMemo(
    () => [...activeRevision.floors].sort((a, b) => a.levelIndex - b.levelIndex),
    [activeRevision.floors]
  );

  const revisionsNewestFirst = useMemo(
    () => [...project.revisions].reverse(),
    [project.revisions]
  );

  const totalDrawingPages = useMemo(() => {
    const revs = includeAllRevisions ? revisionsNewestFirst : [activeRevision];
    return revs.reduce(
      (sum, rev) => sum + (includeAllFloors ? rev.floors.length : 1),
      0
    );
  }, [includeAllFloors, includeAllRevisions, revisionsNewestFirst, activeRevision]);

  const pixelsPerMeter = activeFloor.background?.pixelsPerMeter || 80;
  const hasCalibratedScale = Boolean(activeFloor.background?.pixelsPerMeter);

  const includeTitleBlock = printSettings.includeTitleBlock !== false;
  const includeSymbolLegend = printSettings.includeSymbolLegend !== false;
  const includeBackground = printSettings.includeBackground !== false;

  const frame = useMemo(
    () =>
      computePrintFrameMetrics(
        activeFloor,
        printSettings,
        pixelsPerMeter,
        includeTitleBlock
      ),
    [activeFloor, printSettings, pixelsPerMeter, includeTitleBlock]
  );

  const approvedRevisionCount = useMemo(
    () => project.revisions.filter((r) => r.status === 'approved').length,
    [project.revisions]
  );

  const fitCheck = useMemo(
    () =>
      checkContentFitsPrintFrame(
        activeFloor,
        frame,
        includeTitleBlock,
        approvedRevisionCount
      ),
    [activeFloor, frame, includeTitleBlock, approvedRevisionCount]
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <FileDown className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-base text-slate-900">
                Eksporter PDF –{' '}
                {includeAllFloors
                  ? `Alle etasjer (${sortedFloors.length})`
                  : activeFloor.name}
              </h2>
              <p className="text-[11px] text-slate-500">
                Velg arkformat (A0–A4), målestokk i 1:N-format og kontroller utskriftsrammen
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Paper size selector A4 - A0 */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Arkstørrelse (ISO A4 – A0)
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {PAPER_SIZE_ORDER.map((size) => {
                const active = printSettings.paperSize === size;
                const dim = PAPER_SIZES_MM[size];
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => updatePrintSettings({ paperSize: size })}
                    className={`py-2 px-1 rounded-xl border text-center transition ${
                      active
                        ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="text-sm font-bold">{size}</div>
                    <div
                      className={`text-[10px] ${
                        active ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      {dim.shortMm}×{dim.longMm}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Orientation + Scale */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Retning
              </label>
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => updatePrintSettings({ orientation: 'landscape' })}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                    printSettings.orientation === 'landscape'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Liggende
                </button>
                <button
                  type="button"
                  onClick={() => updatePrintSettings({ orientation: 'portrait' })}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                    printSettings.orientation === 'portrait'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Stående
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Målestokk (1:N)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    updatePrintSettings({ scaleDenominator: fitCheck.suggestedScale });
                    setCustomScaleText(String(fitCheck.suggestedScale));
                    centerPrintFrameOnFloor();
                  }}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                >
                  Auto ({formatScaleLabel(fitCheck.suggestedScale)})
                </button>
              </div>
              <div className="flex items-center gap-1.5">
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
                      setCustomScaleText(String(v));
                    }
                  }}
                  className="flex-1 px-2.5 py-2 text-xs font-bold border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  {STANDARD_SCALES.map((s) => (
                    <option key={s} value={s}>
                      {formatScaleLabel(s)}
                    </option>
                  ))}
                  {!STANDARD_SCALES.includes(printSettings.scaleDenominator) && (
                    <option value="custom">
                      Egen ({formatScaleLabel(printSettings.scaleDenominator)})
                    </option>
                  )}
                </select>
                <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                  <span className="px-1.5 text-xs font-bold text-slate-400 bg-slate-50 border-r border-slate-200 py-2">
                    1:
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={2000}
                    step={5}
                    value={customScaleText}
                    onChange={(e) => {
                      setCustomScaleText(e.target.value);
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 5 && v <= 2000) {
                        updatePrintSettings({ scaleDenominator: Math.round(v) });
                      }
                    }}
                    className="w-14 px-1.5 py-1.5 text-xs font-bold text-center focus:outline-none"
                    title="Skriv egen målestokk (f.eks. 100 for 1:100)"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Live Sheet Fit & Physical Area Card */}
          <div
            className={`p-3.5 rounded-xl border text-xs space-y-2 ${
              fitCheck.fits
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-2">
              {fitCheck.fits ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 flex-1">
                <div className="font-bold">
                  {fitCheck.fits
                    ? `Alt innhold passer på ${frame.paperSize} i ${formatScaleLabel(
                        frame.scaleDenominator
                      )}!`
                    : `Noe innhold ligger utenfor ${frame.paperSize}-rammen!`}
                </div>
                <div className="text-[11px] opacity-90">
                  Arket dekker{' '}
                  <strong>
                    {frame.innerWidthM.toFixed(1)} m × {frame.innerHeightM.toFixed(1)} m
                  </strong>{' '}
                  innenfor {frame.marginMm} mm marg (basert på{' '}
                  {hasCalibratedScale
                    ? `kalibrert skala ${pixelsPerMeter.toFixed(1)} px/m`
                    : `standardskala ${pixelsPerMeter.toFixed(0)} px/m`}
                  ).
                </div>
                {!fitCheck.fits && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {fitCheck.suggestedPaperSize &&
                      fitCheck.suggestedPaperSize !== frame.paperSize && (
                        <button
                          type="button"
                          onClick={() => {
                            updatePrintSettings({
                              paperSize: fitCheck.suggestedPaperSize as PaperSize,
                            });
                            centerPrintFrameOnFloor();
                          }}
                          className="px-2 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
                        >
                          Øk til {fitCheck.suggestedPaperSize}
                        </button>
                      )}
                    {fitCheck.suggestedScale !== frame.scaleDenominator && (
                      <button
                        type="button"
                        onClick={() => {
                          updatePrintSettings({
                            scaleDenominator: fitCheck.suggestedScale,
                          });
                          setCustomScaleText(String(fitCheck.suggestedScale));
                          centerPrintFrameOnFloor();
                        }}
                        className="px-2 py-1 rounded-md bg-white border border-amber-400 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold"
                      >
                        Bytt til {formatScaleLabel(fitCheck.suggestedScale)}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => centerPrintFrameOnFloor()}
                      className="px-2 py-1 rounded-md bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold"
                    >
                      Sentrer ramme
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Print frame positioning action buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onShowPrintFrameOnCanvas();
                onClose();
              }}
              className="py-2.5 px-3 rounded-xl border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-900 text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <Frame className="w-4 h-4 text-blue-600" />
              Vis & flytt arkramme på tegning
            </button>

            <button
              type="button"
              onClick={() => {
                snapTitleBlockToPrintFrame();
              }}
              className="py-2.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <Maximize2 className="w-3.5 h-3.5 text-slate-500" />
              Plasser tittelfelt &amp; liste til venstre
            </button>
          </div>

          {/* Calibration reminder if not explicitly calibrated yet */}
          {!hasCalibratedScale && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              <span>
                Tips: Kalibrer målestokken (M) mot en kjent vegg i meter for 100 % målfast utskrift.
              </span>
              <button
                type="button"
                onClick={() => {
                  setActiveTool('scale');
                  onClose();
                }}
                className="shrink-0 px-2 py-1 rounded bg-purple-100 hover:bg-purple-200 text-purple-800 font-semibold flex items-center gap-1"
              >
                <Ruler className="w-3 h-3" />
                Kalibrer
              </button>
            </div>
          )}

          {/* Scope: Floors & Revision History */}
          <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/90 space-y-3">
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Layers className="w-3.5 h-3.5 text-blue-600" />
                Etasjer i PDF-utskriften
              </label>
              <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  disabled={Boolean(exportProgress)}
                  onClick={() => setIncludeAllFloors(false)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition truncate ${
                    !includeAllFloors
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Kun {activeFloor.name}
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportProgress) || sortedFloors.length <= 1}
                  onClick={() => setIncludeAllFloors(true)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition truncate disabled:opacity-45 disabled:cursor-not-allowed ${
                    includeAllFloors
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                  title={
                    sortedFloors.length <= 1
                      ? 'Prosjektet har kun én etasje'
                      : `Inkluder alle ${sortedFloors.length} etasjer i én samlet PDF`
                  }
                >
                  Alle etasjer ({sortedFloors.length})
                </button>
              </div>
            </div>

            {/* Revision history toggle button */}
            <div className="pt-2 border-t border-slate-200/80 space-y-2">
              <button
                type="button"
                disabled={Boolean(exportProgress) || project.revisions.length <= 1}
                onClick={() => setIncludeAllRevisions((v) => !v)}
                className={`w-full p-2.5 rounded-xl border text-left transition flex items-start justify-between gap-2.5 disabled:opacity-55 disabled:cursor-not-allowed ${
                  includeAllRevisions
                    ? 'bg-blue-50/90 border-blue-400 shadow-sm'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      includeAllRevisions
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                      <span>Legg til alle revisjoner (historikk)</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          includeAllRevisions
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {project.revisions.length} rev
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                      {project.revisions.length > 1
                        ? 'Nyeste revisjon legges på de første sidene, etterfulgt av eldre revisjoner tydelig merket «ERSTATTET AV REVISJON X».'
                        : 'Lås en revisjon og opprett en ny for å kunne inkludere revisjonshistorikk.'}
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  readOnly
                  checked={includeAllRevisions}
                  disabled={project.revisions.length <= 1}
                  className="mt-1 w-4 h-4 rounded accent-blue-600 shrink-0 pointer-events-none"
                />
              </button>

              {(includeAllFloors || includeAllRevisions) && (
                <div className="px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-700 space-y-1">
                  <div className="font-bold text-slate-900">
                    Sideoppsett ({totalDrawingPages} tegningsside
                    {totalDrawingPages === 1 ? '' : 'r'}):
                  </div>
                  {includeAllRevisions ? (
                    <div className="space-y-0.5 text-slate-600">
                      {revisionsNewestFirst.map((rev, idx) => (
                        <div key={rev.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            <strong>{rev.versionLabel}</strong>
                            {includeAllFloors
                              ? ` (${rev.floors.length} etasjer)`
                              : ` (${activeFloor.name})`}
                          </span>
                          {idx === 0 ? (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded shrink-0">
                              Først (nyest)
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.2 rounded shrink-0">
                              Erstattet av {revisionsNewestFirst[idx - 1].versionLabel}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-slate-600">
                      {activeRevision.versionLabel}:{' '}
                      {sortedFloors.map((f) => f.name).join(' → ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Export options checkboxes */}
          <div className="space-y-2 pt-1 border-t border-slate-200">
            <label className="flex items-center justify-between text-xs text-slate-800 font-medium cursor-pointer py-1">
              <span>Inkluder tittelfelt og revisjonstabell</span>
              <input
                type="checkbox"
                checked={includeTitleBlock}
                onChange={(e) =>
                  updatePrintSettings({ includeTitleBlock: e.target.checked })
                }
                className="w-4 h-4 rounded accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-800 font-medium cursor-pointer py-1">
              <span>Inkluder symbolliste (tegnforklaring)</span>
              <input
                type="checkbox"
                checked={includeSymbolLegend}
                onChange={(e) =>
                  updatePrintSettings({ includeSymbolLegend: e.target.checked })
                }
                className="w-4 h-4 rounded accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-800 font-medium cursor-pointer py-1">
              <span>Inkluder bakgrunnsunderlag (PDF / innredning)</span>
              <input
                type="checkbox"
                checked={includeBackground}
                onChange={(e) =>
                  updatePrintSettings({ includeBackground: e.target.checked })
                }
                className="w-4 h-4 rounded accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer py-1">
              <span>Tegn tegningsramme (marg: {printSettings.marginMm} mm)</span>
              <input
                type="checkbox"
                checked={printSettings.includeBorder !== false}
                onChange={(e) =>
                  updatePrintSettings({ includeBorder: e.target.checked })
                }
                className="w-4 h-4 rounded accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer py-1">
              <span>Inkluder rutenett i PDF-en</span>
              <input
                type="checkbox"
                checked={Boolean(printSettings.includeGrid)}
                onChange={(e) =>
                  updatePrintSettings({ includeGrid: e.target.checked })
                }
                className="w-4 h-4 rounded accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer py-1">
              <span>
                Legg ved punkt-, kurs- og sluttkontrolliste (A4)
                {includeAllRevisions ? ' for nyeste revisjon' : ''}
              </span>
              <input
                type="checkbox"
                checked={Boolean(printSettings.includePointListPage)}
                onChange={(e) =>
                  updatePrintSettings({ includePointListPage: e.target.checked })
                }
                className="w-4 h-4 rounded accent-blue-600"
              />
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={Boolean(exportProgress)}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 disabled:opacity-45"
          >
            Avbryt
          </button>
          <button
            type="button"
            disabled={Boolean(exportProgress)}
            onClick={async () => {
              const scope: PdfDrawingExportScope = {
                includeAllFloors: includeAllFloors && sortedFloors.length > 1,
                includeAllRevisions:
                  includeAllRevisions && project.revisions.length > 1,
              };
              try {
                if (scope.includeAllFloors || scope.includeAllRevisions) {
                  setExportProgress({
                    current: 1,
                    total: totalDrawingPages,
                    label: 'Klargjør tegninger…',
                  });
                }
                await onConfirmExport(scope, (current, total, label) => {
                  setExportProgress({ current, total, label });
                });
                onClose();
              } finally {
                setExportProgress(null);
              }
            }}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-60 transition"
          >
            {exportProgress ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  Genererer {exportProgress.current}/{exportProgress.total}…
                </span>
              </>
            ) : (
              <>
                <FileDown className="w-4 h-4" />
                <span>
                  Last ned PDF ({totalDrawingPages > 1 ? `${totalDrawingPages} sider · ` : ''}
                  {frame.paperSize} · {formatScaleLabel(frame.scaleDenominator)})
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
