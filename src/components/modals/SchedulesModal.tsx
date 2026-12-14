import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  FileDown,
  FileSpreadsheet,
  ListChecks,
  Package,
  Printer,
  X,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import {
  buildCircuitSchedule,
  buildProductOrderList,
  exportCircuitScheduleCsv,
  exportCircuitSchedulePdf,
  exportProductOrderCsv,
  exportProductOrderPdf,
  exportScheduleHtml,
} from '../../utils/scheduleUtils';
import { collectRevisionBoards } from '../../utils/boardUtils';

export type ScheduleModalTab = 'circuits' | 'products';

interface SchedulesModalProps {
  open: boolean;
  initialTab: ScheduleModalTab;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const SchedulesModal: React.FC<SchedulesModalProps> = ({
  open,
  initialTab,
  onClose,
  onNotify,
}) => {
  const project = useProjectStore((s) => s.project);
  const [activeTab, setActiveTab] = useState<ScheduleModalTab>(initialTab);
  const [floorFilter, setFloorFilter] = useState<string | 'all'>('all');
  const [boardFilter, setBoardFilter] = useState<string | 'all'>('all');
  const [productFilter, setProductFilter] = useState<'all' | 'with-el' | 'missing-el'>('all');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setCopied(false);
    }
  }, [open, initialTab]);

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

  const allBoards = useMemo(
    () => collectRevisionBoards(activeRevision),
    [activeRevision]
  );

  const circuitRows = useMemo(
    () =>
      buildCircuitSchedule(
        activeRevision,
        project.customSymbols,
        floorFilter,
        boardFilter
      ),
    [activeRevision, project.customSymbols, floorFilter, boardFilter]
  );

  const { products: allProducts, cables } = useMemo(
    () => buildProductOrderList(activeRevision, project.customSymbols, floorFilter),
    [activeRevision, project.customSymbols, floorFilter]
  );

  const filteredProducts = useMemo(() => {
    if (productFilter === 'with-el') return allProducts.filter((p) => p.hasElNumber);
    if (productFilter === 'missing-el') return allProducts.filter((p) => !p.hasElNumber);
    return allProducts;
  }, [allProducts, productFilter]);

  const scopeLabel = useMemo(() => {
    const floorPart =
      floorFilter === 'all'
        ? `Alle etasjer (${sortedFloors.length})`
        : sortedFloors.find((f) => f.id === floorFilter)?.name || 'Aktiv etasje';
    if (activeTab === 'circuits' && boardFilter !== 'all') {
      const boardPart =
        boardFilter === '__NONE__'
          ? 'Uten tildelt skap'
          : allBoards.find((b) => b.id === boardFilter)?.name || 'Valgt skap';
      return `${floorPart} · ${boardPart}`;
    }
    return floorPart;
  }, [activeTab, floorFilter, boardFilter, sortedFloors, allBoards]);

  if (!open) return null;

  const namedCircuitCount = circuitRows.filter((r) => !r.isUnassigned).length;
  const unassignedPoints =
    circuitRows.find((r) => r.isUnassigned)?.totalPoints || 0;
  const totalCircuitPoints = circuitRows.reduce((s, r) => s + r.totalPoints, 0);

  const totalUnits = allProducts.reduce((s, p) => s + p.quantity, 0);
  const withElCount = allProducts.filter((p) => p.hasElNumber).length;
  const missingElCount = allProducts.length - withElCount;

  const handleCopyClipboard = async () => {
    try {
      let text = '';
      if (activeTab === 'circuits') {
        const header = 'Skap / Fordeling\tKursnr\tKursfortegnelse\tEtasje\tUtstyr\tKabel';
        const lines = circuitRows.map(
          (r) =>
            `${r.boardName}\t${r.isUnassigned ? 'Mangler' : r.circuit}\t${r.autoDescription}\t${r.floors.join(
              ', '
            )}\t${r.equipmentCounts.map((e) => `${e.count}x ${e.name}`).join(', ')}\t${
              r.cableTypes.join(', ') || '-'
            }`
        );
        text = [header, ...lines].join('\n');
      } else {
        const header = 'El-nr\tAntall\tProdukt\tPlassering';
        const lines = filteredProducts.map(
          (p) =>
            `${p.elNumber || 'Mangler'}\t${p.quantity}\t${p.productName}\t${p.locations.join(
              ', '
            )}`
        );
        text = [header, ...lines].join('\n');
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onNotify(
        activeTab === 'circuits'
          ? 'Kopierte kurslisten til utklippstavlen (klar for Excel / kursfortegnelse).'
          : 'Kopierte produkt- og bestillingslisten til utklippstavlen.'
      );
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotify('Kunne ikke kopiere automatisk – bruk Excel (CSV)-knappen i stedet.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              {activeTab === 'circuits' ? (
                <ListChecks className="w-4 h-4" />
              ) : (
                <Package className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base text-slate-900 truncate">
                {activeTab === 'circuits'
                  ? 'Kursliste / Kursfortegnelse'
                  : 'Produkt- & Bestillingsliste (El-nr)'}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {project.settings.projectName} · {activeRevision.versionLabel} · {scopeLabel}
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

        {/* Tabs + Filters */}
        <div className="px-5 pt-3 pb-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5 bg-slate-200/70 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('circuits')}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition ${
                activeTab === 'circuits'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListChecks className="w-4 h-4" />
              Kursliste ({namedCircuitCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition ${
                activeTab === 'products'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-4 h-4" />
              Produkt- / Bestillingsliste ({allProducts.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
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

            {activeTab === 'circuits' && allBoards.length > 1 && (
              <>
                <span className="font-semibold text-slate-600">Skap:</span>
                <select
                  value={boardFilter}
                  onChange={(e) => setBoardFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800"
                >
                  <option value="all">Alle skap ({allBoards.length})</option>
                  {allBoards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.floorName})
                    </option>
                  ))}
                  <option value="__NONE__">Uten tildelt skap</option>
                </select>
              </>
            )}

            {activeTab === 'products' && (
              <select
                value={productFilter}
                onChange={(e) =>
                  setProductFilter(e.target.value as 'all' | 'with-el' | 'missing-el')
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800"
              >
                <option value="all">Alle produkter ({allProducts.length})</option>
                <option value="with-el">Kun med El-nr ({withElCount})</option>
                <option value="missing-el">Mangler El-nr ({missingElCount})</option>
              </select>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeTab === 'circuits' ? (
            <>
              {/* KPI bar */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5">
                  <div className="text-lg font-extrabold text-indigo-800">
                    {namedCircuitCount}
                  </div>
                  <div className="text-[11px] font-semibold text-indigo-900/80">
                    Registrerte kurser
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                  <div className="text-lg font-extrabold text-slate-800">
                    {totalCircuitPoints}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-600">
                    Totalt tilkoblede punkter
                  </div>
                </div>
                <div
                  className={`rounded-xl border px-3.5 py-2.5 ${
                    unassignedPoints > 0
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <div
                    className={`text-lg font-extrabold ${
                      unassignedPoints > 0 ? 'text-amber-800' : 'text-emerald-700'
                    }`}
                  >
                    {unassignedPoints}
                  </div>
                  <div
                    className={`text-[11px] font-semibold ${
                      unassignedPoints > 0 ? 'text-amber-900/80' : 'text-emerald-800'
                    }`}
                  >
                    Punkter uten kursnr
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-500">
                Kurslisten henter kursnummer og tilhørende <strong>sikringsskap</strong> automatisk
                fra tilkoblede <strong>kurspekere / kabler / stigepunkt</strong> (eller manuelt valg
                på symbolet), slik at like kursnummer fra ulike skap holdes adskilt.
              </p>

              {circuitRows.length === 0 ? (
                <div className="text-center py-10 border border-dashed border-slate-300 rounded-xl text-sm text-slate-500">
                  Ingen punkter funnet for valgt etasje.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-900 text-white text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 px-3">Kurs</th>
                        <th className="py-2.5 px-3">Kursfortegnelse (Rom & funksjon)</th>
                        <th className="py-2.5 px-3">Etasje</th>
                        <th className="py-2.5 px-3">Utstyr</th>
                        <th className="py-2.5 px-3">Kabel</th>
                        <th className="py-2.5 px-3">Kontroll</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(() => {
                        const showBoardHeaders =
                          allBoards.length > 1 ||
                          new Set(circuitRows.map((r) => r.boardId || '__NONE__')).size > 1;
                        let prevBoardKey: string | null = null;
                        return circuitRows.map((row) => {
                          const bKey = row.boardId || '__NONE__';
                          const showGroupHeader = showBoardHeaders && bKey !== prevBoardKey;
                          prevBoardKey = bKey;
                          return (
                            <React.Fragment key={row.rowKey}>
                              {showGroupHeader && (
                                <tr className="bg-blue-50/80 border-y border-blue-200/80">
                                  <td
                                    colSpan={6}
                                    className="py-2 px-3 text-xs font-bold text-blue-950 uppercase tracking-wide"
                                  >
                                    Fordeling / Skap: {row.boardName}
                                  </td>
                                </tr>
                              )}
                              <tr
                                className={
                                  row.isUnassigned
                                    ? 'bg-amber-50/70'
                                    : 'hover:bg-slate-50/80 bg-white'
                                }
                              >
                                <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                  {row.isUnassigned ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-bold text-xs">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      Mangler
                                    </span>
                                  ) : (
                                    <span className="inline-block px-2.5 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-900 font-extrabold text-xs">
                                      {row.circuit}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 align-top">
                                  <div className="font-bold text-slate-900">
                                    {row.autoDescription}
                                  </div>
                                  {row.rooms.some((r) => r.description) && (
                                    <div className="mt-1 space-y-0.5">
                                      {row.rooms
                                        .filter((r) => r.description)
                                        .map((r) => (
                                          <div
                                            key={r.name}
                                            className="text-[11px] text-slate-500"
                                          >
                                            <strong>{r.name}:</strong> {r.description}
                                          </div>
                                        ))}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 align-top text-xs text-slate-600 whitespace-nowrap">
                                  {row.floors.join(', ')}
                                </td>
                                <td className="py-2.5 px-3 align-top text-xs text-slate-700">
                                  <div className="flex flex-wrap gap-1">
                                    {row.equipmentCounts.map((e) => (
                                      <span
                                        key={e.name}
                                        className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px]"
                                      >
                                        <strong>{e.count}×</strong> {e.name}
                                      </span>
                                    ))}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 align-top text-xs text-slate-600">
                                  {row.cableTypes.length > 0 ? row.cableTypes.join(', ') : '–'}
                                </td>
                                <td className="py-2.5 px-3 align-top text-xs whitespace-nowrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                      row.inspectionSummary.fail > 0
                                        ? 'bg-red-100 text-red-700'
                                        : row.inspectionSummary.pass === row.totalPoints
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {row.inspectionSummary.pass}/{row.totalPoints} OK
                                  </span>
                                </td>
                              </tr>
                            </React.Fragment>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Product KPI bar */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5">
                  <div className="text-lg font-extrabold text-emerald-800">
                    {totalUnits} stk
                  </div>
                  <div className="text-[11px] font-semibold text-emerald-900/80">
                    Totalt antall produkter ({allProducts.length} varelinjer)
                  </div>
                </div>
                <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5">
                  <div className="text-lg font-extrabold text-blue-800">
                    {withElCount}
                  </div>
                  <div className="text-[11px] font-semibold text-blue-900/80">
                    Varelinjer med El-nummer
                  </div>
                </div>
                <div
                  className={`rounded-xl border px-3.5 py-2.5 ${
                    missingElCount > 0
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div
                    className={`text-lg font-extrabold ${
                      missingElCount > 0 ? 'text-amber-800' : 'text-slate-700'
                    }`}
                  >
                    {missingElCount}
                  </div>
                  <div
                    className={`text-[11px] font-semibold ${
                      missingElCount > 0 ? 'text-amber-900/80' : 'text-slate-600'
                    }`}
                  >
                    Mangler El-nummer
                  </div>
                </div>
              </div>

              {filteredProducts.length === 0 ? (
                <div className="text-center py-10 border border-dashed border-slate-300 rounded-xl text-sm text-slate-500">
                  Ingen produkter matcher valgt filter.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-900 text-white text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 px-3">El-nummer</th>
                        <th className="py-2.5 px-3">Produkt / Utstyr</th>
                        <th className="py-2.5 px-3 text-right">Antall</th>
                        <th className="py-2.5 px-3">Kurser</th>
                        <th className="py-2.5 px-3">Plassering (Etasje & rom)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredProducts.map((p) => (
                        <tr
                          key={p.key}
                          className={
                            !p.hasElNumber
                              ? 'bg-amber-50/60'
                              : 'hover:bg-slate-50/80 bg-white'
                          }
                        >
                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            {p.hasElNumber ? (
                              <span className="font-mono font-bold text-slate-900 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                                {p.elNumber}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                                <AlertTriangle className="w-3 h-3" />
                                Mangler El-nr
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-semibold text-slate-900">
                              {p.productName}
                            </div>
                            <div className="text-[11px] text-slate-400">{p.category}</div>
                          </td>
                          <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                            <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-extrabold text-xs">
                              {p.quantity} stk
                            </span>
                          </td>
                          <td className="py-2.5 px-3 align-top text-xs text-slate-600">
                            {p.circuits.length > 0 ? p.circuits.join(', ') : '–'}
                          </td>
                          <td className="py-2.5 px-3 align-top text-xs text-slate-600">
                            {p.locations.join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Estimated cable lengths */}
              {cables.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-slate-800">
                    Estimert kabelforbruk (planmål fra inntegnede forbindelser)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {cables.map((c) => (
                      <div
                        key={`${c.cableType}-${c.installationType}`}
                        className="flex items-center justify-between bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">{c.cableType}</div>
                          <div className="text-[11px] text-slate-500">
                            {c.installationType === 'concealed' ? 'Skjult' : 'Åpen'} ·{' '}
                            {c.segmentCount} strekk
                          </div>
                        </div>
                        <span className="font-bold text-blue-700 text-sm">
                          ca. {c.estimatedMeters.toFixed(1).replace('.', ',')} m
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Tallene er beregnet horisontalt i plan ut fra etasjens målestokk – legg på
                    tillegg for opp-/nedstikk og vertikale føringer ved bestilling.
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Export Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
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
              onClick={() => void handleCopyClipboard()}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs sm:text-sm font-semibold flex items-center gap-1.5"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-600" />
              ) : (
                <ClipboardCopy className="w-4 h-4 text-slate-600" />
              )}
              {copied ? 'Kopiert!' : 'Kopier tabell'}
            </button>

            <button
              type="button"
              onClick={() => {
                const res = exportScheduleHtml(activeTab, project.settings, activeRevision, {
                  circuits: circuitRows,
                  products: filteredProducts,
                  cables,
                  scopeLabel,
                });
                onNotify(res.message);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs sm:text-sm font-semibold flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              Utskrift
            </button>

            <button
              type="button"
              onClick={() => {
                const res =
                  activeTab === 'circuits'
                    ? exportCircuitScheduleCsv(
                        project.settings,
                        activeRevision,
                        circuitRows
                      )
                    : exportProductOrderCsv(
                        project.settings,
                        activeRevision,
                        filteredProducts,
                        cables
                      );
                onNotify(res.message);
              }}
              className="px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-semibold flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              Excel (CSV)
            </button>

            <button
              type="button"
              onClick={() => {
                const res =
                  activeTab === 'circuits'
                    ? exportCircuitSchedulePdf(
                        project.settings,
                        activeRevision,
                        circuitRows,
                        scopeLabel
                      )
                    : exportProductOrderPdf(
                        project.settings,
                        activeRevision,
                        filteredProducts,
                        cables,
                        scopeLabel
                      );
                onNotify(res.message);
              }}
              className={`px-4 py-2 rounded-lg text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm ${
                activeTab === 'circuits'
                  ? 'bg-indigo-600 hover:bg-indigo-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <FileDown className="w-4 h-4" />
              Last ned PDF (A4)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
