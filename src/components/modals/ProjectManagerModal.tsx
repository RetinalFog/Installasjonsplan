import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { normalizeProjectData, useProjectStore } from '../../store/useProjectStore';
import { createDemoProject } from '../../data/demoProject';
import { exportProjectToFile } from '../../utils/exportUtils';
import {
  cloneProjectAsNew,
  connectLocalFolder,
  createBlankProject,
  deleteProjectFromLibrary,
  disconnectLocalFolder,
  FolderConnectionStatus,
  FolderProjectFile,
  getConnectedFolderStatus,
  listLocalFolderFiles,
  listSavedProjects,
  loadProjectFromLibrary,
  readProjectFromLocalFolder,
  requestPcFolderPermission,
  SavedProjectMeta,
  saveProjectToLibrary,
  writeProjectToLocalFolder,
} from '../../utils/projectLibrary';

export interface FolderSaveConflict {
  fileName: string;
  conflictReason: 'modified-externally' | 'file-exists';
  diskLastModified?: number;
  suggestedCopyName: string;
  folderName?: string;
}

export interface NewerFileWarningInfo {
  fileName?: string;
  appVersion?: string;
  schemaVersion: number;
}

interface ProjectManagerModalProps {
  open: boolean;
  onClose: () => void;
  onOpenProjectFile: () => void;
  onSaveProjectFile: () => void;
  onMarkFileSaved?: () => void;
  onFileVersionWarning?: (info: NewerFileWarningInfo | null) => void;
  onFolderConflict?: (conflict: FolderSaveConflict) => void;
  onNotify?: (msg: string) => void;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '–';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} kB`;
  return `${(kb / 1024).toFixed(1).replace('.', ',')} MB`;
}

function formatDate(isoOrMs: string | number): string {
  try {
    const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('nb-NO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const ProjectManagerModal: React.FC<ProjectManagerModalProps> = ({
  open,
  onClose,
  onOpenProjectFile,
  onSaveProjectFile,
  onMarkFileSaved,
  onFileVersionWarning,
  onFolderConflict,
  onNotify,
}) => {
  const project = useProjectStore((s) => s.project);
  const loadProjectData = useProjectStore((s) => s.loadProjectData);

  const [tab, setTab] = useState<'library' | 'folder'>('library');
  const [search, setSearch] = useState('');
  const [projects, setProjects] = useState<SavedProjectMeta[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  const [folderStatus, setFolderStatus] = useState<FolderConnectionStatus>({
    supported: false,
    mode: 'unsupported',
    connected: false,
  });
  const [folderFiles, setFolderFiles] = useState<FolderProjectFile[]>([]);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);

  const [creatingNew, setCreatingNew] = useState(false);
  const [newProjName, setNewProjName] = useState('');

  const refreshLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    try {
      await saveProjectToLibrary(project);
      const list = await listSavedProjects();
      setProjects(list);
    } finally {
      setLoadingLibrary(false);
    }
  }, [project]);

  const refreshFolder = useCallback(async () => {
    setFolderBusy(true);
    setFolderError(null);
    try {
      const status = await getConnectedFolderStatus();
      setFolderStatus(status);
      if (status.connected && !status.needsPermission) {
        const res = await listLocalFolderFiles();
        if (res.ok) {
          setFolderFiles(res.files);
        } else if (res.needsPermission) {
          setFolderStatus((prev) => ({ ...prev, needsPermission: true }));
          setFolderFiles([]);
        } else {
          setFolderError(res.error || 'Kunne ikke lese mappen.');
          setFolderFiles([]);
        }
      } else {
        setFolderFiles([]);
      }
    } finally {
      setFolderBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setCreatingNew(false);
    setNewProjName('');
    void refreshLibrary();
    void refreshFolder();
  }, [open, refreshLibrary, refreshFolder]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.projectName.toLowerCase().includes(q) ||
        p.projectNumber.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.companyName.toLowerCase().includes(q)
    );
  }, [projects, search]);

  const filteredFolderFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return folderFiles;
    return folderFiles.filter((f) => f.name.toLowerCase().includes(q));
  }, [folderFiles, search]);

  if (!open) return null;

  const handleOpenLibraryProject = async (id: string) => {
    if (id === project.id) {
      onClose();
      return;
    }
    await saveProjectToLibrary(project);
    const loaded = await loadProjectFromLibrary(id);
    if (!loaded) {
      onNotify?.('Fant ikke prosjektet i det lokale biblioteket.');
      return;
    }
    const normalized = normalizeProjectData(loaded);
    onFileVersionWarning?.(null);
    loadProjectData(normalized);
    onNotify?.(`Åpnet «${normalized.settings.projectName}».`);
    onClose();
  };

  const handleCreateBlankProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newProjName.trim() || 'Nytt installasjonsprosjekt';
    await saveProjectToLibrary(project);
    const blank = createBlankProject(title, project.settings.companyName || '');
    await saveProjectToLibrary(blank);
    onFileVersionWarning?.(null);
    loadProjectData(blank);
    onNotify?.(`Opprettet nytt prosjekt «${title}».`);
    setCreatingNew(false);
    setNewProjName('');
    onClose();
  };

  const handleLoadDemo = async () => {
    await saveProjectToLibrary(project);
    const demo = createDemoProject();
    await saveProjectToLibrary(demo);
    onFileVersionWarning?.(null);
    loadProjectData(demo);
    onNotify?.('Lastet inn demoprosjektet (2 etasjer, inntak + hovedfordeling).');
    onClose();
  };

  const handleDuplicateProject = async (meta: SavedProjectMeta) => {
    const source =
      meta.id === project.id ? project : await loadProjectFromLibrary(meta.id);
    if (!source) return;
    const copy = cloneProjectAsNew(source);
    await saveProjectToLibrary(copy);
    await refreshLibrary();
    onNotify?.(`Dupliserte «${meta.projectName}» til «${copy.settings.projectName}».`);
  };

  const handleDownloadLibraryProject = async (meta: SavedProjectMeta) => {
    const data =
      meta.id === project.id ? project : await loadProjectFromLibrary(meta.id);
    if (!data) return;
    const res = exportProjectToFile(data);
    onNotify?.(res.message);
  };

  const handleDeleteProject = async (meta: SavedProjectMeta) => {
    if (meta.id === project.id && projects.length <= 1) {
      onNotify?.('Du må ha minst ett prosjekt. Opprett et nytt før du sletter dette.');
      return;
    }
    if (!window.confirm(`Slette «${meta.projectName}» fra appens lokale bibliotek?`)) {
      return;
    }
    await deleteProjectFromLibrary(meta.id);
    const remaining = await listSavedProjects();
    setProjects(remaining);
    if (meta.id === project.id && remaining.length > 0) {
      const next = await loadProjectFromLibrary(remaining[0].id);
      if (next) {
        loadProjectData(normalizeProjectData(next));
      }
    }
    onNotify?.(`Slettet «${meta.projectName}» fra biblioteket.`);
  };

  const handleConnectFolder = async () => {
    setFolderBusy(true);
    setFolderError(null);
    try {
      const res = await connectLocalFolder();
      if (res.cancelled) return;
      if (!res.ok) {
        setFolderError(res.error || 'Kunne ikke velge lokal mappe.');
        return;
      }
      onNotify?.(`Koblet til lokal prosjektmappe: ${res.folderName || 'Valgt mappe'}.`);
      await refreshFolder();
    } finally {
      setFolderBusy(false);
    }
  };

  const handleGrantPcPermission = async () => {
    const ok = await requestPcFolderPermission();
    if (ok) {
      await refreshFolder();
    } else {
      setFolderError('Tilgang ble ikke gitt. Klikk «Bytt mappe» for å velge på nytt.');
    }
  };

  const handleDisconnectFolder = async () => {
    await disconnectLocalFolder();
    setFolderFiles([]);
    setFolderError(null);
    await refreshFolder();
    onNotify?.('Koblet fra lokal prosjektmappe.');
  };

  const handleSaveActiveToFolder = async (overrideName?: string) => {
    setFolderBusy(true);
    setFolderError(null);
    try {
      const activeMeta = projects.find((p) => p.id === project.id);
      const res = await writeProjectToLocalFolder(project, {
        preferredFileName: overrideName || activeMeta?.linkedFolderFileName,
      });
      if (res.conflict && res.fileName && res.suggestedCopyName) {
        onFolderConflict?.({
          fileName: res.fileName,
          conflictReason: res.conflictReason || 'modified-externally',
          diskLastModified: res.diskLastModified,
          suggestedCopyName: res.suggestedCopyName,
          folderName: folderStatus.folderName,
        });
        return;
      }
      if (!res.ok) {
        setFolderError(res.error || 'Kunne ikke lagre til lokal mappe.');
        return;
      }
      const dedup =
        res.deduplicatedSavedRefs && res.deduplicatedSavedRefs > 0
          ? ` (${res.deduplicatedSavedRefs} dupliserte bilder/PDF-er spart)`
          : '';
      onMarkFileSaved?.();
      onNotify?.(`Lagret til lokal mappe: ${res.fileName}${dedup}`);
      await refreshLibrary();
      await refreshFolder();
    } finally {
      setFolderBusy(false);
    }
  };

  const handleOpenFolderFile = async (fileName: string) => {
    setFolderBusy(true);
    setFolderError(null);
    try {
      await saveProjectToLibrary(project);
      const res = await readProjectFromLocalFolder(fileName);
      if (!res.ok || !res.rawProject) {
        setFolderError(res.error || 'Kunne ikke åpne prosjektfilen.');
        return;
      }
      const normalized = normalizeProjectData(res.rawProject);
      await saveProjectToLibrary(normalized, {
        fileName,
        lastModified: res.lastModified,
        saveCounter: res.meta?.saveCounter,
      });
      if (res.meta && (res.meta.isNewerSchema || res.meta.isNewerApp)) {
        onFileVersionWarning?.({
          fileName,
          appVersion: res.meta.appVersion || res.meta.minAppVersion,
          schemaVersion: res.meta.schemaVersion,
        });
      } else {
        onFileVersionWarning?.(null);
      }
      loadProjectData(normalized);
      onNotify?.(`Åpnet «${normalized.settings.projectName}» fra lokal mappe (${fileName}).`);
      onClose();
    } finally {
      setFolderBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <FolderOpen className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Prosjektadministrator
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                Administrer prosjekter i lokalt bibliotek og koble til lokal prosjektmappe
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 transition"
            title="Lukk"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Tabs + Search */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5 bg-white">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === 'library'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Mine prosjekter ({projects.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('folder')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === 'folder'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Folder className="w-3.5 h-3.5" />
              <span>Lokal mappe</span>
              {folderStatus.connected && (
                <span className="w-2 h-2 rounded-full bg-emerald-500" title="Mappe tilkoblet" />
              )}
            </button>
          </div>

          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'library' ? 'Søk i prosjekter…' : 'Filtrer filer i mappe…'
              }
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === 'library' && (
            <>
              {/* Quick Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingNew((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nytt prosjekt
                </button>
                <button
                  type="button"
                  onClick={onOpenProjectFile}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-500" />
                  Åpne fil…
                </button>
                <button
                  type="button"
                  onClick={onSaveProjectFile}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  Lagre aktivt som fil…
                </button>
                {folderStatus.connected && !folderStatus.needsPermission && (
                  <button
                    type="button"
                    onClick={() => handleSaveActiveToFolder()}
                    disabled={folderBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition"
                    title={`Lagre aktivt prosjekt direkte til mappen «${folderStatus.folderName}»`}
                  >
                    <Save className="w-3.5 h-3.5" />
                    Lagre til «{folderStatus.folderName}»
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-semibold transition ml-auto"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  Demoprosjekt
                </button>
              </div>

              {/* Inline create new project form */}
              {creatingNew && (
                <form
                  onSubmit={handleCreateBlankProject}
                  className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="Navn på nytt prosjekt (f.eks. Enebolig Fjordveien 12)"
                    autoFocus
                    className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg border border-blue-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                  >
                    Opprett
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatingNew(false)}
                    className="px-2.5 py-2 rounded-lg text-xs text-slate-600 hover:bg-blue-100"
                  >
                    Avbryt
                  </button>
                </form>
              )}

              {/* Library list */}
              {loadingLibrary && projects.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Laster prosjekter…
                </div>
              ) : filteredProjects.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                  Ingen prosjekter matchet søket.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredProjects.map((meta) => {
                    const isActive = meta.id === project.id;
                    return (
                      <div
                        key={meta.id}
                        className={`p-3.5 rounded-xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isActive
                            ? 'border-blue-400 bg-blue-50/45 shadow-xs'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {meta.projectName}
                            </span>
                            {isActive && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                Åpen nå
                              </span>
                            )}
                            {meta.linkedFolderFileName && (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-medium"
                                title={`Koblet til fil i lokal mappe: ${meta.linkedFolderFileName}`}
                              >
                                <Folder className="w-2.5 h-2.5" />
                                {meta.linkedFolderFileName}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                            {meta.projectNumber && <span>#{meta.projectNumber}</span>}
                            {meta.address && <span>{meta.address}</span>}
                            <span>
                              {meta.floorCount} etasje{meta.floorCount !== 1 ? 'r' : ''}
                            </span>
                            <span>
                              {meta.revisionCount} revisjon{meta.revisionCount !== 1 ? 'er' : ''}
                            </span>
                            <span>{meta.symbolCount} punkter</span>
                            {meta.updatedAt && <span>Sist lagret: {formatDate(meta.updatedAt)}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => handleOpenLibraryProject(meta.id)}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition"
                            >
                              Åpne
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadLibraryProject(meta)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition"
                            title="Lagre som prosjektfil (.installasjonsplan.json)"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateProject(meta)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition"
                            title="Dupliser prosjekt"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProject(meta)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-red-50 text-slate-500 hover:text-red-600 hover:border-red-200 transition"
                            title="Slett fra biblioteket"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed">
                <strong>Tips:</strong> Prosjektbiblioteket lagres lokalt på enheten din (IndexedDB med god plass til PDF-tegninger og bilder). For sikkerhetskopi eller deling mellom PC og mobil anbefales å koble til en <strong>Lokal mappe</strong> (f.eks. OneDrive/Dokumenter) eller lagre prosjektfilen.
              </p>
            </>
          )}

          {tab === 'folder' && (
            <>
              {!folderStatus.supported ? (
                <div className="p-5 rounded-2xl border border-amber-200 bg-amber-50/70 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Folder className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-bold text-amber-950">
                        Lokal mappekobling krever mobilapp (iOS/Android) eller installert PC-app (HTTPS)
                      </h3>
                      <p className="text-xs text-amber-900/90 leading-relaxed">
                        Nettlesere blokkerer direkte mappetilgang når appen åpnes som en lokal{' '}
                        <code className="px-1 py-0.5 rounded bg-amber-100 font-mono">file://</code>
                        -HTML-fil eller i Firefox/Safari. Når appen kjøres via{' '}
                        <strong>iOS-appen</strong>, <strong>Android-appen (APK)</strong> eller som{' '}
                        <strong>installert PC-app i Chrome/Edge over GitHub Pages (HTTPS)</strong>, kan du koble en fast lokal mappe (f.eks. Filer, iCloud Drive, Dokumenter eller OneDrive) og åpne/lagre direkte.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onOpenProjectFile}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-amber-950 text-xs font-semibold transition"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Åpne prosjektfil manuelt…
                    </button>
                    <button
                      type="button"
                      onClick={onSaveProjectFile}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Lagre aktivt prosjekt til fil…
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Connected / Connect Folder Banner */}
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          folderStatus.connected
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-blue-100 text-blue-700'
                        }`}
                      >
                        <Folder className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-500">
                          {folderStatus.mode === 'android'
                            ? 'Android lokal mappe'
                            : folderStatus.mode === 'ios'
                            ? 'iOS lokal mappe (Filer / iCloud)'
                            : 'PC lokal prosjektmappe'}
                        </div>
                        <div className="text-sm font-bold text-slate-900 truncate">
                          {folderStatus.connected
                            ? folderStatus.folderName || 'Valgt mappe'
                            : 'Ingen lokal mappe valgt ennå'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {folderStatus.connected ? (
                        <>
                          {folderStatus.needsPermission ? (
                            <button
                              type="button"
                              onClick={handleGrantPcPermission}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              Gi tilgang til mappen
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSaveActiveToFolder()}
                                disabled={folderBusy}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
                              >
                                <Save className="w-3.5 h-3.5" />
                                Lagre aktivt prosjekt hit
                              </button>
                              <button
                                type="button"
                                onClick={refreshFolder}
                                disabled={folderBusy}
                                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition"
                                title="Oppdater filliste"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${folderBusy ? 'animate-spin' : ''}`}
                                />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={handleConnectFolder}
                            className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
                          >
                            Bytt mappe
                          </button>
                          <button
                            type="button"
                            onClick={handleDisconnectFolder}
                            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-red-50 text-slate-500 hover:text-red-600 transition"
                            title="Koble fra mappe"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={handleConnectFolder}
                          disabled={folderBusy}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition"
                        >
                          <FolderPlus className="w-4 h-4" />
                          Velg lokal prosjektmappe…
                        </button>
                      )}
                    </div>
                  </div>

                  {folderError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                      {folderError}
                    </div>
                  )}

                  {folderStatus.connected && !folderStatus.needsPermission && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                        <span className="font-semibold">
                          Prosjektfiler i mappen ({filteredFolderFiles.length})
                        </span>
                        <span className="text-[11px]">
                          Viser .installasjonsplan.json og .json
                        </span>
                      </div>

                      {filteredFolderFiles.length === 0 ? (
                        <div className="py-8 px-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl space-y-2">
                          <p>Ingen prosjektfiler funnet i denne mappen ennå.</p>
                          <button
                            type="button"
                            onClick={() => handleSaveActiveToFolder()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                          >
                            <Save className="w-3.5 h-3.5" />
                            Lagre «{project.settings.projectName}» hit nå
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {filteredFolderFiles.map((file) => (
                            <div
                              key={file.name}
                              className="p-3 rounded-xl border border-slate-200 bg-white hover:border-blue-300 transition flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <FileJson className="w-4.5 h-4.5 text-blue-600 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                    {file.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-2">
                                    <span>{formatSize(file.size)}</span>
                                    {file.lastModified > 0 && (
                                      <span>· Endret {formatDate(file.lastModified)}</span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleOpenFolderFile(file.name)}
                                disabled={folderBusy}
                                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 transition"
                              >
                                Åpne
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed">
                    <strong>Smart tips:</strong> Velger du en mappe som synkroniseres med{' '}
                    <strong>OneDrive, SharePoint, Google Drive eller Dropbox</strong>, har du alltid sikkerhetskopi og tilgang til samme prosjektfiler på tvers av enheter. Du kan også trykke{' '}
                    <kbd className="px-1 py-0.5 rounded bg-white border border-slate-300 font-mono text-[10px]">
                      Ctrl+S
                    </kbd>{' '}
                    på PC for å lagre rett til mappen.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
