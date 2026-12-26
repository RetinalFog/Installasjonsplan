import {
  APP_GITHUB_RELEASES_API,
  APP_PAGES_BASE_URL,
  APP_REPO_URL,
  APP_VERSION,
} from '../version';
import { isCapacitorNativeApp, isIosNativeApp } from './iosNativeBridge';
import { isSafeExternalUrl } from './sanitizeUtils';

export interface VersionCheckResult {
  status: 'up-to-date' | 'update-available' | 'unreachable';
  currentVersion: string;
  latestVersion?: string;
  notes?: string;
  releasedAt?: string;
  downloadUrl?: string;
  /** True when running on live hosted web/PWA where reloading refreshes the app directly */
  canReloadToUpdate?: boolean;
  sourceUrl?: string;
  reason?: string;
  checkedAt: string;
}

const DISMISSED_VERSION_KEY = 'installasjonsplan-dismissed-update-v1';
const CUSTOM_UPDATE_URL_KEY = 'installasjonsplan-custom-update-url-v1';

export function compareSemver(a: string, b: string): number {
  const pa = a
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = b
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function getDismissedUpdateVersion(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_VERSION_KEY);
  } catch {
    return null;
  }
}

export function setDismissedUpdateVersion(version: string | null): void {
  try {
    if (!version) {
      window.localStorage.removeItem(DISMISSED_VERSION_KEY);
    } else {
      window.localStorage.setItem(DISMISSED_VERSION_KEY, version);
    }
  } catch {
    // Ignore storage restriction
  }
}

export function getCustomUpdateUrl(): string {
  try {
    const raw = window.localStorage.getItem(CUSTOM_UPDATE_URL_KEY) || '';
    return isSafeExternalUrl(raw) ? raw : '';
  } catch {
    return '';
  }
}

export function setCustomUpdateUrl(url: string): void {
  try {
    const clean = url.trim();
    if (!clean) {
      window.localStorage.removeItem(CUSTOM_UPDATE_URL_KEY);
    } else if (isSafeExternalUrl(clean)) {
      window.localStorage.setItem(CUSTOM_UPDATE_URL_KEY, clean);
    }
  } catch {
    // Ignore storage restriction
  }
}

interface ParsedRemoteVersion {
  version: string;
  notes?: string;
  releasedAt?: string;
  downloadUrl?: string;
}

function detectPlatformFlags() {
  const hasWindow = typeof window !== 'undefined';
  const isAndroid = Boolean(
    hasWindow &&
      (window.AndroidDownloader || /android/i.test(navigator.userAgent))
  );
  const isIos = hasWindow && isIosNativeApp();
  const isDesktopApp = Boolean(
    hasWindow && window.location.protocol === 'app:'
  );
  const isHostedWebApp = Boolean(
    hasWindow &&
      !isCapacitorNativeApp() &&
      !window.AndroidDownloader &&
      !isDesktopApp &&
      window.location.protocol === 'https:'
  );
  return { isAndroid, isIos, isDesktopApp, isHostedWebApp };
}

function pickSafeUrl(...candidates: unknown[]): string {
  for (const c of candidates) {
    if (isSafeExternalUrl(c)) return c.trim();
  }
  return APP_REPO_URL;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4500): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const sep = url.includes('?') ? '&' : '?';
    const bustUrl = `${url}${sep}t=${Date.now()}`;
    const res = await fetch(bustUrl, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    window.clearTimeout(timer);
  }
}

function extractVersionInfo(payload: unknown): ParsedRemoteVersion | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const { isAndroid, isIos, isDesktopApp } = detectPlatformFlags();

  // Standard version.json format
  if (typeof obj.version === 'string' && obj.version.trim()) {
    const downloadUrl = isDesktopApp
      ? pickSafeUrl(obj.flatpakDownloadUrl, obj.downloadPageUrl, APP_REPO_URL)
      : isAndroid
        ? pickSafeUrl(obj.apkDownloadUrl, obj.downloadPageUrl, APP_REPO_URL)
        : isIos
          ? pickSafeUrl(obj.downloadPageUrl, APP_REPO_URL)
          : pickSafeUrl(obj.htmlDownloadUrl, obj.downloadPageUrl, APP_REPO_URL);

    return {
      version: obj.version.trim().replace(/^v/i, ''),
      notes: typeof obj.notes === 'string' ? obj.notes.trim() : undefined,
      releasedAt: typeof obj.releasedAt === 'string' ? obj.releasedAt : undefined,
      downloadUrl,
    };
  }

  // GitHub Releases API format
  if (typeof obj.tag_name === 'string' && obj.tag_name.trim()) {
    let assetUrl: string | undefined;
    if (Array.isArray(obj.assets)) {
      const targetSuffix = isDesktopApp
        ? '.flatpak'
        : isAndroid
          ? '.apk'
          : !isIos
            ? '.html'
            : null;
      if (targetSuffix) {
        for (const asset of obj.assets) {
          if (
            asset &&
            typeof asset === 'object' &&
            typeof (asset as Record<string, unknown>).name === 'string' &&
            ((asset as Record<string, unknown>).name as string)
              .toLowerCase()
              .endsWith(targetSuffix) &&
            isSafeExternalUrl((asset as Record<string, unknown>).browser_download_url)
          ) {
            assetUrl = (asset as Record<string, unknown>).browser_download_url as string;
            break;
          }
        }
      }
    }

    return {
      version: obj.tag_name.trim().replace(/^v/i, ''),
      notes:
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim()
          : undefined,
      releasedAt:
        typeof obj.published_at === 'string'
          ? obj.published_at.slice(0, 10)
          : undefined,
      downloadUrl: pickSafeUrl(assetUrl, obj.html_url, APP_REPO_URL),
    };
  }

  return null;
}

/**
 * Sjekker installert app-versjon mot nyeste publiserte versjon (version.json på GitHub Pages /
 * gjeldende HTTPS-host, egen oppdaterings-URL eller GitHub Releases).
 * Feiler helt stille hvis brukeren er offline eller repoet er privat uten aktiv GitHub Pages.
 */
export async function checkForAppUpdate(options?: {
  customUrl?: string;
}): Promise<VersionCheckResult> {
  const checkedAt = new Date().toISOString();
  const candidates: string[] = [];
  const { isHostedWebApp } = detectPlatformFlags();

  const custom = (options?.customUrl ?? getCustomUpdateUrl()).trim();
  if (custom && isSafeExternalUrl(custom)) {
    candidates.push(custom);
  }

  if (typeof window !== 'undefined') {
    const proto = window.location.protocol;
    const host = window.location.hostname;
    // Check live hosted version.json if served from HTTPS or localhost (skip file:// and Capacitor native webviews)
    if (
      !isCapacitorNativeApp() &&
      (proto === 'https:' ||
        (proto === 'http:' &&
          (host === 'localhost' || host === '127.0.0.1') &&
          !window.AndroidDownloader))
    ) {
      candidates.push('./version.json');
    }
  }

  candidates.push(`${APP_PAGES_BASE_URL}/version.json`);
  candidates.push(APP_GITHUB_RELEASES_API);

  const uniqueCandidates = Array.from(new Set(candidates));

  for (const url of uniqueCandidates) {
    try {
      const json = await fetchJsonWithTimeout(url);
      const info = extractVersionInfo(json);
      if (!info) continue;

      const cmp = compareSemver(info.version, APP_VERSION);
      if (cmp > 0) {
        return {
          status: 'update-available',
          currentVersion: APP_VERSION,
          latestVersion: info.version,
          notes: info.notes,
          releasedAt: info.releasedAt,
          downloadUrl: info.downloadUrl || APP_REPO_URL,
          canReloadToUpdate: isHostedWebApp,
          sourceUrl: url,
          checkedAt,
        };
      }

      return {
        status: 'up-to-date',
        currentVersion: APP_VERSION,
        latestVersion: info.version,
        notes: info.notes,
        releasedAt: info.releasedAt,
        downloadUrl: info.downloadUrl || APP_REPO_URL,
        canReloadToUpdate: isHostedWebApp,
        sourceUrl: url,
        checkedAt,
      };
    } catch {
      // Try next endpoint quietly
    }
  }

  return {
    status: 'unreachable',
    currentVersion: APP_VERSION,
    reason:
      'Kunne ikke kontakte oppdateringskilden (du er enten offline, eller repoet er privat uten aktiv GitHub Pages).',
    checkedAt,
  };
}
