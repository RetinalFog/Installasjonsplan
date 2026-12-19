import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Crosshair,
  Download,
  FileSpreadsheet,
  GitCompare,
  MinusCircle,
  Pencil,
  PlusCircle,
  Printer,
  Sparkles,
  X,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import {
  computeRevisionDiff,
  generateSuggestedRevisionCloudsAcrossFloors,
} from '../../utils/diffUtils';
import { exportDiffReportCsv, exportDiffReportHtml } from '../../utils/exportUtils';

interface DiffReportPanelProps {
  onNotify?: (msg: string) => void;
}

export const DiffReportPanel: React.FC<DiffReportPanelProps> = ({ onNotify }) => {
  const project = useProjectStore((s) => s.project);
  const diffMode = useProjectStore((s) => s.diffMode);
  const setDiffRevisions = useProjectStore((s) => s.setDiffRevisions);
  const closeDiffMode = useProjectStore((s) => s.closeDiffMode);
  const setActiveFloor = useProjectStore((s) => s.setActiveFloor);
  const requestStageFocus = useProjectStore((s) => s.requestStageFocus);
  const addRevisionCloudsAcrossFloors = useProjectStore(
    (s) => s.addRevisionCloudsAcrossFloors
  );

  const [copied, setCopied] = useState(false);

  const diffResult = useMemo(() => {
    if (!diffMode.enabled || !diffMode.baseRevisionId || !diffMode.targetRevisionId) {
      return null;
    }
    const baseRev = project.revisions.find((r) => r.id === diffMode.baseRevisionId);
    const targetRev = project.revisions.find((r) => r.id === diffMode.targetRevisionId);
    if (!baseRev || !targetRev) return null;
    return computeRevisionDiff(baseRev, targetRev, project.customSymbols);
  }, [diffMode, project.revisions, project.customSymbols]);

  if (!diffMode.enabled || !diffResult) return null;

  const addedCount = diffResult.items.filter((i) => i.kind === 'added').length;
  const removedCount = diffResult.items.filter((i) => i.kind === 'removed').length;
  const modifiedCount = diffResult.items.filter(
    (i) => i.kind === 'modified' || i.kind === 'moved'
  ).length;

  const handleCopySummary = async () => {
    const lines: string[] = [
      `Tilleggsrapport – ${project.settings.projectName}`,
      `Sammenligning: ${diffResult.baseRevision.versionLabel} → ${diffResult.targetRevision.versionLabel}`,
      '',
      'Summering per symboltype:',
    ];
    for (const s of diffResult.summaries) {
      if (s.added > 0) lines.push(`+${s.added} stk ${s.symbolName}`);
      if (s.removed > 0) lines.push(`-${s.removed} stk ${s.symbolName}`);
      if (s.modified > 0) lines.push(`~${s.modified} stk ${s.symbolName} (endret/flyttet)`);
    }
    if (diffResult.items.length === 0) {
      lines.push('Ingen endringer registrert.');
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const canSuggestCloudsOnTarget =
    diffResult.targetRevision.id === project.activeRevisionId &&
    diffResult.targetRevision.status === 'draft' &&
    diffResult.items.length > 0;

  const handleAutoSuggestClouds = () => {
    const suggested = generateSuggestedRevisionCloudsAcrossFloors(
      diffResult.baseRevision,
      diffResult.targetRevision,
      project.customSymbols,
      false
    );
    if (suggested.totalClouds === 0) return;
    const count = addRevisionCloudsAcrossFloors(suggested.cloudsByFloor);
    closeDiffMode();
    onNotify?.(
      `Opprettet ${count} forslag til revisjonssky${count > 1 ? 'er' : ''} (${suggested.affectedFloorNames.join(
        ', '
      )}). Dra eller skaler skyene for å tilpasse!`
    );
  };

  return (
    <aside className="fixed inset-x-0 bottom-0 safe-bottom-sheet h-[56vh] [@media(max-height:640px)]:h-[78dvh] lg:static lg:h-full lg:[@media(max-height:640px)]:h-full lg:w-96 bg-white/88 backdrop-blur-md lg:bg-white/90 border-t lg:border-t-0 lg:border-l border-slate-200/80 flex flex-col [@media(max-height:640px)]:overflow-y-auto overscroll-contain z-30 shadow-2xl lg:shadow-none rounded-t-2xl lg:rounded-none shrink-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200/80 bg-blue-50/50 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-100/80 text-blue-600 flex items-center justify-center shrink-0">
            <GitCompare className="w-4 h-4" />
          </div>
          <h2 className="font-bold text-sm text-slate-900">
            Tilleggsrapport & Sammenligning
          </h2>
        </div>
        <button
          type="button"
          onClick={closeDiffMode}
          className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 transition"
          title="Lukk sammenligning"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Revision Pickers with swap button */}
      <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-end gap-1.5 shrink-0">
        <div className="flex-1 min-w-0">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            Grunnlag (Fra)
          </label>
          <select
            value={diffMode.baseRevisionId || ''}
            onChange={(e) =>
              setDiffRevisions(e.target.value, diffMode.targetRevisionId || e.target.value)
            }
            className="w-full text-xs font-medium border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
          >
            {project.revisions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.versionLabel} ({r.status === 'approved' ? 'Godkjent' : 'Utkast'})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            if (diffMode.baseRevisionId && diffMode.targetRevisionId) {
              setDiffRevisions(diffMode.targetRevisionId, diffMode.baseRevisionId);
            }
          }}
          className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 shrink-0"
          title="Bytt Fra / Til-versjon"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
        </button>

        <div className="flex-1 min-w-0">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            Ny tegning (Til)
          </label>
          <select
            value={diffMode.targetRevisionId || ''}
            onChange={(e) =>
              setDiffRevisions(diffMode.baseRevisionId || e.target.value, e.target.value)
            }
            className="w-full text-xs font-medium border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
          >
            {project.revisions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.versionLabel} ({r.status === 'approved' ? 'Godkjent' : 'Utkast'})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Report Export Actions */}
      <div className="px-3 py-2.5 border-b border-slate-200 bg-white space-y-1.5 shrink-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Hent ut endringsrapport ({diffResult.baseRevision.versionLabel} →{' '}
          {diffResult.targetRevision.versionLabel})
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              const res = exportDiffReportHtml(project.settings, diffResult, 'print');
              onNotify?.(res.message);
            }}
            className="py-1.5 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center justify-center gap-1 transition"
            title="Åpne utskriftsklar rapport (Lagre som PDF)"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF / Utskrift
          </button>
          <button
            type="button"
            onClick={() => {
              const res = exportDiffReportCsv(project.settings, diffResult);
              onNotify?.(res.message);
            }}
            className="py-1.5 px-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition"
            title="Last ned semikolon-separert CSV for Excel"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Excel (CSV)
          </button>
          <button
            type="button"
            onClick={() => {
              const res = exportDiffReportHtml(project.settings, diffResult, 'download');
              onNotify?.(res.message);
            }}
            className="py-1.5 px-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition"
            title="Last ned frittstående HTML-rapportfil"
          >
            <Download className="w-3.5 h-3.5 text-blue-600" />
            HTML-fil
          </button>
        </div>
        {canSuggestCloudsOnTarget && (
          <button
            type="button"
            onClick={handleAutoSuggestClouds}
            className="w-full py-1.5 px-2.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Foreslå revisjonsskyer på {diffResult.targetRevision.versionLabel}
          </button>
        )}
      </div>

      {/* KPI pills */}
      <div className="px-3 py-2.5 border-b border-slate-200 grid grid-cols-3 gap-2 text-center shrink-0">
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 py-1.5">
          <div className="text-base font-bold text-emerald-700">+{addedCount}</div>
          <div className="text-[10px] font-medium text-emerald-800">Lagt til</div>
        </div>
        <div className="rounded-lg bg-red-50 border border-red-200 py-1.5">
          <div className="text-base font-bold text-red-700">-{removedCount}</div>
          <div className="text-[10px] font-medium text-red-800">Fjernet</div>
        </div>
        <div className="rounded-lg bg-orange-50 border border-orange-200 py-1.5">
          <div className="text-base font-bold text-orange-700">{modifiedCount}</div>
          <div className="text-[10px] font-medium text-orange-800">Endret/flyttet</div>
        </div>
      </div>

      {/* Scrollable Report Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain [@media(max-height:640px)]:overflow-visible [@media(max-height:640px)]:flex-none p-3 space-y-4">
        {/* Summary per symbol type */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Summering per symboltype
            </h3>
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Kopiert!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Kopier til faktura
                </>
              )}
            </button>
          </div>

          {diffResult.summaries.length === 0 ? (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
              Ingen forskjeller mellom valgte revisjoner.
            </div>
          ) : (
            <div className="space-y-1.5">
              {diffResult.summaries.map((sum) => (
                <div
                  key={sum.symbolTypeId}
                  className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                >
                  <span className="font-medium text-slate-800 truncate pr-2">
                    {sum.symbolName}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {sum.added > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                        +{sum.added} stk
                      </span>
                    )}
                    {sum.removed > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-bold">
                        -{sum.removed} stk
                      </span>
                    )}
                    {sum.modified > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 font-semibold">
                        ~{sum.modified}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Per-floor quick breakdown (when multiple floors) */}
        {diffResult.floorSummaries.length > 1 && (
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Endringer per etasje
            </h3>
            <div className="space-y-1">
              {diffResult.floorSummaries.map((fs) => (
                <button
                  key={fs.floorId}
                  type="button"
                  onClick={() => setActiveFloor(fs.floorId)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs transition ${
                    project.activeFloorId === fs.floorId
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-900 font-semibold'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{fs.floorName}</span>
                  <span className="text-[11px] text-slate-500">
                    {fs.items.length === 0
                      ? 'Ingen endringer'
                      : `+${fs.added} / -${fs.removed} / ~${fs.modified}`}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Detailed clickable change log */}
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Detaljert endringslogg ({diffResult.items.length})
          </h3>

          {diffResult.items.length === 0 ? (
            <p className="text-xs text-slate-400">
              Endre, legg til eller fjern punkter i den nye revisjonen for å se dem her.
            </p>
          ) : (
            <div className="space-y-1.5">
              {diffResult.items.map((item) => {
                const icon =
                  item.kind === 'added' ? (
                    <PlusCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : item.kind === 'removed' ? (
                    <MinusCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  ) : (
                    <Pencil className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                  );

                return (
                  <button
                    key={`${item.floorId}-${item.kind}-${item.id}`}
                    type="button"
                    onClick={() => {
                      if (project.activeFloorId !== item.floorId) {
                        setActiveFloor(item.floorId);
                      }
                      requestStageFocus(item.x, item.y, 1.6);
                    }}
                    className="w-full text-left p-2.5 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition flex items-start gap-2 group"
                  >
                    {icon}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {item.symbolName}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                            {item.floorName}
                          </span>
                          <Crosshair className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600" />
                        </div>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {item.changes.map((chg, idx) => (
                          <span
                            key={idx}
                            className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700"
                          >
                            {chg}
                          </span>
                        ))}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
