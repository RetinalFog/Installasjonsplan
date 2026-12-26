import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type Konva from 'konva';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  ExternalLink,
  PanelLeft,
  PanelRight,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getActiveFloorFromRevision,
  normalizeProjectData,
  useProjectStore,
} from './store/useProjectStore';
import { TopBar } from './components/layout/TopBar';
import { FloorBar } from './components/layout/FloorBar';
import { LeftToolbar } from './components/toolbar/LeftToolbar';
import { CanvasStage } from './components/canvas/CanvasStage';
import { InspectorPanel } from './components/inspector/InspectorPanel';
import { DiffReportPanel } from './components/diff/DiffReportPanel';
import { ProjectSettingsModal } from './components/modals/ProjectSettingsModal';
import {
  FolderSaveConflict,
  NewerFileWarningInfo,
  ProjectManagerModal,
} from './components/modals/ProjectManagerModal';
import { CustomSymbolModal } from './components/modals/CustomSymbolModal';
import { LockRevisionModal } from './components/modals/LockRevisionModal';
import { BackgroundUploadModal } from './components/modals/BackgroundUploadModal';
import {
  ScaleCalibrationModal,
  ScaleCalibrationRequest,
} from './components/modals/ScaleCalibrationModal';
import { PdfExportModal } from './components/modals/PdfExportModal';
import { PhotoReportModal } from './components/modals/PhotoReportModal';
import {
  ScheduleModalTab,
  SchedulesModal,
} from './components/modals/SchedulesModal';
import { CompleteDocumentationModal } from './components/modals/CompleteDocumentationModal';
import { AiModalTab, AiWorkflowModal } from './components/modals/AiWorkflowModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import {
  buildConflictCopyFileName,
  buildProjectFileName,
  createVectorExportPayload,
  exportMultiSheetDrawingsToPdf,
  exportProjectToFile,
  exportStageToPdf,
  exportStageToPng,
  exportToDxf,
  PdfDrawingExportScope,
  readProjectFileWithMeta,
} from './utils/exportUtils';
import { resolvePrintSettings } from './utils/printUtils';
import { computeRevisionDiff } from './utils/diffUtils';
import {
  getConnectedFolderStatus,
  getLastActiveLibraryProject,
  saveProjectToLibrary,
  writeProjectToLocalFolder,
} from './utils/projectLibrary';
import {
  checkForAppUpdate,
  getDismissedUpdateVersion,
  setDismissedUpdateVersion,
  VersionCheckResult,
} from './utils/versionCheck';
import { APP_VERSION, PROJECT_SCHEMA_VERSION } from './version';

export const App: React.FC = () => {
  const stageRef = useRef<Konva.Stage | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);

  const project = useProjectStore((s) => s.project);
  const themeMode = useProjectStore((s) => s.viewSettings.themeMode ?? 'system');
  const diffMode = useProjectStore((s) => s.diffMode);
  const selectedEntity = useProjectStore((s) => s.selectedEntity);
  const selectedSymbolIds = useProjectStore((s) => s.selectedSymbolIds);
  const hasSelection = Boolean(selectedEntity || selectedSymbolIds.length > 0);
  const storageWarning = useProjectStore((s) => s.storageWarning);
  const dismissStorageWarning = useProjectStore((s) => s.dismissStorageWarning);
  const aiImportBackup = useProjectStore((s) => s.aiImportBackup);
  const undoLastAiImport = useProjectStore((s) => s.undoLastAiImport);
  const dismissAiImportBackup = useProjectStore((s) => s.dismissAiImportBackup);
  const loadProjectData = useProjectStore((s) => s.loadProjectData);
  const updateViewSettings = useProjectStore((s) => s.updateViewSettings);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [projectManagerOpen, setProjectManagerOpen] = useState(false);
  const [customSymbolOpen, setCustomSymbolOpen] = useState(false);
  const [updateResult, setUpdateResult] = useState<VersionCheckResult | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [newerFileWarning, setNewerFileWarning] = useState<NewerFileWarningInfo | null>(null);
  const [folderConflict, setFolderConflict] = useState<FolderSaveConflict | null>(null);
  const [projectHydrated, setProjectHydrated] = useState(false);
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [backgroundModalOpen, setBackgroundModalOpen] = useState(false);
  const [pdfExportModalOpen, setPdfExportModalOpen] = useState(false);
  const [photoReportModalOpen, setPhotoReportModalOpen] = useState(false);
  const [completeDocModalOpen, setCompleteDocModalOpen] = useState(false);
  const [aiModal, setAiModal] = useState<{ open: boolean; tab: AiModalTab }>({
    open: false,
    tab: 'export',
  });
  const [schedulesModal, setSchedulesModal] = useState<{
    open: boolean;
    tab: ScheduleModalTab;
  }>({ open: false, tab: 'circuits' });
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [scaleRequest, setScaleRequest] = useState<ScaleCalibrationRequest | null>(null);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [hasUnsavedFileChanges, setHasUnsavedFileChanges] = useState(false);
  const lastFileSavedProjectRef = useRef<typeof project | null>(null);

  const markProjectFileSaved = useCallback((savedProject?: typeof project) => {
    lastFileSavedProjectRef.current = savedProject ?? useProjectStore.getState().project;
    setHasUnsavedFileChanges(false);
  }, []);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 5200);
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

  const activeDiffResult = useMemo(() => {
    if (!diffMode.enabled || !diffMode.baseRevisionId || !diffMode.targetRevisionId) {
      return null;
    }
    const baseRev = project.revisions.find((r) => r.id === diffMode.baseRevisionId);
    const targetRev = project.revisions.find((r) => r.id === diffMode.targetRevisionId);
    if (!baseRev || !targetRev) return null;
    return computeRevisionDiff(baseRev, targetRev, project.customSymbols);
  }, [diffMode, project.revisions, project.customSymbols]);

  const handleSaveProjectFile = useCallback(() => {
    const res = exportProjectToFile(project);
    if (res.status === 'exported') {
      markProjectFileSaved(project);
    }
    notify(res.message);
  }, [project, notify, markProjectFileSaved]);

  const handleQuickSave = useCallback(async () => {
    const folderStatus = await getConnectedFolderStatus();
    if (folderStatus.connected && !folderStatus.needsPermission) {
      const res = await writeProjectToLocalFolder(project);
      if (res.conflict && res.fileName && res.suggestedCopyName) {
        setFolderConflict({
          fileName: res.fileName,
          conflictReason: res.conflictReason || 'modified-externally',
          diskLastModified: res.diskLastModified,
          suggestedCopyName: res.suggestedCopyName,
          folderName: folderStatus.folderName,
        });
        return;
      }
      if (res.ok) {
        markProjectFileSaved(project);
        const dedup =
          res.deduplicatedSavedRefs && res.deduplicatedSavedRefs > 0
            ? ` · ${res.deduplicatedSavedRefs} dupliserte bilder/PDF-er spart`
            : '';
        notify(`Lagret til lokal mappe «${folderStatus.folderName}»: ${res.fileName}${dedup}`);
        return;
      }
    }
    handleSaveProjectFile();
  }, [project, handleSaveProjectFile, notify, markProjectFileSaved]);

  const handleResolveFolderConflict = useCallback(
    async (mode: 'copy' | 'overwrite') => {
      if (!folderConflict) return;
      const target = folderConflict;
      setFolderConflict(null);
      const res = await writeProjectToLocalFolder(project, {
        preferredFileName:
          mode === 'copy' ? target.suggestedCopyName : target.fileName,
        forceOverwrite: mode === 'overwrite',
      });
      if (res.ok) {
        markProjectFileSaved(project);
        notify(
          mode === 'copy'
            ? `Lagret ny kopi i lokal mappe: ${res.fileName}`
            : `Overskrev fil i lokal mappe: ${res.fileName}`
        );
      } else {
        notify(res.error || 'Kunne ikke lagre fil til lokal mappe.');
      }
    },
    [folderConflict, project, notify, markProjectFileSaved]
  );

  // 1. Async hydrate active project from IndexedDB (with seamless migration from legacy localStorage)
  const didHydrateLibraryRef = useRef(false);
  const lastSavedProjectRef = useRef<typeof project | null>(null);
  useEffect(() => {
    if (didHydrateLibraryRef.current) return;
    didHydrateLibraryRef.current = true;
    (async () => {
      try {
        const savedActive = await getLastActiveLibraryProject();
        if (savedActive) {
          const normalized = normalizeProjectData(savedActive);
          const temporal = useProjectStore.temporal.getState();
          temporal.pause();
          loadProjectData(normalized);
          temporal.clear();
          temporal.resume();
          lastSavedProjectRef.current = normalized;
          markProjectFileSaved(normalized);
        } else {
          const current = useProjectStore.getState().project;
          await saveProjectToLibrary(current);
          lastSavedProjectRef.current = current;
          markProjectFileSaved(current);
        }
      } finally {
        setProjectHydrated(true);
      }
    })();
  }, [loadProjectData]);

  // 2. Debounced async IndexedDB auto-save (0 ms main-thread stall) + immediate flush on tab hide/close
  useEffect(() => {
    if (!projectHydrated) return;
    if (lastSavedProjectRef.current === project) return;

    const persistNow = async () => {
      const latest = useProjectStore.getState().project;
      if (lastSavedProjectRef.current === latest) return;
      const saved = await saveProjectToLibrary(latest);
      if (saved) {
        lastSavedProjectRef.current = latest;
        if (useProjectStore.getState().storageWarning) {
          dismissStorageWarning();
        }
      } else {
        useProjectStore.setState({
          storageWarning:
            'Kunne ikke autolagre til lokal database (IndexedDB). Bruk «Lagre prosjektfil» før du lukker fanen.',
        });
      }
    };

    const timer = window.setTimeout(() => {
      void persistNow();
    }, 500);

    const handleVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        window.clearTimeout(timer);
        void persistNow();
      }
    };

    const handlePageHide = () => {
      window.clearTimeout(timer);
      void persistNow();
    };

    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [project, projectHydrated, dismissStorageWarning]);

  // 2.5 Track unsaved project edits vs last file/folder save (reminds user to back up / save)
  useEffect(() => {
    if (!projectHydrated) return;
    const prev = lastFileSavedProjectRef.current;
    if (!prev || prev.id !== project.id) {
      lastFileSavedProjectRef.current = project;
      setHasUnsavedFileChanges(false);
      return;
    }
    const dataChanged =
      prev.revisions !== project.revisions ||
      prev.settings !== project.settings ||
      prev.customSymbols !== project.customSymbols;
    if (dataChanged) {
      setHasUnsavedFileChanges(true);
    }
  }, [project, projectHydrated]);

  // 3. Silent version check on startup (never nags offline or on private repo)
  useEffect(() => {
    let active = true;
    (async () => {
      const res = await checkForAppUpdate();
      if (!active) return;
      setUpdateResult(res);
      if (
        res.status === 'update-available' &&
        res.latestVersion &&
        getDismissedUpdateVersion() === res.latestVersion
      ) {
        setUpdateBannerDismissed(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // 3.5 Sync Light / Dark / System theme to <html>, theme-color meta, and Android status bar
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      const isDark =
        themeMode === 'dark' || (themeMode === 'system' && Boolean(mq?.matches));
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';

      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', isDark ? '#0f172a' : '#ffffff');
      }

      const androidUi = (
        window as Window & {
          AndroidSystemUi?: { setDarkTheme?: (dark: boolean) => void };
        }
      ).AndroidSystemUi;
      if (androidUi?.setDarkTheme) {
        try {
          androidUi.setDarkTheme(isDark);
        } catch {
          // Ignore WebView bridge timing issues
        }
      }
    };

    applyTheme();
    if (!mq) return;
    const onChange = () => applyTheme();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, [themeMode]);

  // 4. Global Ctrl+S (save to local folder or file) & Ctrl+O (open Project Manager)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 's') {
        e.preventDefault();
        void handleQuickSave();
      } else if (k === 'o') {
        e.preventDefault();
        setProjectManagerOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleQuickSave]);

  const handleTriggerOpenProjectFile = useCallback(() => {
    projectFileInputRef.current?.click();
  }, []);

  const handleProjectFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await readProjectFileWithMeta(file);
      const normalized = normalizeProjectData(parsed.project);
      await saveProjectToLibrary(normalized);
      if (parsed.meta.isNewerSchema || parsed.meta.isNewerApp) {
        setNewerFileWarning({
          fileName: file.name,
          appVersion: parsed.meta.appVersion || parsed.meta.minAppVersion,
          schemaVersion: parsed.meta.schemaVersion,
        });
      } else {
        setNewerFileWarning(null);
      }
      loadProjectData(normalized);
      markProjectFileSaved(normalized);
      notify(
        `Åpnet prosjekt «${normalized.settings.projectName}» (${normalized.revisions.length} revisjon${
          normalized.revisions.length > 1 ? 'er' : ''
        }).`
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Kunne ikke åpne prosjektfilen. Sjekk at filen er en gyldig .installasjonsplan.json.'
      );
    }
  };

  const handleExportPng = async () => {
    const storeApi = useProjectStore.getState();
    const wasDarkCanvas = Boolean(storeApi.viewSettings.darkCanvas);
    try {
      if (wasDarkCanvas) {
        storeApi.setExportForceLightCanvas(true);
        await new Promise<void>((resolve) => {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => window.setTimeout(resolve, 100));
          });
        });
      }
      const rev = activeDiffResult ? activeDiffResult.targetRevision : activeRevision;
      const fl = getActiveFloorFromRevision(rev, project.activeFloorId);
      const result = exportStageToPng(stageRef.current, {
        projectName: project.settings.projectName,
        floorName: fl.name,
        versionLabel: rev.versionLabel,
        isDiffMode: Boolean(activeDiffResult),
        pixelRatio: 2,
      });
      notify(result.message);
    } finally {
      if (wasDarkCanvas) {
        useProjectStore.getState().setExportForceLightCanvas(false);
      }
    }
  };

  const handleOpenPdfModal = () => {
    setPdfExportModalOpen(true);
  };

  const handleConfirmExportPdf = async (
    scope: PdfDrawingExportScope,
    onProgress?: (current: number, total: number, label: string) => void
  ) => {
    const rev = activeDiffResult ? activeDiffResult.targetRevision : activeRevision;
    const fl = getActiveFloorFromRevision(rev, project.activeFloorId);
    const printSettings = resolvePrintSettings(project.settings);
    const wantTitleBlock = printSettings.includeTitleBlock !== false;
    const wantSymbolLegend = printSettings.includeSymbolLegend !== false;
    const wantBackground = printSettings.includeBackground !== false;

    const storeApi = useProjectStore.getState();
    const wasDarkCanvas = Boolean(storeApi.viewSettings.darkCanvas);
    const prevShowTitleBlock = storeApi.viewSettings.showTitleBlock;
    const prevShowSymbolLegend = storeApi.viewSettings.showSymbolLegend;
    const prevShowBackground = storeApi.viewSettings.showBackground !== false;
    const needsLayerToggle =
      prevShowTitleBlock !== wantTitleBlock ||
      prevShowSymbolLegend !== wantSymbolLegend ||
      prevShowBackground !== wantBackground;

    const waitForStagePaint = () =>
      new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            window.setTimeout(resolve, 140);
          });
        });
      });

    // Fast path: single floor & single revision
    if (!scope.includeAllFloors && !scope.includeAllRevisions) {
      const prevSelected = storeApi.selectedEntity;
      try {
        storeApi.setSelectedEntity(null);
        if (wasDarkCanvas) {
          storeApi.setExportForceLightCanvas(true);
        }
        if (needsLayerToggle) {
          storeApi.updateViewSettings({
            showTitleBlock: wantTitleBlock,
            showSymbolLegend: wantSymbolLegend,
            showBackground: wantBackground,
          });
        }
        if (needsLayerToggle || prevSelected || wasDarkCanvas) {
          await waitForStagePaint();
        }
        const payload = createVectorExportPayload(
          project.settings,
          rev,
          fl,
          project.revisions,
          project.customSymbols,
          activeDiffResult
        );
        const result = exportStageToPdf(stageRef.current, payload, {
          printSettings,
          showTitleBlock: wantTitleBlock,
          isDiffMode: Boolean(activeDiffResult),
        });
        notify(result.message);
      } finally {
        if (wasDarkCanvas) {
          useProjectStore.getState().setExportForceLightCanvas(false);
        }
        if (needsLayerToggle) {
          useProjectStore.getState().updateViewSettings({
            showTitleBlock: prevShowTitleBlock,
            showSymbolLegend: prevShowSymbolLegend,
            showBackground: prevShowBackground,
          });
        }
        if (prevSelected) {
          useProjectStore.getState().setSelectedEntity(prevSelected);
        }
      }
      return;
    }

    // Multi-sheet path: iterate revisions (newest first) & floors cleanly without polluting Undo history
    const temporalApi = useProjectStore.temporal.getState();
    const prevRevisionId = storeApi.project.activeRevisionId;
    const prevFloorId = storeApi.project.activeFloorId;
    const prevSelected = storeApi.selectedEntity;
    const prevDiffMode = { ...storeApi.diffMode };

    temporalApi.pause();
    try {
      storeApi.setSelectedEntity(null);
      if (wasDarkCanvas) {
        storeApi.setExportForceLightCanvas(true);
      }
      if (needsLayerToggle) {
        storeApi.updateViewSettings({
          showTitleBlock: wantTitleBlock,
          showSymbolLegend: wantSymbolLegend,
          showBackground: wantBackground,
        });
      }
      if (scope.includeAllRevisions && prevDiffMode.enabled) {
        storeApi.closeDiffMode();
      }

      const result = await exportMultiSheetDrawingsToPdf({
        settings: project.settings,
        allRevisions: project.revisions,
        activeRevision: rev,
        activeFloorId: fl.id,
        customSymbols: project.customSymbols,
        scope,
        showTitleBlock: wantTitleBlock,
        isDiffMode: Boolean(activeDiffResult) && !scope.includeAllRevisions,
        onProgress,
        prepareSheet: async (revisionId, floorId) => {
          const cur = useProjectStore.getState();
          if (cur.project.activeRevisionId !== revisionId) {
            cur.setActiveRevision(revisionId);
          }
          const afterRev = useProjectStore.getState();
          if (afterRev.project.activeFloorId !== floorId) {
            afterRev.setActiveFloor(floorId);
          }
          await waitForStagePaint();
          return stageRef.current;
        },
      });
      notify(result.message);
    } finally {
      if (wasDarkCanvas) {
        useProjectStore.getState().setExportForceLightCanvas(false);
      }
      const cur = useProjectStore.getState();
      if (cur.project.activeRevisionId !== prevRevisionId) {
        cur.setActiveRevision(prevRevisionId);
      }
      if (useProjectStore.getState().project.activeFloorId !== prevFloorId) {
        useProjectStore.getState().setActiveFloor(prevFloorId);
      }
      if (needsLayerToggle) {
        useProjectStore.getState().updateViewSettings({
          showTitleBlock: prevShowTitleBlock,
          showSymbolLegend: prevShowSymbolLegend,
          showBackground: prevShowBackground,
        });
      }
      if (prevDiffMode.enabled && scope.includeAllRevisions) {
        useProjectStore
          .getState()
          .openDiffMode(
            prevDiffMode.baseRevisionId || undefined,
            prevDiffMode.targetRevisionId || undefined
          );
      }
      useProjectStore.getState().setSelectedEntity(prevSelected);
      temporalApi.resume();
    }
  };

  const handleShowPrintFrameOnCanvas = () => {
    updateViewSettings({ showPrintFrame: true });
    notify(
      'Utskriftsramme vises på tegningen. Dra i den blå topplisten eller rammen for å flytte arket, og bruk «Tilpass» for å se hele arket.'
    );
  };

  const handleExportDxf = () => {
    const rev = activeDiffResult ? activeDiffResult.targetRevision : activeRevision;
    const fl = getActiveFloorFromRevision(rev, project.activeFloorId);
    const payload = createVectorExportPayload(
      project.settings,
      rev,
      fl,
      project.revisions,
      project.customSymbols,
      activeDiffResult
    );
    const result = exportToDxf(payload);
    notify(result.message);
  };

  void activeFloor;

  if (!projectHydrated) {
    return (
      <div className="h-[100dvh] w-screen flex items-center justify-center bg-slate-100 text-slate-500 text-xs font-medium">
        Laster prosjekt…
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-screen flex flex-col bg-slate-100 overflow-hidden">
      {/* Hidden file input for opening .installasjonsplan.json project files */}
      <input
        ref={projectFileInputRef}
        type="file"
        accept=".json,.installasjonsplan.json,application/json"
        onChange={handleProjectFileSelected}
        className="hidden"
      />

      <TopBar
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenProjectManager={() => setProjectManagerOpen(true)}
        onOpenLockModal={() => setLockModalOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onSaveProjectFile={handleSaveProjectFile}
        onOpenProjectFile={handleTriggerOpenProjectFile}
        onExportPng={handleExportPng}
        onExportPdf={handleOpenPdfModal}
        onExportDxf={handleExportDxf}
        onOpenPhotoReport={() => setPhotoReportModalOpen(true)}
        onOpenCircuitSchedule={() => setSchedulesModal({ open: true, tab: 'circuits' })}
        onOpenProductOrderList={() => setSchedulesModal({ open: true, tab: 'products' })}
        onOpenCompleteDoc={() => setCompleteDocModalOpen(true)}
        onOpenAiWorkflow={(tab = 'export') => setAiModal({ open: true, tab })}
        hasUpdateAvailable={updateResult?.status === 'update-available'}
        hasUnsavedFileChanges={hasUnsavedFileChanges}
        onNotify={notify}
      />

      <FloorBar onNotify={notify} />

      {/* Update recommendation banner when a newer app version is detected */}
      {updateResult?.status === 'update-available' && !updateBannerDismissed && (
        <div className="bg-blue-600 text-white px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs z-20 shrink-0 shadow-xs">
          <div className="flex items-center gap-2 min-w-0">
            <ArrowUpCircle className="w-4 h-4 text-blue-100 shrink-0" />
            <span className="font-semibold leading-snug truncate">
              Ny versjon av Installasjonsplan tilgjengelig: v{updateResult.latestVersion} (du bruker v{APP_VERSION})
              {updateResult.notes ? ` · ${updateResult.notes}` : ''}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {updateResult.canReloadToUpdate ? (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-2.5 py-1 rounded-lg bg-white text-blue-700 hover:bg-blue-50 font-bold inline-flex items-center gap-1 transition"
              >
                Oppdater nå
              </button>
            ) : (
              updateResult.downloadUrl && (
                <a
                  href={updateResult.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-white text-blue-700 hover:bg-blue-50 font-bold inline-flex items-center gap-1 transition"
                >
                  Last ned oppdatering
                  <ExternalLink className="w-3 h-3" />
                </a>
              )
            )}
            <button
              type="button"
              onClick={() => {
                if (updateResult.latestVersion) {
                  setDismissedUpdateVersion(updateResult.latestVersion);
                }
                setUpdateBannerDismissed(true);
              }}
              className="p-1 rounded hover:bg-blue-700 text-blue-100 hover:text-white transition"
              title="Skjul til neste versjon"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Warning banner when user opens a file saved by a newer app/schema version */}
      {newerFileWarning && (
        <div className="bg-amber-50 border-b border-amber-300 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 z-20 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-medium leading-snug">
              <strong>Nyere filformat oppdaget:</strong>{' '}
              {newerFileWarning.fileName ? `«${newerFileWarning.fileName}» ` : 'Prosjektfilen '}
              ble lagret i{' '}
              {newerFileWarning.appVersion
                ? `Installasjonsplan v${newerFileWarning.appVersion}`
                : 'en nyere versjon'}{' '}
              (skjema v{newerFileWarning.schemaVersion}, denne appen er v{APP_VERSION} / skjema v
              {PROJECT_SCHEMA_VERSION}). Oppdater appen før du overskriver filen for å unngå at nye data går tapt.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const copyName = buildConflictCopyFileName(
                  newerFileWarning.fileName || buildProjectFileName(project, false)
                );
                const res = exportProjectToFile(project, { suggestedFileName: copyName });
                notify(res.message);
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1"
            >
              <Save className="w-3.5 h-3.5" />
              Lagre som ny kopi…
            </button>
            <button
              type="button"
              onClick={() => setNewerFileWarning(null)}
              className="p-1 rounded hover:bg-amber-100 text-amber-800"
              title="Lukk varsel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 1-Click Rollback Banner after an AI import so user can inspect and instantly undo if unhappy */}
      {aiImportBackup && (
        <div className="bg-blue-50/95 backdrop-blur-md border-b border-blue-200 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950 z-20 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="font-semibold leading-snug truncate">
              KI-forslag importert til {aiImportBackup.targetRevisionLabel} ({aiImportBackup.floorName}):{' '}
              <span className="font-normal text-blue-900/85">{aiImportBackup.summary}</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const res = undoLastAiImport();
                if (res) {
                  notify(
                    `Angret KI-import! Tilbake til ${res.restoredRevisionLabel} (${res.floorName}).`
                  );
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1 shadow-sm transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Angre KI-import
            </button>
            <button
              type="button"
              onClick={dismissAiImportBackup}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-100 border border-blue-200 text-blue-900 font-semibold transition"
              title="Godta KI-endringen og lukk dette båndet"
            >
              Behold
            </button>
          </div>
        </div>
      )}

      {/* Storage warning banner if browser localStorage is full or blocked */}
      {storageWarning && (
        <div className="bg-amber-50 border-b border-amber-300 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 z-20 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-medium leading-snug">{storageWarning}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleSaveProjectFile}
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1"
            >
              <Save className="w-3.5 h-3.5" />
              Lagre prosjektfil nå
            </button>
            <button
              type="button"
              onClick={dismissStorageWarning}
              className="p-1 rounded hover:bg-amber-100 text-amber-800"
              title="Lukk varsel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 flex min-h-0 relative overflow-hidden">
        {!showLeftPanel && (
          <button
            type="button"
            onClick={() => setShowLeftPanel(true)}
            className="hidden md:flex absolute top-3 left-3 z-30 items-center justify-center w-9 h-9 rounded-xl bg-white/90 backdrop-blur-md border border-slate-200/90 shadow-md text-slate-600 hover:text-blue-700 hover:border-blue-300 hover:bg-white transition"
            title="Vis venstre verktøypanel"
            aria-label="Vis venstre verktøypanel"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        )}

        {!showRightPanel && !diffMode.enabled && (
          <button
            type="button"
            onClick={() => setShowRightPanel(true)}
            className="hidden lg:flex absolute top-3 right-3 z-30 items-center justify-center w-9 h-9 rounded-xl bg-white/90 backdrop-blur-md border border-slate-200/90 shadow-md text-slate-600 hover:text-blue-700 hover:border-blue-300 hover:bg-white transition"
            title={
              hasSelection
                ? 'Vis høyre panel (valgt objekt har detaljer)'
                : 'Vis høyre panel (Prosjektstatus / Inspektør)'
            }
            aria-label="Vis høyre panel"
          >
            <PanelRight className="w-4 h-4" />
            {hasSelection && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-600" />
            )}
          </button>
        )}

        <LeftToolbar
          onOpenBackgroundModal={() => setBackgroundModalOpen(true)}
          onOpenCustomSymbolModal={() => setCustomSymbolOpen(true)}
          hiddenOnDesktop={!showLeftPanel}
          onHideDesktop={() => setShowLeftPanel(false)}
        />

        <CanvasStage
          stageRef={stageRef}
          onScaleLineDrawn={(pxLen, anchorWorld) =>
            setScaleRequest({ pixelLength: pxLen, anchorWorld })
          }
          onOpenShortcutsModal={() => setShortcutsOpen(true)}
          onOpenPdfExportModal={handleOpenPdfModal}
          onNotify={notify}
        />

        <InspectorPanel
          onOpenPhotoReport={() => setPhotoReportModalOpen(true)}
          onOpenCircuitSchedule={() => setSchedulesModal({ open: true, tab: 'circuits' })}
          onOpenProductOrderList={() => setSchedulesModal({ open: true, tab: 'products' })}
          onOpenCompleteDoc={() => setCompleteDocModalOpen(true)}
          onOpenAiWorkflow={(tab = 'export') => setAiModal({ open: true, tab })}
          hiddenOnDesktop={!showRightPanel}
          onHideDesktop={() => setShowRightPanel(false)}
          onNotify={notify}
        />
        <DiffReportPanel onNotify={notify} />
      </main>

      {/* Modals */}
      <ProjectManagerModal
        open={projectManagerOpen}
        onClose={() => setProjectManagerOpen(false)}
        onOpenProjectFile={handleTriggerOpenProjectFile}
        onSaveProjectFile={handleSaveProjectFile}
        onMarkFileSaved={() => markProjectFileSaved()}
        onFileVersionWarning={setNewerFileWarning}
        onFolderConflict={setFolderConflict}
        onNotify={notify}
      />
      {folderConflict && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-amber-300 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-amber-50 border-b border-amber-200 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  {folderConflict.conflictReason === 'modified-externally'
                    ? 'Filen er endret av en annen enhet'
                    : 'Filen finnes allerede i mappen'}
                </h3>
                <p className="text-xs text-amber-900/90 mt-1 leading-relaxed">
                  {folderConflict.conflictReason === 'modified-externally' ? (
                    <>
                      <strong>{folderConflict.fileName}</strong>
                      {folderConflict.folderName ? ` i «${folderConflict.folderName}»` : ''} har blitt endret siden du åpnet den
                      {folderConflict.diskLastModified
                        ? ` (${new Date(folderConflict.diskLastModified).toLocaleString('nb-NO')})`
                        : ''}
                      , f.eks. via OneDrive eller en annen enhet.
                    </>
                  ) : (
                    <>
                      Det ligger allerede en annen fil med navnet{' '}
                      <strong>{folderConflict.fileName}</strong>
                      {folderConflict.folderName ? ` i «${folderConflict.folderName}»` : ''}.
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="p-4 space-y-2">
              <button
                type="button"
                onClick={() => void handleResolveFolderConflict('copy')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
              >
                <Save className="w-4 h-4" />
                Lagre som ny kopi ({folderConflict.suggestedCopyName})
              </button>
              <button
                type="button"
                onClick={() => void handleResolveFolderConflict('overwrite')}
                className="w-full px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-semibold transition"
              >
                Overskriv eksisterende fil ({folderConflict.fileName})
              </button>
              <button
                type="button"
                onClick={() => setFolderConflict(null)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition"
              >
                Avbryt
              </button>
            </div>
          </div>
        </div>
      )}
      <ProjectSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaveProjectFile={handleSaveProjectFile}
        onOpenProjectFile={handleTriggerOpenProjectFile}
        onOpenProjectManager={() => setProjectManagerOpen(true)}
        updateResult={updateResult}
        onUpdateResultChange={(res) => {
          setUpdateResult(res);
          if (res.status === 'update-available') {
            setUpdateBannerDismissed(false);
          }
        }}
        onNotify={notify}
      />
      <CustomSymbolModal
        open={customSymbolOpen}
        onClose={() => setCustomSymbolOpen(false)}
        onNotify={notify}
      />
      <LockRevisionModal
        open={lockModalOpen}
        onClose={() => setLockModalOpen(false)}
        onNotify={notify}
      />
      <BackgroundUploadModal
        open={backgroundModalOpen}
        onClose={() => setBackgroundModalOpen(false)}
        onNotify={notify}
      />
      <ScaleCalibrationModal
        request={scaleRequest}
        onClose={() => setScaleRequest(null)}
        onNotify={notify}
      />
      <PdfExportModal
        open={pdfExportModalOpen}
        onClose={() => setPdfExportModalOpen(false)}
        onConfirmExport={handleConfirmExportPdf}
        onShowPrintFrameOnCanvas={handleShowPrintFrameOnCanvas}
      />
      <PhotoReportModal
        open={photoReportModalOpen}
        onClose={() => setPhotoReportModalOpen(false)}
        onNotify={notify}
      />
      <SchedulesModal
        open={schedulesModal.open}
        initialTab={schedulesModal.tab}
        onClose={() => setSchedulesModal((s) => ({ ...s, open: false }))}
        onNotify={notify}
      />
      <CompleteDocumentationModal
        open={completeDocModalOpen}
        onClose={() => setCompleteDocModalOpen(false)}
        onNotify={notify}
      />
      <AiWorkflowModal
        open={aiModal.open}
        initialTab={aiModal.tab}
        onClose={() => setAiModal((s) => ({ ...s, open: false }))}
        onNotify={notify}
      />
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Toast notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[92%] sm:w-auto">
          <div className="bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl border border-slate-700 flex items-center gap-2.5 text-xs sm:text-sm">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="leading-snug">{toast}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white ml-1 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
