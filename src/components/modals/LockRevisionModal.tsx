import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Cloud, Lock, Sparkles, X } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import {
  findPreviousApprovedRevision,
  generateSuggestedRevisionCloudsAcrossFloors,
} from '../../utils/diffUtils';

interface LockRevisionModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const LockRevisionModal: React.FC<LockRevisionModalProps> = ({
  open,
  onClose,
  onNotify,
}) => {
  const project = useProjectStore((s) => s.project);
  const lockActiveRevision = useProjectStore((s) => s.lockActiveRevision);
  const addRevisionCloudsAcrossFloors = useProjectStore(
    (s) => s.addRevisionCloudsAcrossFloors
  );
  const setActiveTool = useProjectStore((s) => s.setActiveTool);

  const activeRev =
    project.revisions.find((r) => r.id === project.activeRevisionId) ||
    project.revisions[project.revisions.length - 1];

  const [description, setDescription] = useState(
    activeRev.changeDescription || ''
  );
  const [approvedBy, setApprovedBy] = useState(project.settings.drawnBy || '');
  const [autoGenerateOnApprove, setAutoGenerateOnApprove] = useState(false);

  const prevApproved = useMemo(
    () => findPreviousApprovedRevision(project.revisions, activeRev.id),
    [project.revisions, activeRev.id]
  );

  const totalExistingClouds = useMemo(
    () => activeRev.floors.reduce((sum, f) => sum + f.revisionClouds.length, 0),
    [activeRev.floors]
  );

  const missingInfo = useMemo(() => {
    if (!prevApproved) return null;
    return generateSuggestedRevisionCloudsAcrossFloors(
      prevApproved,
      activeRev,
      project.customSymbols,
      true
    );
  }, [prevApproved, activeRev, project.customSymbols]);

  const missingCloudsReminder = Boolean(
    prevApproved && missingInfo && missingInfo.totalClouds > 0
  );

  useEffect(() => {
    if (open) {
      setDescription(activeRev.changeDescription || '');
      setApprovedBy(project.settings.drawnBy || '');
      setAutoGenerateOnApprove(false);
    }
  }, [open, activeRev.id, activeRev.changeDescription, project.settings.drawnBy]);

  if (!open) return null;

  const handleGenerateAndCustomize = () => {
    if (!missingInfo || missingInfo.totalClouds === 0) return;
    const count = addRevisionCloudsAcrossFloors(missingInfo.cloudsByFloor);
    setActiveTool('select');
    onClose();
    onNotify(
      `Opprettet ${count} forslag til revisjonssky${count > 1 ? 'er' : ''} (${missingInfo.affectedFloorNames.join(
        ', '
      )}). Dra eller skaler med hjørnehåndtaket før du godkjenner!`
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let generatedCount = 0;
    if (
      autoGenerateOnApprove &&
      missingCloudsReminder &&
      missingInfo &&
      missingInfo.totalClouds > 0
    ) {
      generatedCount = addRevisionCloudsAcrossFloors(missingInfo.cloudsByFloor);
    }

    lockActiveRevision(
      description.trim() || 'Godkjent tegningsgrunnlag',
      approvedBy.trim() || project.settings.drawnBy
    );
    onNotify(
      generatedCount > 0
        ? `La automatisk til ${generatedCount} revisjonssky${
            generatedCount > 1 ? 'er' : ''
          } og låste ${activeRev.versionLabel} som GODKJENT for alle etasjer.`
        : `${activeRev.versionLabel} er låst som GODKJENT (alle etasjer) og lagt til i revisjonstabellen.`
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-slate-900">
              Lås {activeRev.versionLabel} som godkjent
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
          {missingCloudsReminder && prevApproved && missingInfo && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950 space-y-1">
                  <div className="font-bold text-sm">
                    Påminnelse: Revisjonsskyer mangler
                  </div>
                  <p className="leading-relaxed">
                    Det er oppdaget{' '}
                    <strong>
                      {missingInfo.changedPointCount} endring
                      {missingInfo.changedPointCount > 1 ? 'er' : ''}
                    </strong>{' '}
                    siden <strong>{prevApproved.versionLabel}</strong> i{' '}
                    <strong>{missingInfo.affectedFloorNames.join(', ')}</strong> uten
                    revisjonsskyer (samlet i{' '}
                    <strong>
                      {missingInfo.totalClouds} område
                      {missingInfo.totalClouds > 1 ? 'r' : ''}
                    </strong>
                    ). Vil du generere skyer automatisk?
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleGenerateAndCustomize}
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Legg ut {missingInfo.totalClouds} sky
                  {missingInfo.totalClouds > 1 ? 'er' : ''} og tilpass først
                </button>
                <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-amber-200 text-xs font-medium text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoGenerateOnApprove}
                    onChange={(e) => setAutoGenerateOnApprove(e.target.checked)}
                    className="w-4 h-4 rounded accent-red-600"
                  />
                  <span>Generer automatisk ved godkjenning</span>
                </label>
              </div>
            </div>
          )}

          {prevApproved && totalExistingClouds > 0 && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 flex items-center gap-2 text-xs text-emerald-800">
              <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>
                  {totalExistingClouds} revisjonssky
                  {totalExistingClouds > 1 ? 'er' : ''}
                </strong>{' '}
                er registrert på tvers av etasjene i denne revisjonen.
              </span>
            </div>
          )}

          <p className="text-xs text-slate-600 leading-relaxed">
            Låsing gjelder alle {activeRev.floors.length} etasjer i prosjektet. Revisjonen blir skrivebeskyttet og oppført i tittelfeltets revisjonstabell.
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Endringsbeskrivelse (vises i tittelfeltet)
            </label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="f.eks. Tillegg 1 – ekstra stikk i 1. etasje og downlights i 2. etasje"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Godkjent av
            </label>
            <input
              type="text"
              value={approvedBy}
              onChange={(e) => setApprovedBy(e.target.value)}
              placeholder="Navn på installatør / saksbehandler"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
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
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-1.5"
          >
            <Lock className="w-4 h-4" />
            {autoGenerateOnApprove && missingCloudsReminder
              ? 'Generer skyer og lås'
              : 'Lås som godkjent'}
          </button>
        </div>
      </form>
    </div>
  );
};
