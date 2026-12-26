import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import {
  ArrowLeftRight,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  FileCode2,
  FileImage,
  FileText,
  FolderOpen,
  GitCompare,
  Keyboard,
  ListChecks,
  Lock,
  Menu,
  MessageSquarePlus,
  Monitor,
  Moon,
  Package,
  PlusCircle,
  Redo2,
  Save,
  Settings,
  Sparkles,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import {
  getActiveFloorFromRevision,
  useProjectStore,
} from '../../store/useProjectStore';
import { ThemeMode } from '../../types/project';
import { formatScaleLabel, resolvePrintSettings } from '../../utils/printUtils';
import { APP_NAME, APP_REPO_URL, APP_VERSION } from '../../version';
import appLogo from '../../assets/app-logo.png';

interface TopBarProps {
  onOpenSettings: () => void;
  onOpenProjectManager: () => void;
  onOpenLockModal: () => void;
  onOpenShortcuts: () => void;
  onSaveProjectFile: () => void;
  onOpenProjectFile: () => void;
  onExportPng: () => void;
  onExportPdf: () => void;
  onExportDxf: () => void;
  onOpenPhotoReport: () => void;
  onOpenCircuitSchedule: () => void;
  onOpenProductOrderList: () => void;
  onOpenCompleteDoc: () => void;
  onOpenAiWorkflow: (tab?: 'export' | 'import') => void;
  hasUpdateAvailable?: boolean;
  hasUnsavedFileChanges?: boolean;
  onNotify: (msg: string) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenSettings,
  onOpenProjectManager,
  onOpenLockModal,
  onOpenShortcuts,
  onSaveProjectFile,
  onOpenProjectFile,
  onExportPng,
  onExportPdf,
  onExportDxf,
  onOpenPhotoReport,
  onOpenCircuitSchedule,
  onOpenProductOrderList,
  onOpenCompleteDoc,
  onOpenAiWorkflow,
  hasUpdateAvailable,
  hasUnsavedFileChanges = false,
  onNotify,
}) => {
  const project = useProjectStore((s) => s.project);
  const viewSettings = useProjectStore((s) => s.viewSettings);
  const quickCheckMode = useProjectStore((s) => s.quickCheckMode);
  const diffMode = useProjectStore((s) => s.diffMode);

  const setActiveRevision = useProjectStore((s) => s.setActiveRevision);
  const createNewRevision = useProjectStore((s) => s.createNewRevision);
  const openDiffMode = useProjectStore((s) => s.openDiffMode);
  const closeDiffMode = useProjectStore((s) => s.closeDiffMode);
  const updateViewSettings = useProjectStore((s) => s.updateViewSettings);
  const updateSettings = useProjectStore((s) => s.updateSettings);
  const setActiveProgressStep = useProjectStore((s) => s.setActiveProgressStep);
  const setQuickCheckMode = useProjectStore((s) => s.setQuickCheckMode);

  const pastLength = useStore(useProjectStore.temporal, (s) => s.pastStates.length);
  const futureLength = useStore(useProjectStore.temporal, (s) => s.futureStates.length);

  const [openMenu, setOpenMenu] = useState<'view' | 'export' | 'rev' | 'diff' | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [diffFromId, setDiffFromId] = useState<string>('');
  const [diffToId, setDiffToId] = useState<string>('');
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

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

  const isLocked = activeRevision.status === 'approved';
  const canDiff = project.revisions.length >= 2;

  const activeStepProgress = useMemo(() => {
    const stepId = viewSettings.activeProgressStepId;
    if (!stepId) return null;
    const total = activeFloor.symbols.length;
    const done = activeFloor.symbols.filter((s) => s.checklist[stepId]?.completed).length;
    return { done, total };
  }, [viewSettings.activeProgressStepId, activeFloor.symbols]);

  const initDiffSelectors = () => {
    const revs = project.revisions;
    const defaultTo = diffMode.targetRevisionId || activeRevision.id;
    const toIdx = revs.findIndex((r) => r.id === defaultTo);
    const defaultFrom =
      diffMode.baseRevisionId || (toIdx > 0 ? revs[toIdx - 1].id : revs[0].id);
    setDiffFromId(defaultFrom);
    setDiffToId(defaultTo);
  };

  const handleCreateNewRevision = () => {
    const next = createNewRevision();
    onNotify(`Opprettet ${next.versionLabel} som nytt utkast med bevarte punkt-ID-er.`);
  };

  const viewLayerToggles = [
    { key: 'showBackground', label: 'Bakgrunnsunderlag (PDF / innredning)' },
    { key: 'showGrid', label: 'Rutenett' },
    { key: 'showSmartGuides', label: 'Smarte hjelpelinjer (symmetri)' },
    { key: 'lockArchitecture', label: 'Lås bygning (vegg, dør, vindu, rom)' },
    { key: 'showRooms', label: 'Romsoner og romnavn' },
    { key: 'showTextNotes', label: 'Tekst og notater på tegning' },
    { key: 'showSymbolLegend', label: 'Symbolliste på tegning' },
    { key: 'showPrintFrame', label: 'Utskriftsramme (A0–A4)' },
    { key: 'showOriginPoint', label: 'Referansepunkt (⊕)' },
    { key: 'showConnections', label: 'Forbindelser, pekere & stige' },
    { key: 'showConnectionCircuits', label: 'Kursmerking på kabler' },
    { key: 'showCircuit', label: 'Kursmerking på symboler' },
    { key: 'showElNumber', label: 'Varenummer (El-nr)' },
    { key: 'showInspection', label: 'Sluttkontroll-prikk' },
    { key: 'showRevisionClouds', label: 'Revisjonsskyer (Δ)' },
    { key: 'showTitleBlock', label: 'Tittelfelt og revisjonstabell' },
    { key: 'suppressInspectorOnPlace', label: 'Skjul meny ved plassering' },
  ] as const;

  const activePixelsPerMeter = activeFloor.background?.pixelsPerMeter || 80;
  const snapMeters = Number(
    ((viewSettings.snapDistancePx ?? 24) / activePixelsPerMeter).toFixed(2)
  );
  const printSettings = resolvePrintSettings(project.settings);
  const totalRevisionPhotos = activeRevision.floors.reduce(
    (sum, fl) =>
      sum + fl.symbols.reduce((sSum, sym) => sSum + (sym.photos?.length || 0), 0),
    0
  );

  return (
    <>
      <header
        ref={menuContainerRef}
        className="relative min-h-14 safe-top-bar bg-white/88 backdrop-blur-md border-b border-slate-200/80 sm:px-4 flex items-center justify-between gap-2 z-40 shrink-0 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        {/* Left: Brand & Project title */}
        <div className="flex items-center gap-2 min-w-0 flex-1 max-w-[360px]">
          <div className="w-8 h-8 rounded-lg bg-white keep-light-surface border border-slate-200/90 flex items-center justify-center shrink-0 shadow-xs p-1">
            <img
              src={appLogo}
              alt={APP_NAME}
              className="w-full h-full object-contain"
            />
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-left min-w-0 group"
            title="Åpne prosjektinnstillinger"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-bold text-slate-900 text-sm tracking-tight whitespace-nowrap shrink-0">
                {APP_NAME}
              </span>
              <span className="hidden lg:inline text-slate-300 shrink-0">|</span>
              <span className="hidden lg:inline text-sm font-medium text-slate-700 truncate max-w-[150px] xl:max-w-[190px] group-hover:text-blue-600">
                {project.settings.projectName}
              </span>
            </div>
            <div className="hidden sm:block text-[11px] text-slate-500 truncate max-w-[180px] xl:max-w-[220px]">
              {project.settings.companyName || `v${APP_VERSION}`}
              {project.settings.projectNumber ? ` · #${project.settings.projectNumber}` : ''}
            </div>
          </button>
          <button
            type="button"
            onClick={onOpenProjectManager}
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-700 hover:text-blue-700 text-xs font-semibold whitespace-nowrap shrink-0 transition ml-1"
            title={
              hasUnsavedFileChanges
                ? 'Ulagrede endringer siden siste lagring til fil/mappe – trykk Ctrl+S eller åpne Prosjekter'
                : 'Prosjektadministrator – åpne prosjekter og koble lokal mappe (Ctrl+O)'
            }
          >
            <FolderOpen
              className={`w-4 h-4 shrink-0 transition-colors ${
                hasUnsavedFileChanges ? 'text-red-600' : 'text-blue-600'
              }`}
            />
            <span className="hidden xl:inline">Prosjekter</span>
          </button>
        </div>

        {/* MOBILE RIGHT CONTROLS (< md): Spacious & crystal clear — Revision pill + Undo + Meny */}
        <div className="flex md:hidden items-center gap-1.5 shrink-0">
          {/* Compact Revision Badge */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'rev' ? null : 'rev')}
              className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-semibold transition ${
                isLocked
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isLocked ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span>{activeRevision.versionLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
            </button>

            {openMenu === 'rev' && (
              <div
                style={{ top: 'calc(4rem + env(safe-area-inset-top, 0px))' }}
                className="fixed right-3 w-72 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/90 py-1.5 z-50"
              >
                <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Velg revisjon
                </div>
                <div className="max-h-60 overflow-y-auto">
                  {project.revisions.map((rev) => {
                    const active = rev.id === activeRevision.id;
                    return (
                      <button
                        key={rev.id}
                        type="button"
                        onClick={() => {
                          setActiveRevision(rev.id);
                          setOpenMenu(null);
                        }}
                        className={`w-full px-3 py-2.5 text-left flex items-start justify-between gap-2 hover:bg-slate-50 transition ${
                          active ? 'bg-blue-50/70' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-sm text-slate-900">
                              {rev.versionLabel}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                                rev.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {rev.status === 'approved' ? 'GODKJENT' : 'UTKAST'}
                            </span>
                          </div>
                          {rev.changeDescription && (
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {rev.changeDescription}
                            </p>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {rev.floors.reduce((sum, f) => sum + f.symbols.length, 0)} pkt
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Quick Undo button on mobile */}
          <button
            type="button"
            disabled={pastLength === 0}
            onClick={() => useProjectStore.temporal.getState().undo()}
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-35"
            title="Angre"
          >
            <Undo2 className="w-4 h-4" />
          </button>

          {/* Clear "Meny" drawer button */}
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              if (canDiff) initDiffSelectors();
              setMobileDrawerOpen(true);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold shadow-sm transition ${
              diffMode.enabled || quickCheckMode
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <Menu className="w-4 h-4" />
            <span>Meny</span>
          </button>
        </div>

        {/* DESKTOP CENTER CONTROLS (md+): Undo/Redo + Revision + Lock + Diff */}
        <div className="hidden md:flex items-center gap-1.5 shrink-0">
          <div className="flex items-center h-9 bg-slate-100 rounded-lg p-0.5 border border-slate-200 shrink-0">
            <button
              type="button"
              disabled={pastLength === 0}
              onClick={() => useProjectStore.temporal.getState().undo()}
              className="h-full px-1.5 rounded-md text-slate-700 hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent transition flex items-center justify-center"
              title="Angre (Ctrl+Z)"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={futureLength === 0}
              onClick={() => useProjectStore.temporal.getState().redo()}
              className="h-full px-1.5 rounded-md text-slate-700 hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent transition flex items-center justify-center"
              title="Gjør om (Ctrl+Y)"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Revision Selector Dropdown */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'rev' ? null : 'rev')}
              className={`h-9 flex items-center gap-1.5 px-2.5 rounded-lg border text-sm font-medium whitespace-nowrap shrink-0 transition ${
                isLocked
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isLocked ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span>{activeRevision.versionLabel}</span>
              <span className="hidden xl:inline text-[11px] opacity-80">
                ({isLocked ? 'Godkjent' : 'Utkast'})
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" />
            </button>

            {openMenu === 'rev' && (
              <div className="absolute right-0 mt-1.5 w-72 max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/90 py-1.5 z-50">
                <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Revisjoner i prosjektet
                </div>
                <div className="max-h-60 overflow-y-auto">
                  {project.revisions.map((rev) => {
                    const active = rev.id === activeRevision.id;
                    return (
                      <button
                        key={rev.id}
                        type="button"
                        onClick={() => {
                          setActiveRevision(rev.id);
                          setOpenMenu(null);
                        }}
                        className={`w-full px-3 py-2 text-left flex items-start justify-between gap-2 hover:bg-slate-50 transition ${
                          active ? 'bg-blue-50/70' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-sm text-slate-900">
                              {rev.versionLabel}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                                rev.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {rev.status === 'approved' ? 'GODKJENT' : 'UTKAST'}
                            </span>
                          </div>
                          {rev.changeDescription && (
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {rev.changeDescription}
                            </p>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {rev.floors.reduce((sum, f) => sum + f.symbols.length, 0)} pkt
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {!isLocked ? (
            <button
              type="button"
              onClick={onOpenLockModal}
              className="h-9 flex items-center gap-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 shadow-sm transition"
              title="Lås gjeldende revisjon som godkjent"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">Lås som godkjent</span>
              <span className="lg:hidden">Lås</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCreateNewRevision}
              className="h-9 flex items-center gap-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 shadow-sm transition"
              title="Klon låst tegning til nytt utkast med bevarte symbol-ID-er"
            >
              <PlusCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">Ny revisjon</span>
              <span className="lg:hidden">Ny rev</span>
            </button>
          )}

          {/* Diff version selector popover */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!canDiff) {
                  onNotify(
                    'Lås gjeldende revisjon og opprett en ny revisjon først for å sammenligne versjoner.'
                  );
                  return;
                }
                if (openMenu === 'diff') {
                  setOpenMenu(null);
                } else {
                  initDiffSelectors();
                  setOpenMenu('diff');
                }
              }}
              className={`h-9 flex items-center gap-1.5 px-2.5 rounded-lg border text-sm font-medium whitespace-nowrap shrink-0 transition ${
                diffMode.enabled
                  ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                  : canDiff
                  ? 'bg-white/90 border-slate-200 text-slate-700 hover:bg-slate-50'
                  : 'bg-slate-50/80 border-slate-200 text-slate-400 cursor-not-allowed'
              }`}
              title={
                canDiff
                  ? 'Velg hvilke versjoner du vil sammenligne og hent ut endringsrapport'
                  : 'Krever minst to revisjoner for å sammenligne'
              }
            >
              <GitCompare className="w-4 h-4" />
              <span className="hidden xl:inline">
                {diffMode.enabled ? 'Sammenligner' : 'Sammenlign'}
              </span>
              {canDiff && <ChevronDown className="w-3.5 h-3.5 opacity-75" />}
            </button>

            {openMenu === 'diff' && canDiff && (
              <div className="absolute right-0 mt-1.5 w-80 max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/90 p-3.5 z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Sammenlign versjoner
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const prevFrom = diffFromId;
                      setDiffFromId(diffToId);
                      setDiffToId(prevFrom);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                    title="Bytt Fra og Til"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Bytt
                  </button>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Grunnlag (Fra versjon)
                    </label>
                    <select
                      value={diffFromId}
                      onChange={(e) => setDiffFromId(e.target.value)}
                      className="w-full text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                    >
                      {project.revisions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.versionLabel} ({r.status === 'approved' ? 'Godkjent' : 'Utkast'})
                          {r.changeDescription ? ` – ${r.changeDescription}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Sammenlign mot (Til versjon)
                    </label>
                    <select
                      value={diffToId}
                      onChange={(e) => setDiffToId(e.target.value)}
                      className="w-full text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                    >
                      {project.revisions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.versionLabel} ({r.status === 'approved' ? 'Godkjent' : 'Utkast'})
                          {r.changeDescription ? ` – ${r.changeDescription}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {diffFromId === diffToId && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    Velg to ulike revisjoner for å se endringer.
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  {diffMode.enabled && (
                    <button
                      type="button"
                      onClick={() => {
                        closeDiffMode();
                        setOpenMenu(null);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                      Avslutt
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!diffFromId || !diffToId || diffFromId === diffToId}
                    onClick={() => {
                      openDiffMode(diffFromId, diffToId);
                      setOpenMenu(null);
                    }}
                    className="flex-1 py-1.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-40"
                  >
                    {diffMode.enabled ? 'Oppdater sammenligning' : 'Start sammenligning'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* DESKTOP RIGHT CONTROLS (md+): View, Export, Shortcuts, Settings */}
        <div className="hidden md:flex items-center gap-1.5 shrink-0">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'view' ? null : 'view')}
              className={`h-9 flex items-center gap-1.5 px-2.5 rounded-lg border text-sm font-medium whitespace-nowrap shrink-0 transition ${
                viewSettings.showProgress || quickCheckMode
                  ? 'bg-blue-50 border-blue-300 text-blue-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
              title="Visningslag og fremdriftsmodus"
            >
              <Eye className="w-4 h-4" />
              <span>Visning</span>
              {quickCheckMode && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              )}
            </button>

            {openMenu === 'view' && (
              <div className="absolute right-0 mt-1.5 w-72 max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/90 p-3 z-50 space-y-3">
                <div className="pb-2.5 border-b border-slate-200/80">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Utseende (Mørk modus)
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200/80">
                    {(
                      [
                        { id: 'system', label: 'Auto', Icon: Monitor },
                        { id: 'light', label: 'Lys', Icon: Sun },
                        { id: 'dark', label: 'Mørk', Icon: Moon },
                      ] as const
                    ).map(({ id, label, Icon }) => {
                      const active = (viewSettings.themeMode ?? 'system') === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => updateViewSettings({ themeMode: id as ThemeMode })}
                          className={`flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-semibold transition ${
                            active
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'text-slate-600 hover:bg-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <label className="mt-2 flex items-center justify-between gap-2 px-1 py-1 rounded-lg hover:bg-slate-50 cursor-pointer">
                    <span className="text-xs font-medium text-slate-700">
                      Mørkt tegnebrett
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(viewSettings.darkCanvas)}
                      onChange={(e) =>
                        updateViewSettings({ darkCanvas: e.target.checked })
                      }
                      className="rounded accent-blue-600"
                    />
                  </label>
                  {viewSettings.darkCanvas && (
                    <label className="flex items-center justify-between gap-2 px-1 py-1 rounded-lg hover:bg-slate-50 cursor-pointer">
                      <span className="text-[11px] text-slate-500">
                        Inverter bakgrunns-PDF/bilde
                      </span>
                      <input
                        type="checkbox"
                        checked={viewSettings.invertBackgroundInDarkCanvas !== false}
                        onChange={(e) =>
                          updateViewSettings({
                            invertBackgroundInDarkCanvas: e.target.checked,
                          })
                        }
                        className="rounded accent-blue-600"
                      />
                    </label>
                  )}
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Visningslag på tegning
                  </div>
                  <div className="space-y-1 text-sm">
                    {viewLayerToggles.map(({ key, label }) => {
                      const checked =
                        key === 'showSmartGuides' ||
                        key === 'showTextNotes' ||
                        key === 'showBackground'
                          ? viewSettings[key] !== false
                          : Boolean(viewSettings[key]);
                      return (
                        <label
                          key={key}
                          className="flex items-center justify-between py-1 px-1.5 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="text-slate-700 text-xs">{label}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              updateViewSettings({ [key]: e.target.checked })
                            }
                            className="w-4 h-4 rounded accent-blue-600"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Snap-avstand til vegg
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={Number((80 / activePixelsPerMeter).toFixed(2))}
                        step={0.05}
                        value={snapMeters}
                        onChange={(e) => {
                          const m = Number(e.target.value);
                          if (!Number.isFinite(m)) return;
                          const px = Math.max(
                            0,
                            Math.min(80, Math.round(m * activePixelsPerMeter))
                          );
                          updateViewSettings({ snapDistancePx: px });
                        }}
                        className="w-16 px-1.5 py-0.5 text-xs font-semibold text-right border border-slate-300 rounded bg-white"
                      />
                      <span className="text-[11px] text-slate-500">m</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={2}
                    value={viewSettings.snapDistancePx ?? 24}
                    onChange={(e) =>
                      updateViewSettings({ snapDistancePx: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>0,00 m (Av)</span>
                    <span>
                      {(24 / activePixelsPerMeter).toFixed(2).replace('.', ',')} m (Std)
                    </span>
                    <span>
                      {(80 / activePixelsPerMeter).toFixed(2).replace('.', ',')} m
                    </span>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Symbolstørrelse (prosjekt)
                    </span>
                    <span className="text-xs font-bold text-slate-800 tabular-nums">
                      {Math.round((project.settings.symbolScale ?? 1) * 100)} %
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.05}
                    value={project.settings.symbolScale ?? 1}
                    onChange={(e) =>
                      updateSettings({ symbolScale: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                  <div className="grid grid-cols-4 gap-1 mt-1.5">
                    {[0.65, 0.8, 1.0, 1.25].map((sc) => {
                      const active =
                        Math.abs((project.settings.symbolScale ?? 1) - sc) < 0.01;
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => updateSettings({ symbolScale: sc })}
                          className={`py-1 rounded-lg border text-[10px] font-bold transition ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {Math.round(sc * 100)} %
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Fremdriftsmodus
                    </span>
                    {activeStepProgress && (
                      <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                        {activeStepProgress.done}/{activeStepProgress.total} OK
                      </span>
                    )}
                  </div>

                  <select
                    value={viewSettings.activeProgressStepId || ''}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      setActiveProgressStep(val);
                      if (!val) updateViewSettings({ showProgress: false });
                    }}
                    className="w-full text-sm border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Av (vis ikke fremdriftsringer)</option>
                    {project.settings.checklistSteps.map((step) => (
                      <option key={step.id} value={step.id}>
                        {step.label}
                      </option>
                    ))}
                  </select>

                  <label className="mt-2.5 flex items-start gap-2.5 p-2 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isLocked}
                      checked={quickCheckMode}
                      onChange={(e) => setQuickCheckMode(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-emerald-600"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-slate-800 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Hurtigavkryssing
                      </div>
                      <p className="text-slate-500 leading-snug mt-0.5">
                        Klikk/trykk rett på symbolene i tegningen for å huke av valgt punkt.
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'export' ? null : 'export')}
              className="h-9 flex items-center gap-1.5 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium whitespace-nowrap shrink-0 transition"
              title="Eksporter tegning"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Eksporter</span>
            </button>

            {openMenu === 'export' && (
              <div className="absolute right-0 mt-1.5 w-80 max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/90 py-1.5 z-50">
                <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Prosjektfil (Sikkerhetskopi / Deling)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenProjectManager();
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-blue-50/70 flex items-start gap-2.5 border-b border-slate-100"
                >
                  <FolderOpen className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Prosjektadministrator (Lokal mappe)…
                    </div>
                    <div className="text-xs text-slate-500">
                      Administrer prosjekter og koble til lokal prosjektmappe
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onSaveProjectFile();
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5"
                >
                  <Save className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Lagre prosjektfil (.installasjonsplan.json)
                    </div>
                    <div className="text-xs text-slate-500">
                      Lagrer alle etasjer, revisjoner, PDF-er og målinger
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenProjectFile();
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5 border-b border-slate-100"
                >
                  <FolderOpen className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-800">
                      Åpne prosjektfil…
                    </div>
                    <div className="text-xs text-slate-500">
                      Last inn et tidligere lagret Installasjonsplan-prosjekt
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenAiWorkflow('export');
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-blue-50/60 flex items-start gap-2.5 border-b border-slate-100"
                >
                  <Sparkles className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      KI-assistent (Eksporter / Importer)…
                    </div>
                    <div className="text-xs text-slate-500">
                      Lag koordinatbilde + oppdragsfil for valgfri KI og importer svar tilbake
                    </div>
                  </div>
                </button>

                <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Samlet dokumentasjon &amp; tegninger
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenCompleteDoc();
                  }}
                  className="w-full px-3 py-2.5 text-left bg-blue-50/70 hover:bg-blue-100/70 flex items-start gap-2.5 border-b border-blue-100"
                >
                  <BookOpen className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-blue-950">
                      Samlet dokumentasjon (PDF)…
                    </div>
                    <div className="text-xs text-blue-800/80">
                      Forside, tegninger pr. etasje, sluttkontroll, kursliste, varmekabel, bilder &amp; revisjoner
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onExportPng();
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5"
                >
                  <FileImage className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-800">
                      Eksporter bilde (PNG)
                    </div>
                    <div className="text-xs text-slate-500">
                      Høyoppløselig PNG inkl. tittelfelt og aktiv visning
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onExportPdf();
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5"
                >
                  <FileText className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      Eksporter PDF ({printSettings.paperSize} · {formatScaleLabel(printSettings.scaleDenominator)})
                    </div>
                    <div className="text-xs text-slate-500">
                      Velg A0–A4, målestokk (1:100), flytt arkramme & punktliste
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenCircuitSchedule();
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5"
                >
                  <ListChecks className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Kursliste (Kursfortegnelse)
                    </div>
                    <div className="text-xs text-slate-500">
                      Tabell per kurs med rom, utstyr og kabel (PDF / Excel)
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenProductOrderList();
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5"
                >
                  <Package className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Produkt- &amp; Bestillingsliste
                    </div>
                    <div className="text-xs text-slate-500">
                      Summert per El-nummer med antall stk og kabelmål
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenPhotoReport();
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5"
                >
                  <Camera className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      Bildedokumentasjonsrapport
                      {totalRevisionPhotos > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold">
                          {totalRevisionPhotos}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      PDF/utskrift av alle bilder med byggskisse & plassering
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onExportDxf();
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5"
                >
                  <FileCode2 className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Eksporter DXF (AutoCAD / CAD)
                    </div>
                    <div className="text-xs text-slate-500">
                      Skalerte vektorlag i millimeter (vegger, symbolblokker, kabler &amp; rom)
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenShortcuts}
            className="h-9 w-9 flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shrink-0 transition"
            title="Tastatursnarveier (?)"
          >
            <Keyboard className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="relative h-9 w-9 flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shrink-0 transition"
            title={`Prosjektinnstillinger, logo, sjekkliste og versjon (v${APP_VERSION})`}
          >
            <Settings className="w-4 h-4" />
            {hasUpdateAvailable && (
              <span
                className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-blue-600 ring-2 ring-white"
                title="Ny versjon tilgjengelig"
              />
            )}
          </button>
        </div>
      </header>

      {/* MOBILE FULL-LABEL MENU DRAWER (< md) */}
      {mobileDrawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex justify-end">
          <div className="w-[88vw] max-w-sm bg-white/95 backdrop-blur-md h-full shadow-2xl flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="px-4 py-3.5 safe-top-bar border-b border-slate-200/80 flex items-center justify-between gap-2 bg-slate-50/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white keep-light-surface border border-slate-200/90 flex items-center justify-center shrink-0 shadow-xs p-1">
                  <img
                    src={appLogo}
                    alt={APP_NAME}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 truncate">
                    {project.settings.projectName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {activeRevision.versionLabel} ({isLocked ? 'Godkjent' : 'Utkast'}) ·{' '}
                    {activeFloor.name}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-2 rounded-lg hover:bg-slate-200 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Primary Revision & History Actions */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Revisjon & Handlinger
                </div>

                {!isLocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      onOpenLockModal();
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm"
                  >
                    <Lock className="w-4 h-4" />
                    Lås {activeRevision.versionLabel} som godkjent
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      handleCreateNewRevision();
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Opprett ny revisjon
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={pastLength === 0}
                    onClick={() => useProjectStore.temporal.getState().undo()}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-40"
                  >
                    <Undo2 className="w-4 h-4" />
                    Angre
                  </button>
                  <button
                    type="button"
                    disabled={futureLength === 0}
                    onClick={() => useProjectStore.temporal.getState().redo()}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-40"
                  >
                    <Redo2 className="w-4 h-4" />
                    Gjør om
                  </button>
                </div>

                {/* Diff comparison inside mobile drawer */}
                {canDiff && (
                  <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <GitCompare className="w-4 h-4 text-blue-600" />
                        Sammenlign versjoner
                      </span>
                      {diffMode.enabled && (
                        <button
                          type="button"
                          onClick={() => {
                            closeDiffMode();
                            setMobileDrawerOpen(false);
                          }}
                          className="text-[11px] font-semibold text-blue-700 underline"
                        >
                          Avslutt sammenligning
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={diffFromId}
                        onChange={(e) => setDiffFromId(e.target.value)}
                        className="text-xs font-medium border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                      >
                        {project.revisions.map((r) => (
                          <option key={r.id} value={r.id}>
                            Fra: {r.versionLabel}
                          </option>
                        ))}
                      </select>
                      <select
                        value={diffToId}
                        onChange={(e) => setDiffToId(e.target.value)}
                        className="text-xs font-medium border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                      >
                        {project.revisions.map((r) => (
                          <option key={r.id} value={r.id}>
                            Til: {r.versionLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={!diffFromId || !diffToId || diffFromId === diffToId}
                      onClick={() => {
                        openDiffMode(diffFromId, diffToId);
                        setMobileDrawerOpen(false);
                      }}
                      className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-40"
                    >
                      Start sammenligning & rapport
                    </button>
                  </div>
                )}
              </div>

              {/* Fremdriftsmodus & Hurtigavkryssing */}
              <div className="space-y-2 border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Fremdriftsmodus
                  </span>
                  {activeStepProgress && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                      {activeStepProgress.done}/{activeStepProgress.total} OK
                    </span>
                  )}
                </div>
                <select
                  value={viewSettings.activeProgressStepId || ''}
                  onChange={(e) => {
                    const val = e.target.value || null;
                    setActiveProgressStep(val);
                    if (!val) updateViewSettings({ showProgress: false });
                  }}
                  className="w-full text-sm border border-slate-300 rounded-xl px-3 py-2 bg-white text-slate-800"
                >
                  <option value="">Av (vis ikke fremdriftsringer)</option>
                  {project.settings.checklistSteps.map((step) => (
                    <option key={step.id} value={step.id}>
                      {step.label}
                    </option>
                  ))}
                </select>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={quickCheckMode}
                    onChange={(e) => setQuickCheckMode(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-emerald-600"
                  />
                  <div className="text-xs">
                    <div className="font-semibold text-slate-800">Hurtigavkryssing</div>
                    <p className="text-slate-500 mt-0.5">
                      Trykk rett på symboler for å huke av valgt sjekklistepunkt.
                    </p>
                  </div>
                </label>
              </div>

              {/* Utseende (Mørk modus) */}
              <div className="space-y-2 border-t border-slate-200 pt-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Utseende (Mørk modus)
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
                  {(
                    [
                      { id: 'system', label: 'Auto', Icon: Monitor },
                      { id: 'light', label: 'Lys', Icon: Sun },
                      { id: 'dark', label: 'Mørk', Icon: Moon },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const active = (viewSettings.themeMode ?? 'system') === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateViewSettings({ themeMode: id as ThemeMode })}
                        className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
                          active
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {label}
                      </button>
                    );
                  })}
                </div>
                <label className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-slate-50 cursor-pointer">
                  <div>
                    <div className="text-sm text-slate-700">Mørkt tegnebrett</div>
                    <div className="text-[11px] text-slate-500">
                      Utskrift og PDF-eksport blir alltid vanlig svart-hvitt
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(viewSettings.darkCanvas)}
                    onChange={(e) =>
                      updateViewSettings({ darkCanvas: e.target.checked })
                    }
                    className="w-4 h-4 rounded accent-blue-600 shrink-0"
                  />
                </label>
                {viewSettings.darkCanvas && (
                  <label className="flex items-center justify-between py-1 px-2 rounded-lg hover:bg-slate-50 cursor-pointer">
                    <span className="text-xs text-slate-600">
                      Inverter bakgrunns-PDF/bilde
                    </span>
                    <input
                      type="checkbox"
                      checked={viewSettings.invertBackgroundInDarkCanvas !== false}
                      onChange={(e) =>
                        updateViewSettings({
                          invertBackgroundInDarkCanvas: e.target.checked,
                        })
                      }
                      className="w-4 h-4 rounded accent-blue-600 shrink-0"
                    />
                  </label>
                )}
              </div>

              {/* Visningslag & Snap-avstand */}
              <div className="space-y-2 border-t border-slate-200 pt-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Visningslag & Snapping
                </div>
                <div className="space-y-1">
                  {viewLayerToggles.map(({ key, label }) => {
                    const checked =
                      key === 'showSmartGuides' ||
                      key === 'showTextNotes' ||
                      key === 'showBackground'
                        ? viewSettings[key] !== false
                        : Boolean(viewSettings[key]);
                    return (
                      <label
                        key={key}
                        className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <span className="text-sm text-slate-700">{label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            updateViewSettings({ [key]: e.target.checked })
                          }
                          className="w-4 h-4 rounded accent-blue-600"
                        />
                      </label>
                    );
                  })}
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Snap-avstand til vegg</span>
                    <span>{snapMeters.toFixed(2).replace('.', ',')} m</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={2}
                    value={viewSettings.snapDistancePx ?? 24}
                    onChange={(e) =>
                      updateViewSettings({ snapDistancePx: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Symbolstørrelse (prosjekt)</span>
                    <span>{Math.round((project.settings.symbolScale ?? 1) * 100)} %</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.05}
                    value={project.settings.symbolScale ?? 1}
                    onChange={(e) =>
                      updateSettings({ symbolScale: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                  <div className="grid grid-cols-4 gap-1">
                    {[0.65, 0.8, 1.0, 1.25].map((sc) => {
                      const active =
                        Math.abs((project.settings.symbolScale ?? 1) - sc) < 0.01;
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => updateSettings({ symbolScale: sc })}
                          className={`py-1 rounded-lg border text-[10px] font-bold transition ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {Math.round(sc * 100)} %
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Export & Project Files */}
              <div className="space-y-2 border-t border-slate-200 pt-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Prosjekter & Lokal mappe
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenProjectManager();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold flex items-center gap-2.5 shadow-sm"
                >
                  <FolderOpen className="w-4 h-4 text-blue-300" />
                  Prosjektadministrator (Mine prosjekter)
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      onSaveProjectFile();
                    }}
                    className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <Save className="w-4 h-4" />
                    Lagre fil
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      onOpenProjectFile();
                    }}
                    className="py-2.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <FolderOpen className="w-4 h-4 text-amber-600" />
                    Åpne fil
                  </button>
                </div>

                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 pt-2">
                  Eksport & Prosjekt
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenAiWorkflow('export');
                  }}
                  className="w-full py-2.5 px-3 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-950 text-sm font-bold flex items-center gap-2.5"
                >
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  KI-assistent (Eksporter / Importer)…
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenCompleteDoc();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center gap-2.5 shadow-sm"
                >
                  <BookOpen className="w-4 h-4" />
                  Samlet dokumentasjon (PDF)…
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onExportPng();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center gap-2.5"
                >
                  <FileImage className="w-4 h-4 text-slate-500" />
                  Eksporter bilde (PNG)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onExportPdf();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center justify-between"
                >
                  <span className="flex items-center gap-2.5">
                    <FileText className="w-4 h-4 text-slate-500" />
                    Eksporter PDF (A0–A4)
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                    {printSettings.paperSize} · {formatScaleLabel(printSettings.scaleDenominator)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenCircuitSchedule();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center gap-2.5"
                >
                  <ListChecks className="w-4 h-4 text-slate-500" />
                  Kursliste (Fortegnelse)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenProductOrderList();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center gap-2.5"
                >
                  <Package className="w-4 h-4 text-slate-500" />
                  Produkt- / Bestillingsliste
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenPhotoReport();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center justify-between"
                >
                  <span className="flex items-center gap-2.5">
                    <Camera className="w-4 h-4 text-slate-500" />
                    Bilderapport (med skisse)
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold">
                    {totalRevisionPhotos}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onExportDxf();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center gap-2.5"
                >
                  <FileCode2 className="w-4 h-4 text-slate-500" />
                  Eksporter DXF (AutoCAD / CAD)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-900 flex items-center gap-2.5"
                >
                  <Settings className="w-4 h-4 text-slate-600" />
                  Prosjektinnstillinger & Logo
                </button>
                <a
                  href={`${APP_REPO_URL}/issues/new`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200/90 bg-white hover:bg-blue-50 hover:border-blue-300 text-xs font-semibold text-slate-600 hover:text-blue-700 flex items-center gap-2.5 transition"
                >
                  <MessageSquarePlus className="w-4 h-4 text-slate-500 shrink-0" />
                  Rapporter feil eller forbedringsforslag
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
