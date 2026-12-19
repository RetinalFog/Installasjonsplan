import React, { useMemo, useState } from 'react';
import { Maximize2, Ruler, X } from 'lucide-react';
import {
  getActiveFloorFromRevision,
  useProjectStore,
} from '../../store/useProjectStore';
import {
  formatScaleLabel,
  getReferencePixelsPerMeter,
  resolvePrintSettings,
} from '../../utils/printUtils';

export interface ScaleCalibrationRequest {
  pixelLength: number;
  anchorWorld?: { x: number; y: number };
}

interface ScaleCalibrationModalProps {
  request: ScaleCalibrationRequest | null;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const ScaleCalibrationModal: React.FC<ScaleCalibrationModalProps> = ({
  request,
  onClose,
  onNotify,
}) => {
  const project = useProjectStore((s) => s.project);
  const setBackground = useProjectStore((s) => s.setBackground);
  const updateBackground = useProjectStore((s) => s.updateBackground);
  const scaleBackgroundByCalibration = useProjectStore(
    (s) => s.scaleBackgroundByCalibration
  );
  const setActiveTool = useProjectStore((s) => s.setActiveTool);

  const [meters, setMeters] = useState('5.0');
  const [mode, setMode] = useState<'scale-bg' | 'set-ppm'>('scale-bg');

  const activeRev =
    project.revisions.find((r) => r.id === project.activeRevisionId) ||
    project.revisions[project.revisions.length - 1];
  const activeFloor = getActiveFloorFromRevision(activeRev, project.activeFloorId);
  const hasBgImage = Boolean(
    activeFloor.background?.dataUrl && activeFloor.background.width > 0
  );

  const refPpmInfo = useMemo(
    () => getReferencePixelsPerMeter(activeRev.floors, activeFloor.id),
    [activeRev.floors, activeFloor.id]
  );

  if (!request) return null;

  const { pixelLength, anchorWorld } = request;
  const parsedMeters = parseFloat(meters.replace(',', '.'));
  const validMeters = Number.isFinite(parsedMeters) && parsedMeters > 0;
  const printSettings = resolvePrintSettings(project.settings);

  const scaleFactor =
    validMeters && hasBgImage
      ? (parsedMeters * refPpmInfo.ppm) / Math.max(1, pixelLength)
      : 1;
  const newBgWidthM =
    validMeters && hasBgImage && activeFloor.background
      ? ((activeFloor.background.width * scaleFactor) / refPpmInfo.ppm).toFixed(1)
      : null;
  const newBgHeightM =
    validMeters && hasBgImage && activeFloor.background
      ? ((activeFloor.background.height * scaleFactor) / refPpmInfo.ppm).toFixed(1)
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validMeters) return;

    if (hasBgImage && mode === 'scale-bg') {
      scaleBackgroundByCalibration(
        pixelLength,
        parsedMeters,
        refPpmInfo.ppm,
        anchorWorld
      );
      setActiveTool('select');
      onNotify(
        `Bakgrunns-PDF skalert (${Math.round(scaleFactor * 100)} %) til ${parsedMeters
          .toFixed(2)
          .replace('.', ',')} m (klar for ${formatScaleLabel(
          printSettings.scaleDenominator
        )} på ${printSettings.paperSize}).`
      );
      onClose();
      return;
    }

    const pxPerMeter = Number((pixelLength / parsedMeters).toFixed(2));
    if (activeFloor.background) {
      updateBackground({ pixelsPerMeter: pxPerMeter });
    } else {
      setBackground({
        dataUrl: '',
        width: 0,
        height: 0,
        opacity: 1,
        locked: true,
        pixelsPerMeter: pxPerMeter,
      });
    }

    setActiveTool('select');
    onNotify(
      `Målestokk for ${activeFloor.name} kalibrert til ${parsedMeters
        .toFixed(2)
        .replace('.', ',')} m (klar for ${formatScaleLabel(
        printSettings.scaleDenominator
      )} på ${printSettings.paperSize}).`
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Ruler className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-slate-900">
              {hasBgImage ? 'Skaler PDF / kalibrer målestokk' : 'Kalibrer målestokk'}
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

        <div className="p-5 space-y-4 overflow-y-auto overscroll-contain">
          <p className="text-xs text-slate-600 leading-relaxed">
            Du målte en linje i{' '}
            <strong className="text-slate-900">{activeFloor.name}</strong> (nåværende mål:{' '}
            <strong className="text-slate-900">
              {(pixelLength / refPpmInfo.ppm).toFixed(2).replace('.', ',')} m
            </strong>
            ). Oppgi den virkelige lengden i meter (f.eks. en målsatt yttervegg eller døråpning).
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Virkelig lengde (meter)
            </label>
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                required
                autoFocus
                value={meters}
                onChange={(e) => setMeters(e.target.value)}
                placeholder="f.eks. 8.4"
                className="w-full px-3 py-2 pr-10 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                m
              </span>
            </div>
          </div>

          {hasBgImage && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Hvordan skal målet brukes?
              </div>

              <label
                className={`block p-3 rounded-xl border cursor-pointer transition ${
                  mode === 'scale-bg'
                    ? 'bg-purple-50/70 border-purple-400 ring-1 ring-purple-300'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="scale-mode"
                    checked={mode === 'scale-bg'}
                    onChange={() => setMode('scale-bg')}
                    className="mt-0.5 accent-purple-600"
                  />
                  <div className="text-xs space-y-1">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Maximize2 className="w-3.5 h-3.5 text-purple-600" />
                      Skaler PDF-underlaget til riktig størrelse (Anbefalt)
                    </div>
                    <p className="text-slate-600 leading-snug">
                      Endrer størrelsen på PDF/bildet slik at det får eksakt samme målestokk
                      som rutenett, vegger, symboler og{' '}
                      {refPpmInfo.sourceFloorName &&
                      refPpmInfo.sourceFloorName !== activeFloor.name
                        ? `etasjen «${refPpmInfo.sourceFloorName}»`
                        : 'øvrige etasjer'}{' '}
                      ({refPpmInfo.ppm.toFixed(1)} px/m).
                    </p>
                    {validMeters && newBgWidthM && newBgHeightM && (
                      <div className="mt-1.5 px-2 py-1 rounded bg-white border border-purple-200 text-[11px] font-semibold text-purple-900">
                        Skalering: {Math.round(scaleFactor * 100)} % → underlag blir{' '}
                        {newBgWidthM} m × {newBgHeightM} m
                      </div>
                    )}
                  </div>
                </div>
              </label>

              <label
                className={`block p-3 rounded-xl border cursor-pointer transition ${
                  mode === 'set-ppm'
                    ? 'bg-slate-100/80 border-slate-400'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="scale-mode"
                    checked={mode === 'set-ppm'}
                    onChange={() => setMode('set-ppm')}
                    className="mt-0.5 accent-purple-600"
                  />
                  <div className="text-xs space-y-0.5">
                    <div className="font-semibold text-slate-800">
                      Behold bildestørrelsen, endre kun tegningens px/m
                    </div>
                    <p className="text-slate-500 leading-snug">
                      Bruk dette hvis du bare vil definere hvor mange piksler som utgjør 1 meter
                      i {activeFloor.name} (blir{' '}
                      {validMeters
                        ? `${(pixelLength / parsedMeters).toFixed(1)} px/m`
                        : '–'}
                      ).
                    </p>
                  </div>
                </div>
              </label>
            </div>
          )}

          {validMeters && (
            <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              Utskrift settes i{' '}
              <strong className="text-slate-800">
                {formatScaleLabel(printSettings.scaleDenominator)} ({printSettings.paperSize})
              </strong>{' '}
              basert på disse meterne. Du kan når som helst vise utskriftsrammen for å
              kontrollere at alt kommer med.
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
          >
            Avbryt
          </button>
          <button
            type="submit"
            disabled={!validMeters}
            className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-sm font-semibold"
          >
            {hasBgImage && mode === 'scale-bg' ? 'Skaler underlag' : 'Lagre målestokk'}
          </button>
        </div>
      </form>
    </div>
  );
};
