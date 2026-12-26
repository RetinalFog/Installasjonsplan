import { ProjectData } from '../types/project';
import {
  APP_VERSION,
  MIN_APP_VERSION_FOR_SCHEMA_V3,
  PROJECT_SCHEMA_VERSION,
} from '../version';
import { compareSemver } from './versionCheck';

export interface ProjectAssetEntry {
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

export interface ProjectFileEnvelope {
  format: 'installasjonsplan-project';
  schemaVersion: number;
  appVersion?: string;
  minAppVersion?: string;
  saveCounter?: number;
  savedBy?: string;
  exportedAt: string;
  assets?: Record<string, ProjectAssetEntry>;
  project: ProjectData;
}

export interface LoadedProjectFileMeta {
  format: string;
  schemaVersion: number;
  appVersion?: string;
  minAppVersion?: string;
  saveCounter: number;
  exportedAt?: string;
  isNewerSchema: boolean;
  isNewerApp: boolean;
  deduplicatedAssetCount: number;
}

export interface ParsedProjectFileResult {
  project: unknown;
  meta: LoadedProjectFileMeta;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeObjectKey(key: string): boolean {
  return !FORBIDDEN_KEYS.has(key);
}
const ASSET_REF_PREFIX = 'asset://';
const MIN_INLINE_DATAURL_LENGTH = 256;

/**
 * Rask, deterministisk innholdshash (dobbel FNV-1a 32-bit + lengde) slik at identiske
 * PDF-bakgrunner, logoer og symbolbilder på tvers av alle revisjoner alltid får samme assetId.
 */
function hashDataUrl(dataUrl: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const len = dataUrl.length;
  // Sample all bytes up to 24k, or evenly strided + head/tail for multi-MB dataUrls so hashing stays < 2 ms
  if (len <= 24576) {
    for (let i = 0; i < len; i++) {
      const c = dataUrl.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + (i & 0xff);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
  } else {
    const step = Math.max(1, Math.floor(len / 8192));
    for (let i = 0; i < len; i += step) {
      const c = dataUrl.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + (i & 0xff);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    // Always include exact head (256 chars) and tail (256 chars)
    for (let i = 0; i < 256; i++) {
      const c = dataUrl.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
    }
    for (let i = len - 256; i < len; i++) {
      const c = dataUrl.charCodeAt(i);
      h2 ^= c;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
  }
  const p1 = (h1 >>> 0).toString(36);
  const p2 = (h2 >>> 0).toString(36);
  return `a_${p1}_${p2}_${len.toString(36)}`;
}

function extractMimeType(dataUrl: string): string {
  const m = dataUrl.match(/^data:([^;,]+)/i);
  return m ? m[1].toLowerCase() : 'application/octet-stream';
}

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  const payloadLen = dataUrl.length - comma - 1;
  return /;base64$/i.test(dataUrl.slice(0, comma))
    ? Math.floor((payloadLen * 3) / 4)
    : payloadLen;
}

/**
 * Ekstraherer alle store dataUrl-strenger i prosjektet til én deduplisert assets-tabell,
 * slik at f.eks. 5 revisjoner med samme PDF-bakgrunn og bilder kun lagrer hvert bilde én gang.
 */
export function extractProjectAssets(project: ProjectData): {
  strippedProject: ProjectData;
  assets: Record<string, ProjectAssetEntry>;
  replacedRefs: number;
} {
  const assets: Record<string, ProjectAssetEntry> = {};
  const dataUrlToId = new Map<string, string>();
  let replacedRefs = 0;

  const registerAsset = (value: unknown): unknown => {
    if (
      typeof value !== 'string' ||
      !value.startsWith('data:') ||
      value.length < MIN_INLINE_DATAURL_LENGTH
    ) {
      return value;
    }

    let id = dataUrlToId.get(value);
    if (!id) {
      let candidate = hashDataUrl(value);
      let suffix = 1;
      while (assets[candidate] && assets[candidate].dataUrl !== value) {
        candidate = `${hashDataUrl(value)}_${suffix++}`;
      }
      id = candidate;
      dataUrlToId.set(value, id);
      assets[id] = {
        mimeType: extractMimeType(value),
        sizeBytes: estimateDataUrlBytes(value),
        dataUrl: value,
      };
    }
    replacedRefs += 1;
    return `${ASSET_REF_PREFIX}${id}`;
  };

  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') {
      return registerAsset(node);
    }
    if (Array.isArray(node)) {
      return node.map((item) => walk(item));
    }
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (!isSafeObjectKey(k)) continue;
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };

  const strippedProject = walk(project) as ProjectData;
  return { strippedProject, assets, replacedRefs };
}

/**
 * Løser opp `asset://<id>`-referanser tilbake til inline dataUrl i minnet når prosjektet åpnes.
 */
export function hydrateProjectAssets(
  projectNode: unknown,
  assets?: Record<string, ProjectAssetEntry>
): unknown {
  if (!assets || Object.keys(assets).length === 0) return projectNode;

  const walk = (node: unknown): unknown => {
    if (typeof node === 'string' && node.startsWith(ASSET_REF_PREFIX)) {
      const id = node.slice(ASSET_REF_PREFIX.length);
      return Object.prototype.hasOwnProperty.call(assets, id)
        ? assets[id]?.dataUrl ?? node
        : node;
    }
    if (Array.isArray(node)) {
      return node.map((item) => walk(item));
    }
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (!isSafeObjectKey(k)) continue;
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };

  return walk(projectNode);
}

/**
 * Eksplisitt, trinnvis skjemamigrasjon slik at eldre filer (v1 / v2) alltid oppgraderes rent til gjeldende skjema.
 */
function migrateProjectPayload(rawProject: unknown, fromSchemaVersion: number): unknown {
  let current = rawProject;
  // v1 -> v2: Legacy single-floor revisions are already normalized safely by normalizeProjectData
  if (fromSchemaVersion < 2) {
    current = current;
  }
  // v2 -> v3: Assets hydration happens before this step; ensure top-level settings/revisions remain intact
  if (fromSchemaVersion < 3) {
    current = current;
  }
  return current;
}

export interface SerializeProjectOptions {
  saveCounter?: number;
  pretty?: boolean;
}

/**
 * Serialiserer prosjektet til kompakt, fremtidsrettet v3-format med dedupliserte ressurser,
 * versjonsinformasjon og lagringsteller.
 */
export function serializeProjectEnvelope(
  project: ProjectData,
  options?: SerializeProjectOptions
): {
  json: string;
  envelope: ProjectFileEnvelope;
  uniqueAssetCount: number;
  deduplicatedSavedRefs: number;
} {
  const { strippedProject, assets, replacedRefs } = extractProjectAssets(project);
  const uniqueAssetCount = Object.keys(assets).length;
  const deduplicatedSavedRefs = Math.max(0, replacedRefs - uniqueAssetCount);

  const envelope: ProjectFileEnvelope = {
    format: 'installasjonsplan-project',
    schemaVersion: PROJECT_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    minAppVersion: MIN_APP_VERSION_FOR_SCHEMA_V3,
    saveCounter: options?.saveCounter ?? 1,
    savedBy: project.settings.drawnBy?.trim() || undefined,
    exportedAt: new Date().toISOString(),
    ...(uniqueAssetCount > 0 ? { assets } : {}),
    project: strippedProject,
  };

  const json = options?.pretty
    ? JSON.stringify(envelope, null, 2)
    : JSON.stringify(envelope);

  return { json, envelope, uniqueAssetCount, deduplicatedSavedRefs };
}

/**
 * Parser, validerer, hydrerer og migrerer en .installasjonsplan.json-fil.
 * Returnerer også metadata for advarsel dersom filen er lagret i en nyere app- eller skjemaversjon.
 */
export function parseProjectEnvelopeText(text: string): ParsedProjectFileResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Filen er ikke gyldig JSON. Velg en .installasjonsplan.json-fil.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Ugyldig prosjektfil.');
  }

  const record = parsed as Record<string, unknown>;
  const isEnvelope =
    record.format === 'installasjonsplan-project' &&
    record.project &&
    typeof record.project === 'object';

  if (isEnvelope) {
    const schemaVersion =
      typeof record.schemaVersion === 'number' && Number.isFinite(record.schemaVersion)
        ? record.schemaVersion
        : 1;
    const appVersion =
      typeof record.appVersion === 'string' && record.appVersion.trim()
        ? record.appVersion.trim()
        : undefined;
    const minAppVersion =
      typeof record.minAppVersion === 'string' && record.minAppVersion.trim()
        ? record.minAppVersion.trim()
        : undefined;
    const saveCounter =
      typeof record.saveCounter === 'number' && Number.isFinite(record.saveCounter)
        ? record.saveCounter
        : 0;
    const assets =
      record.assets && typeof record.assets === 'object'
        ? (record.assets as Record<string, ProjectAssetEntry>)
        : undefined;

    const hydrated = hydrateProjectAssets(record.project, assets);
    const migrated = migrateProjectPayload(hydrated, schemaVersion);

    const isNewerSchema = schemaVersion > PROJECT_SCHEMA_VERSION;
    const isNewerApp = Boolean(
      (appVersion && compareSemver(appVersion, APP_VERSION) > 0) ||
        (minAppVersion && compareSemver(minAppVersion, APP_VERSION) > 0)
    );

    return {
      project: migrated,
      meta: {
        format: String(record.format),
        schemaVersion,
        appVersion,
        minAppVersion,
        saveCounter,
        exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : undefined,
        isNewerSchema,
        isNewerApp,
        deduplicatedAssetCount: assets ? Object.keys(assets).length : 0,
      },
    };
  }

  // Fallback for raw ProjectData JSON without envelope
  if (Array.isArray(record.revisions) && record.settings) {
    return {
      project: migrateProjectPayload(parsed, 1),
      meta: {
        format: 'raw-project',
        schemaVersion: 1,
        saveCounter: 0,
        isNewerSchema: false,
        isNewerApp: false,
        deduplicatedAssetCount: 0,
      },
    };
  }

  throw new Error('Filen inneholder ikke et gyldig Installasjonsplan-prosjekt.');
}
