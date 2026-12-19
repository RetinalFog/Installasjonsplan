import {
  DEFAULT_CHECKLIST_STEPS,
  DEFAULT_PRINT_SETTINGS,
  ProjectData,
} from '../types/project';
import {
  buildProjectFileName,
  parseProjectJsonText,
  serializeProjectToJson,
} from './exportUtils';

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
}

interface StoredProjectRecord extends SavedProjectMeta {
  data: ProjectData;
}

export interface FolderProjectFile {
  name: string;
  size: number;
  lastModified: number;
}

export type FolderSupportMode = 'android' | 'pc-fsa' | 'unsupported';

export interface FolderConnectionStatus {
  supported: boolean;
  mode: FolderSupportMode;
  connected: boolean;
  folderName?: string;
  needsPermission?: boolean;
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

function summarizeProject(
  project: ProjectData,
  linkedFolderFileName?: string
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
    linkedFolderFileName,
  };
}

export async function saveProjectToLibrary(
  project: ProjectData,
  linkedFolderFileName?: string
): Promise<SavedProjectMeta | null> {
  try {
    const db = await openLibraryDb();
    const existing = await new Promise<StoredProjectRecord | undefined>((resolve) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(project.id);
      req.onsuccess = () => resolve(req.result as StoredProjectRecord | undefined);
      req.onerror = () => resolve(undefined);
    });

    const summary = summarizeProject(
      project,
      linkedFolderFileName !== undefined
        ? linkedFolderFileName
        : existing?.linkedFolderFileName
    );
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
      'Lokal mappekobling krever Android-appen eller Chrome/Edge via HTTPS (f.eks. GitHub Pages).',
  };
}

export async function disconnectLocalFolder(): Promise<void> {
  const mode = getFolderSupportMode();
  if (mode === 'android' && window.AndroidFolderBridge) {
    window.AndroidFolderBridge.disconnectFolder();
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
  error?: string;
}> {
  const mode = getFolderSupportMode();

  if (mode === 'android' && window.AndroidFolderBridge) {
    try {
      const parsed = JSON.parse(window.AndroidFolderBridge.readProjectFile(fileName)) as {
        ok?: boolean;
        base64?: string;
        error?: string;
      };
      if (!parsed.ok || !parsed.base64) {
        return { ok: false, error: parsed.error || 'Kunne ikke lese prosjektfilen.' };
      }
      const text = base64ToUtf8(parsed.base64);
      const rawProject = parseProjectJsonText(text);
      return { ok: true, rawProject };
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
      const rawProject = parseProjectJsonText(text);
      return { ok: true, rawProject };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke lese prosjektfilen.',
      };
    }
  }

  return { ok: false, error: 'Lokal mappekobling støttes ikke her.' };
}

export async function writeProjectToLocalFolder(
  project: ProjectData,
  preferredFileName?: string
): Promise<{
  ok: boolean;
  fileName?: string;
  needsPermission?: boolean;
  error?: string;
}> {
  const mode = getFolderSupportMode();
  const targetName = preferredFileName || buildProjectFileName(project, false);
  const jsonText = serializeProjectToJson(project);

  if (mode === 'android' && window.AndroidFolderBridge) {
    try {
      const b64 = utf8ToBase64(jsonText);
      const parsed = JSON.parse(
        window.AndroidFolderBridge.writeProjectFile(targetName, b64)
      ) as {
        ok?: boolean;
        fileName?: string;
        error?: string;
      };
      if (!parsed.ok) {
        return { ok: false, error: parsed.error || 'Kunne ikke lagre til lokal mappe.' };
      }
      const savedName = parsed.fileName || targetName;
      await saveProjectToLibrary(project, savedName);
      return { ok: true, fileName: savedName };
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
            return { ok: false, needsPermission: true, error: 'Mangler skrivetilgang til mappen.' };
          }
        }
      }
      const fh = await handle.getFileHandle(targetName, { create: true });
      const writable = await fh.createWritable();
      await writable.write(jsonText);
      await writable.close();
      await saveProjectToLibrary(project, targetName);
      return { ok: true, fileName: targetName };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Kunne ikke skrive fil til mappen.',
      };
    }
  }

  return { ok: false, error: 'Lokal mappekobling støttes ikke i denne nettleseren.' };
}
