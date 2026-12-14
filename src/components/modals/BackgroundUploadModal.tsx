import React, { useState } from 'react';
import { FileUp, Loader2, Lock, Minus, Plus, Ruler, Trash2, Unlock, X } from 'lucide-react';
import {
  getActiveFloorFromRevision,
  useProjectStore,
} from '../../store/useProjectStore';
import { readImageFile, renderPdfToImage } from '../../utils/pdfUtils';
import { getReferencePixelsPerMeter } from '../../utils/printUtils';

interface BackgroundUploadModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const BackgroundUploadModal: React.FC<BackgroundUploadModalProps> = ({
  open,
  onClose,
  onNotify,
}) => {
  const project = useProjectStore((s) => s.project);
  const setBackground = useProjectStore((s) => s.setBackground);
  const updateBackground = useProjectStore((s) => s.updateBackground);
  const setBackgroundScalePercent = useProjectStore((s) => s.setBackgroundScalePercent);
  const removeBackground = useProjectStore((s) => s.removeBackground);
  const setActiveTool = useProjectStore((s) => s.setActiveTool);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const [autoCalibrateAfterUpload, setAutoCalibrateAfterUpload] = useState(true);

  if (!open) return null;

  const activeRev =
    project.revisions.find((r) => r.id === project.activeRevisionId) ||
    project.revisions[project.revisions.length - 1];
  const activeFloor = getActiveFloorFromRevision(activeRev, project.activeFloorId);
  const bg = activeFloor.background;
  const refPpm = getReferencePixelsPerMeter(activeRev.floors, activeFloor.id);

  const currentScalePercent =
    bg && bg.dataUrl && bg.width > 0
      ? Math.round((bg.width / (bg.baseWidth || bg.width)) * 100)
      : 100;

  const ppm = bg?.pixelsPerMeter || refPpm.ppm;
  const bgMetersLabel =
    bg && bg.dataUrl && bg.width > 0
      ? `${(bg.width / ppm).toFixed(1)} m × ${(bg.height / ppm).toFixed(1)} m`
      : null;

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setLoading(true);
    try {
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      const result = isPdf
        ? await renderPdfToImage(file, pdfPage)
        : await readImageFile(file);

      setBackground({
        dataUrl: result.dataUrl,
        width: result.width,
        height: result.height,
        baseWidth: result.width,
        baseHeight: result.height,
        opacity: 0.85,
        locked: false,
        pixelsPerMeter: refPpm.ppm,
        x: activeFloor.originPoint?.x ?? 100,
        y: activeFloor.originPoint?.y ?? 80,
        fileName: result.fileName,
      });

      if (autoCalibrateAfterUpload) {
        setActiveTool('scale');
        onNotify(
          `Importerte ${result.fileName}. Dra nå en linje langs én kjent vegg og oppgi lengden i meter for å skalere underlaget nøyaktig.`
        );
      } else {
        onNotify(
          isPdf
            ? `Importerte PDF-side ${pdfPage}${
                result.numPages && result.numPages > 1 ? ` av ${result.numPages}` : ''
              } (${result.fileName}).`
            : `Importerte bakgrunnsbilde (${result.fileName}).`
        );
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Kunne ikke importere filen. Sjekk at PDF/bilde ikke er skadet.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <FileUp className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-slate-900">
              Bakgrunnstegning – {activeFloor.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <label className="block border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/40 rounded-xl p-6 text-center cursor-pointer transition">
            {loading ? (
              <div className="flex flex-col items-center gap-2 text-blue-700">
                <Loader2 className="w-8 h-8 animate-spin" />
                <span className="text-sm font-semibold">
                  Rendrer høyoppløselig plantegning...
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <FileUp className="w-8 h-8 text-blue-600" />
                <div className="text-sm font-semibold text-slate-800">
                  Klikk for å laste opp PDF, PNG eller JPG
                </div>
                <p className="text-xs text-slate-500">
                  PDF-filer rendres lokalt i nettleseren med høy skarphet.
                </p>
              </div>
            )}
            <input
              type="file"
              disabled={loading}
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
              <span>PDF-sidenummer (hvis flersidig PDF):</span>
              <input
                type="number"
                min={1}
                max={99}
                value={pdfPage}
                onChange={(e) => setPdfPage(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 px-2 py-1 text-center border border-slate-300 rounded bg-white font-semibold"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 bg-purple-50/70 border border-purple-200 px-3 py-2.5 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={autoCalibrateAfterUpload}
                onChange={(e) => setAutoCalibrateAfterUpload(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-purple-600"
              />
              <span>
                <strong className="text-purple-950">Start 2-punkts skalering etter opplasting</strong>
                <span className="block text-[11px] text-purple-800/80 mt-0.5">
                  Anbefalt når du skal tegne etasjen over eller bruke målestokk (1:100) i PDF-eksport.
                </span>
              </span>
            </label>
          </div>

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
              {error}
            </div>
          )}

          {bg?.dataUrl && (
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 truncate">
                    Aktiv bakgrunn: {bg.fileName || 'Plantegning'}
                  </div>
                  {bgMetersLabel && (
                    <div className="text-[11px] text-slate-500">
                      Størrelse i tegning: <strong>{bgMetersLabel}</strong> ({Math.round(ppm)} px/m)
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    removeBackground();
                    onNotify('Bakgrunnstegning fjernet.');
                  }}
                  className="text-xs font-semibold text-red-600 hover:text-red-700 flex items-center gap-1 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Fjern
                </button>
              </div>

              {/* Scale percentage fine-tuning */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Skalering av PDF-underlag (%)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setBackgroundScalePercent(currentScalePercent - 5)}
                      className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                      title="Mindre (-5 %)"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={10}
                      max={500}
                      step={1}
                      value={currentScalePercent}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 10) {
                          setBackgroundScalePercent(v);
                        }
                      }}
                      className="w-16 px-2 py-1 text-xs font-bold text-center border border-slate-300 rounded bg-white"
                    />
                    <span className="text-xs text-slate-500">%</span>
                    <button
                      type="button"
                      onClick={() => setBackgroundScalePercent(currentScalePercent + 5)}
                      className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                      title="Større (+5 %)"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  Bruk «Skaler med mål (M)» for eksakt skalering etter et kjent mål i meter,
                  eller finjuster prosenten her. Lås opp posisjonen for å dra PDF-en på plass over forrige etasje.
                </p>
              </div>

              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Gjennomsiktighet</span>
                  <span className="font-semibold">{Math.round(bg.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={bg.opacity}
                  onChange={(e) =>
                    updateBackground({ opacity: parseFloat(e.target.value) })
                  }
                  className="w-full accent-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => updateBackground({ locked: !bg.locked })}
                  className="py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5"
                >
                  {bg.locked ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      Låst posisjon
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5 text-blue-600" />
                      Kan flyttes
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTool('scale');
                    onClose();
                  }}
                  className="py-2 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Ruler className="w-3.5 h-3.5" />
                  Skaler med mål (M)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
