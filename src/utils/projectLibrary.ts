import {
  DEFAULT_CHECKLIST_STEPS,
  DEFAULT_PRINT_SETTINGS,
  ProjectData,
} from '../types/project';
import {
  buildConflictCopyFileName,
  buildProjectFileName,
  parseProjectJsonWithMeta,
} from './exportUtils';
import {
  LoadedProjectFileMeta,
  serializeProjectEnvelope,
} from './projectFileFormat';
import { getIosNativePlugin, isIosNativeApp } from './iosNativeBridge';

// Minimal TypeScript declarations for File System Access API (Chrome/Edge on PC)
interface FsaPermissionDescriptor {
  mode?: 'read' | 'readwrite';
}

interface FsaFileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: string | Blob) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface FsaDirectoryHandle {
  kind: 'directory';
  name: string;
  queryPermission?: (desc?: FsaPermissionDescriptor) => Promise<PermissionState>;
  requestPermission?: (desc?: FsaPermissionDescriptor) => Promise<PermissionState>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FsaFileHandle>;
  values: () => AsyncIterable<FsaFileHandle | FsaDirectoryHandle>;
}

interface AndroidFolderBridgeApi {
  isSupported: () => boolean;
  getConnectedFolderInfo: () => string;
  pickFolder: () => void;
  disconnectFolder: () => void;
  listProjectFiles: () => string;
  getFileInfo?: (fileName: string) => string;
  readProjectFile: (fileName: string) => string;
  writeProjectFile: (fileName: string, base64Content: string) => string;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
    }) => Promise<FsaDirectoryHandle>;
    AndroidFolderBridge?: AndroidFolderBridgeApi;
    __onAndroidFolderPicked?: (jsonPayload: string) => void;
  }
}

export interface SavedProjectMeta {
  id: string;
  projectName: string;
  projectNumber: string;
  address: string;
  companyName: string;
  updatedAt: string;
  revisionCount: number;
  floorCount: number;
  symbolCount: number;
  linkedFolderFileName?: string;
  linkedFolderLastModified?: number;
  linkedFolderSaveCounter?: number;
}

interface StoredProjectRecord extends SavedProjectMeta {
  data: ProjectData;
}

export interface FolderProjectFile {
  name: string;
  size: number;
  lastModified: number;
}

export type FolderSupportMode = 'android' | 'ios' | 'pc-fsa' | 'unsupported';

export interface FolderConnectionStatus {
  supported: boolean;
  mode: FolderSupportMode;
  connected: boolean;
  folderName?: string;
  needsPermission?: boolean;
}

export interface FolderLinkInfo {
  fileName?: string;
  lastModified?: number;
  saveCounter?: number;
}

export interface WriteFolderResult {
  ok: boolean;
  fileName?: string;
  deduplicatedSavedRefs?: number;
  needsPermission?: boolean;
  conflict?: boolean;
  conflictReason?: 'modified-externally' | 'file-exists';
  diskLastModified?: number;
  suggestedCopyName?: string;
  error?: string;
}

const DB_NAME = 'installasjonsplan-library-v1';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_META = 'meta';

const META_ACTIVE_PROJECT_ID = 'activeProjectId';
const META_PC_DIR_HANDLE = 'pcDirectoryHandle';

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB er ikke tilgjengelig i denne nettleseren.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Kunne ikke åpne lokal database.'));
  });
}

async function getMetaValue<T>(key: string): Promise<T | null> {
  try {
    const db = await openLibraryDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const store = tx.objectStore(STORE_META);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result?.value as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function setMetaValue<T>(key: string, value: T | null): Promise<void> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      const store = tx.objectStore(STORE_META);
      if (value === null) {
        store.delete(key);
      } else {
        store.put({ key, value });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore meta persistence errors gracefully
  }
}

async function getProjectMetaRecord(id: string): Promise<StoredProjectRecord | null> {
  try {
    const db = await openLibraryDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(id);
      req.onsuccess = () => resolve((req.result as StoredProjectRecord) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

function summarizeProject(
  project: ProjectData,
  link?: FolderLinkInfo
): SavedProjectMeta {
  const activeRev =
    project.revisions.find((r) => r.id === project.activeRevisionId) ||
    project.revisions[project.revisions.length - 1];
  const floors = activeRev?.floors || [];
  const symbolCount = floors.reduce((sum, f) => sum + (f.symbols?.length || 0), 0);

  return {
    id: project.id,
    projectName: project.settings.projectName || 'Uten navn',
    projectNumber: project.settings.projectNumber || '',
    address: project.settings.address || '',
    companyName: project.settings.companyName || '',
    updatedAt: new Date().toISOString(),
    revisionCount: project.revisions.length,
    floorCount: floors.length,
    symbolCount,
    linkedFolderFileName: link?.fileName,
    linkedFolderLastModified: link?.lastModified,
    linkedFolderSaveCounter: link?.saveCounter,
  };
}

export async function saveProjectToLibrary(
  project: ProjectData,
  linkOverride?: string | FolderLinkInfo
): Promise<SavedProjectMeta | null> {
  try {
    const db = await openLibraryDb();
    const existing = await new Promise<StoredProjectRecord | undefined>((resolve) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(project.id);
      req.onsuccess = () => resolve(req.result as StoredProjectRecord | undefined);
      req.onerror = () => resolve(undefined);
    });

    const resolvedLink: FolderLinkInfo =
      typeof linkOverride === 'string'
        ? {
            fileName: linkOverride,
            lastModified: existing?.linkedFolderLastModified,
            saveCounter: existing?.linkedFolderSaveCounter,
          }
        : linkOverride !== undefined
        ? {
            fileName:
              linkOverride.fileName !== undefined
                ? linkOverride.fileName
                : existing?.linkedFolderFileName,
            lastModified:
              linkOverride.lastModified !== undefined
                ? linkOverride.lastModified
                : existing?.linkedFolderLastModified,
            saveCounter:
              linkOverride.saveCounter !== undefined
                ? linkOverride.saveCounter
                : existing?.linkedFolderSaveCounter,
          }
        : {
            fileName: existing?.linkedFolderFileName,
            lastModified: existing?.linkedFolderLastModified,
            saveCounter: existing?.linkedFolderSaveCounter,
          };

    const summary = summarizeProject(project, resolvedLink);
    const record: StoredProjectRecord = { ...summary, data: project };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await setMetaValue(META_ACTIVE_PROJECT_ID, project.id);
    return summary;
  } catch {
    return null;
  }
}

export async function listSavedProjects(): Promise<SavedProjectMeta[]> {
  try {
    const db = await openLibraryDb();
    const all = await new Promise<StoredProjectRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve((req.result as StoredProjectRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    return all
      .map(({ data: _omit, ...meta }) => meta)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch {
    return [];
  }
}

export async function loadProjectFromLibrary(id: string): Promise<ProjectData | null> {
  try {
    const db = await openLibraryDb();
    const record = await new Promise<StoredProjectRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(id);
      req.onsuccess = () => resolve(req.result as StoredProjectRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    if (record?.data) {
      await setMetaValue(META_ACTIVE_PROJECT_ID, id);
      return record.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function deleteProjectFromLibrary(id: string): Promise<void> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore gracefully
  }
}

export async function getLastActiveLibraryProject(): Promise<ProjectData | null> {
  const activeId = await getMetaValue<string>(META_ACTIVE_PROJECT_ID);
  if (!activeId) return null;
  return loadProjectFromLibrary(activeId);
}

export function createBlankProject(
  projectName = 'Nytt installasjonsprosjekt',
  companyName = ''
): ProjectData {
  const uid = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const floorId = uid();
  const revId = uid();
  return {
    id: uid(),
    settings: {
      companyName,
      projectName,
      projectNumber: '',
      address: '',
      drawnBy: '',
      checklistSteps: DEFAULT_CHECKLIST_STEPS.map((s) => ({ ...s })),
      printSettings: { ...DEFAULT_PRINT_SETTINGS },
      symbolScale: 1,
    },
    revisions: [
      {
        id: revId,
        versionLabel: 'Rev 1.0',
        status: 'draft',
        createdAt: new Date().toISOString(),
        changeDescription: 'Første utkast',
        floors: [
          {
            id: floorId,
            name: '1. etasje',
            levelIndex: 0,
            originPoint: { x: 160, y: 140 },
            walls: [],
            openings: [],
            rooms: [],
            symbols: [],
            connections: [],
            circuitPointers: [],
            risers: [],
            revisionClouds: [],
            textNotes: [],
            titleBlockPosition: { x: 760, y: 660 },
          },
        ],
      },
    ],
    activeRevisionId: revId,
    activeFloorId: floorId,
    customSymbols: [],
    updatedAt: new Date().toISOString(),
  };
}

export function cloneProjectAsNew(source: ProjectData, newName?: string): ProjectData {
  const uid = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const cloned = JSON.parse(JSON.stringify(source)) as ProjectData;
  cloned.id = uid();
  cloned.settings.projectName = newName || `${source.settings.projectName || 'Prosjekt'} (kopi)`;
  return cloned;
}

// ============================================================================
// UNIFIED LOCAL FOLDER ADAPTER (PC File System Access API + Android SAF)
// ============================================================================

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return window.btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const binary = window.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function getFolderSupportMode(): FolderSupportMode {
  if (typeof window === 'undefined') return 'unsupported';
  if (window.AndroidFolderBridge?.isSupported?.()) {
    return 'android';
  }
  if (isIosNativeApp()) {
    return 'ios';
  }
  if (
    typeof window.showDirectoryPicker === 'function' &&
    window.location.protocol !== 'file:'
  ) {
    return 'pc-fsa';
  }
  return 'unsupported';
}

export async function getConnectedFolderStatus(): Promise<FolderConnectionStatus> {
  const mode = getFolderSupportMode();
  if (mode === 'android' && window.AndroidFolderBridge) {
    try {
      const info = JSON.parse(window.AndroidFolderBridge.getConnectedFolderInfo()) as {
        connected?: boolean;
        folderName?: string;
      };
      return {
        supported: true,
        mode,
        connected: Boolean(info.connected),
        folderName: info.folderName,
        needsPermission: false,
      };
    } catch {
      return { supported: true, mode, connected: false };
    }
  }

  if (mode === 'ios') {
    const plugin = getIosNativePlugin();
    if (!plugin) return { supported: true, mode, connected: false };
    try {
      const info = await plugin.getConnectedFolderInfo();
      return {
        supported: true,
        mode,
        connected: Boolean(info.connected),
        folderName: info.folderName,
        needsPermission: false,
      };
    } catch {
      return { supported: true, mode, connected: false };
    }
  }

  if (mode === 'pc-fsa') {
    const handle = await getMetaValue<FsaDirectoryHandle>(META_PC_DIR_HANDLE);
    if (!handle) {
      return { supported: true, mode, connected: false };
    }
    let needsPermission = false;
    try {
      if (handle.queryPermission) {
        const perm = await handle.queryPermission({ mode: 'readwrite' });
        needsPermission = perm !== 'granted';
      }
    } catch {
      needsPermission = true;
    }
    return {
      supported: true,
      mode,
      connected: true,
      folderName: handle.name,
      needsPermission,
    };
  }

  return { supported: false, mode: 'unsupported', connected: false };
}

export async function requestPcFolderPermission(): Promise<boolean> {
  const handle = await getMetaValue<FsaDirectoryHandle>(META_PC_DIR_HANDLE);
  if (!handle) return false;
  try {
    if (handle.requestPermission) {
      const perm = await handle.requestPermission({ mode: 'readwrite' });
      return perm === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

export async function connectLocalFolder(): Promise<{
  ok: boolean;
  folderName?: string;
  cancelled?: boolean;
  error?: string;
}> {
  const mode = getFolderSupportMode();

  if (mode === 'android' && window.AndroidFolderBridge) {
    return new Promise((resolve) => {
      window.__onAndroidFolderPicked = (jsonPayload: string) => {
        window.__onAndroidFolderPicked = undefined;
        try {
          const parsed = JSON.parse(jsonPayload) as {
            ok?: boolean;
            folderName?: string;
            cancelled?: boolean;
            error?: string;
          };
          resolve({
            ok: Boolean(parsed.ok),
            folderName: parsed.folderName,
            cancelled: parsed.cancelled,
            error: parsed.error,
          });
        } catch {
          resolve({ ok: false, error: 'Ugyldig svar fra Android-mappevelger.' });
        }
      };
      window.AndroidFolderBridge!.pickFolder();
    });
  }

  if (mode === 'ios') {
    const plugin = getIosNativePlugin();
    if (!plugin) return { ok: false, error: 'iOS-mappevelger er ikke tilgjengelig.' };
    try {
      const res = await plugin.pickFolder();
      return {
        ok: Boolean(res.ok),
        folderName: res.folderName,
        cancelled: res.cancelled,
        error: res.error,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke koble til mappe på iOS.',
      };
    }
  }

  if (mode === 'pc-fsa' && window.showDirectoryPicker) {
    try {
      const handle = await window.showDirectoryPicker({
        id: 'installasjonsplan-projects',
        mode: 'readwrite',
      });
      await setMetaValue(META_PC_DIR_HANDLE, handle);
      return { ok: true, folderName: handle.name };
    } catch (err) {
      const errName =
        err instanceof DOMException ? err.name : (err as { name?: string })?.name;
      if (errName === 'AbortError') {
        return { ok: false, cancelled: true };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke koble til lokal mappe.',
      };
    }
  }

  return {
    ok: false,
    error:
      'Lokal mappekobling krever iOS-/Android-appen eller Chrome/Edge via HTTPS (f.eks. GitHub Pages).',
  };
}

export async function disconnectLocalFolder(): Promise<void> {
  const mode = getFolderSupportMode();
  if (mode === 'android' && window.AndroidFolderBridge) {
    window.AndroidFolderBridge.disconnectFolder();
  }
  if (mode === 'ios') {
    const plugin = getIosNativePlugin();
    if (plugin) {
      await plugin.disconnectFolder().catch(() => undefined);
    }
  }
  await setMetaValue(META_PC_DIR_HANDLE, null);
}

export async function listLocalFolderFiles(): Promise<{
  ok: boolean;
  files: FolderProjectFile[];
  needsPermission?: boolean;
  error?: string;
}> {
  const mode = getFolderSupportMode();

  if (mode === 'android' && window.AndroidFolderBridge) {
    try {
      const parsed = JSON.parse(window.AndroidFolderBridge.listProjectFiles()) as {
        ok?: boolean;
        files?: FolderProjectFile[];
        error?: string;
      };
      if (!parsed.ok) {
        return { ok: false, files: [], error: parsed.error || 'Kunne ikke lese mappen.' };
      }
      const sorted = (parsed.files || []).sort((a, b) => b.lastModified - a.lastModified);
      return { ok: true, files: sorted };
    } catch (err) {
      return {
        ok: false,
        files: [],
        error: err instanceof Error ? err.message : 'Feil ved lesing av mappe.',
      };
    }
  }

  if (mode === 'ios') {
    const plugin = getIosNativePlugin();
    if (!plugin) return { ok: false, files: [], error: 'iOS-mappekobling er ikke tilgjengelig.' };
    try {
      const parsed = await plugin.listProjectFiles();
      if (!parsed.ok) {
        return { ok: false, files: [], error: parsed.error || 'Kunne ikke lese mappen.' };
      }
      const sorted = (parsed.files || []).sort((a, b) => b.lastModified - a.lastModified);
      return { ok: true, files: sorted };
    } catch (err) {
      return {
        ok: false,
        files: [],
        error: err instanceof Error ? err.message : 'Feil ved lesing av mappe.',
      };
    }
  }

  if (mode === 'pc-fsa') {
    const handle = await getMetaValue<FsaDirectoryHandle>(META_PC_DIR_HANDLE);
    if (!handle) {
      return { ok: false, files: [], error: 'Ingen lokal mappe er valgt.' };
    }
    try {
      if (handle.queryPermission) {
        const perm = await handle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          return { ok: false, files: [], needsPermission: true };
        }
      }
      const files: FolderProjectFile[] = [];
      for await (const entry of handle.values()) {
        if (entry.kind !== 'file') continue;
        const lower = entry.name.toLowerCase();
        if (!lower.endsWith('.json')) continue;
        try {
          const f = await entry.getFile();
          files.push({
            name: entry.name,
            size: f.size,
            lastModified: f.lastModified,
          });
        } catch {
          // Skip unreadable entry
        }
      }
      files.sort((a, b) => b.lastModified - a.lastModified);
      return { ok: true, files };
    } catch (err) {
      return {
        ok: false,
        files: [],
        error: err instanceof Error ? err.message : 'Kunne ikke lese filer fra mappen.',
      };
    }
  }

  return { ok: false, files: [], error: 'Lokal mappekobling støttes ikke her.' };
}

export async function readProjectFromLocalFolder(fileName: string): Promise<{
  ok: boolean;
  rawProject?: unknown;
  meta?: LoadedProjectFileMeta;
  lastModified?: number;
  error?: string;
}> {
  const mode = getFolderSupportMode();

  if (mode === 'android' && window.AndroidFolderBridge) {
    try {
      const parsed = JSON.parse(window.AndroidFolderBridge.readProjectFile(fileName)) as {
        ok?: boolean;
        base64?: string;
        lastModified?: number;
        error?: string;
      };
      if (!parsed.ok || !parsed.base64) {
        return { ok: false, error: parsed.error || 'Kunne ikke lese prosjektfilen.' };
      }
      const text = base64ToUtf8(parsed.base64);
      const result = parseProjectJsonWithMeta(text);
      return {
        ok: true,
        rawProject: result.project,
        meta: result.meta,
        lastModified: parsed.lastModified || Date.now(),
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke åpne prosjektfilen.',
      };
    }
  }

  if (mode === 'ios') {
    const plugin = getIosNativePlugin();
    if (!plugin) return { ok: false, error: 'iOS-mappekobling er ikke tilgjengelig.' };
    try {
      const parsed = await plugin.readProjectFile({ fileName });
      if (!parsed.ok || !parsed.base64) {
        return { ok: false, error: parsed.error || 'Kunne ikke lese prosjektfilen.' };
      }
      const text = base64ToUtf8(parsed.base64);
      const result = parseProjectJsonWithMeta(text);
      return {
        ok: true,
        rawProject: result.project,
        meta: result.meta,
        lastModified: parsed.lastModified || Date.now(),
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke åpne prosjektfilen.',
      };
    }
  }

  if (mode === 'pc-fsa') {
    const handle = await getMetaValue<FsaDirectoryHandle>(META_PC_DIR_HANDLE);
    if (!handle) return { ok: false, error: 'Ingen lokal mappe er valgt.' };
    try {
      if (handle.queryPermission && handle.requestPermission) {
        const perm = await handle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          const granted = await handle.requestPermission({ mode: 'readwrite' });
          if (granted !== 'granted') {
            return { ok: false, error: 'Mangler tilgang til lokal mappe.' };
          }
        }
      }
      const fh = await handle.getFileHandle(fileName);
      const file = await fh.getFile();
      const text = await file.text();
      const result = parseProjectJsonWithMeta(text);
      return {
        ok: true,
        rawProject: result.project,
        meta: result.meta,
        lastModified: file.lastModified,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke lese prosjektfilen.',
      };
    }
  }

  return { ok: false, error: 'Lokal mappekobling støttes ikke her.' };
}

/**
 * Lagrer prosjektet til koblet lokal mappe i kompakt v3-format (med asset-deduplisering).
 * Sjekker automatisk om filen på disken er endret av en annen enhet (f.eks. OneDrive) før overskriving,
 * med mindre `forceOverwrite: true` er angitt.
 */
export async function writeProjectToLocalFolder(
  project: ProjectData,
  options?: {
    preferredFileName?: string;
    forceOverwrite?: boolean;
  }
): Promise<WriteFolderResult> {
  const mode = getFolderSupportMode();
  const existingRecord = await getProjectMetaRecord(project.id);
  const targetName =
    options?.preferredFileName ||
    existingRecord?.linkedFolderFileName ||
    buildProjectFileName(project, false);
  const nextSaveCounter = (existingRecord?.linkedFolderSaveCounter ?? 0) + 1;
  const forceOverwrite = Boolean(options?.forceOverwrite);

  const isSameLinkedFile = Boolean(
    existingRecord?.linkedFolderFileName &&
      existingRecord.linkedFolderFileName.toLowerCase() === targetName.toLowerCase()
  );
  const knownLastModified = isSameLinkedFile
    ? existingRecord?.linkedFolderLastModified ?? 0
    : 0;

  if (mode === 'android' && window.AndroidFolderBridge) {
    try {
      if (!forceOverwrite && window.AndroidFolderBridge.getFileInfo) {
        const info = JSON.parse(window.AndroidFolderBridge.getFileInfo(targetName)) as {
          ok?: boolean;
          exists?: boolean;
          lastModified?: number;
        };
        if (info.ok && info.exists) {
          const diskMtime = info.lastModified ?? 0;
          if (!isSameLinkedFile) {
            return {
              ok: false,
              conflict: true,
              conflictReason: 'file-exists',
              fileName: targetName,
              diskLastModified: diskMtime,
              suggestedCopyName: buildConflictCopyFileName(targetName),
            };
          }
          if (knownLastModified > 0 && diskMtime > knownLastModified + 2000) {
            return {
              ok: false,
              conflict: true,
              conflictReason: 'modified-externally',
              fileName: targetName,
              diskLastModified: diskMtime,
              suggestedCopyName: buildConflictCopyFileName(targetName),
            };
          }
        }
      }

      const { json, deduplicatedSavedRefs } = serializeProjectEnvelope(project, {
        saveCounter: nextSaveCounter,
        pretty: false,
      });
      const b64 = utf8ToBase64(json);
      const parsed = JSON.parse(
        window.AndroidFolderBridge.writeProjectFile(targetName, b64)
      ) as {
        ok?: boolean;
        fileName?: string;
        lastModified?: number;
        error?: string;
      };
      if (!parsed.ok) {
        return { ok: false, error: parsed.error || 'Kunne ikke lagre til lokal mappe.' };
      }
      const savedName = parsed.fileName || targetName;
      await saveProjectToLibrary(project, {
        fileName: savedName,
        lastModified: parsed.lastModified || Date.now(),
        saveCounter: nextSaveCounter,
      });
      return { ok: true, fileName: savedName, deduplicatedSavedRefs };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke lagre til lokal mappe.',
      };
    }
  }

  if (mode === 'ios') {
    const plugin = getIosNativePlugin();
    if (!plugin) {
      return { ok: false, error: 'iOS-mappekobling er ikke tilgjengelig.' };
    }
    try {
      if (!forceOverwrite) {
        const info = await plugin.getFileInfo({ fileName: targetName });
        if (info.ok && info.exists) {
          const diskMtime = info.lastModified ?? 0;
          if (!isSameLinkedFile) {
            return {
              ok: false,
              conflict: true,
              conflictReason: 'file-exists',
              fileName: targetName,
              diskLastModified: diskMtime,
              suggestedCopyName: buildConflictCopyFileName(targetName),
            };
          }
          if (knownLastModified > 0 && diskMtime > knownLastModified + 2000) {
            return {
              ok: false,
              conflict: true,
              conflictReason: 'modified-externally',
              fileName: targetName,
              diskLastModified: diskMtime,
              suggestedCopyName: buildConflictCopyFileName(targetName),
            };
          }
        }
      }

      const { json, deduplicatedSavedRefs } = serializeProjectEnvelope(project, {
        saveCounter: nextSaveCounter,
        pretty: false,
      });
      const b64 = utf8ToBase64(json);
      const parsed = await plugin.writeProjectFile({
        fileName: targetName,
        base64Content: b64,
      });
      if (!parsed.ok) {
        return { ok: false, error: parsed.error || 'Kunne ikke lagre til lokal mappe.' };
      }
      const savedName = parsed.fileName || targetName;
      await saveProjectToLibrary(project, {
        fileName: savedName,
        lastModified: parsed.lastModified || Date.now(),
        saveCounter: nextSaveCounter,
      });
      return { ok: true, fileName: savedName, deduplicatedSavedRefs };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke lagre til lokal mappe.',
      };
    }
  }

  if (mode === 'pc-fsa') {
    const handle = await getMetaValue<FsaDirectoryHandle>(META_PC_DIR_HANDLE);
    if (!handle) {
      return { ok: false, error: 'Ingen lokal mappe er koblet til.' };
    }
    try {
      if (handle.queryPermission && handle.requestPermission) {
        const perm = await handle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          const granted = await handle.requestPermission({ mode: 'readwrite' });
          if (granted !== 'granted') {
            return {
              ok: false,
              needsPermission: true,
              error: 'Mangler skrivetilgang til mappen.',
            };
          }
        }
      }

      // Conflict check: see if target file already exists on disk
      if (!forceOverwrite) {
        let existingDiskFile: File | null = null;
        try {
          const existingHandle = await handle.getFileHandle(targetName, { create: false });
          existingDiskFile = await existingHandle.getFile();
        } catch {
          existingDiskFile = null;
        }

        if (existingDiskFile) {
          const diskMtime = existingDiskFile.lastModified;
          if (!isSameLinkedFile) {
            return {
              ok: false,
              conflict: true,
              conflictReason: 'file-exists',
              fileName: targetName,
              diskLastModified: diskMtime,
              suggestedCopyName: buildConflictCopyFileName(targetName),
            };
          }
          if (knownLastModified > 0 && diskMtime > knownLastModified + 2000) {
            return {
              ok: false,
              conflict: true,
              conflictReason: 'modified-externally',
              fileName: targetName,
              diskLastModified: diskMtime,
              suggestedCopyName: buildConflictCopyFileName(targetName),
            };
          }
        }
      }

      const { json, deduplicatedSavedRefs } = serializeProjectEnvelope(project, {
        saveCounter: nextSaveCounter,
        pretty: false,
      });
      const fh = await handle.getFileHandle(targetName, { create: true });
      const writable = await fh.createWritable();
      await writable.write(json);
      await writable.close();

      let newLastModified = Date.now();
      try {
        const writtenFile = await fh.getFile();
        newLastModified = writtenFile.lastModified;
      } catch {
        // Fallback to current timestamp
      }

      await saveProjectToLibrary(project, {
        fileName: targetName,
        lastModified: newLastModified,
        saveCounter: nextSaveCounter,
      });
      return { ok: true, fileName: targetName, deduplicatedSavedRefs };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke skrive fil til mappen.',
      };
    }
  }

  return { ok: false, error: 'Lokal mappekobling støttes ikke i denne nettleseren.' };
}
