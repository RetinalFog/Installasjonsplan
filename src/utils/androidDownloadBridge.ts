import { getIosNativePlugin, isIosNativeApp } from './iosNativeBridge';

interface FilePickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: FilePickerAcceptType[];
}

interface FileSystemWritableFileStream {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface FileSystemFileHandle {
  createWritable: () => Promise<FileSystemWritableFileStream>;
}

declare global {
  interface Window {
    AndroidDownloader?: {
      saveBase64File: (base64Data: string, fileName: string, mimeType: string) => void;
    };
    showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
  }
}

function guessMimeType(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (
    lower.endsWith('.json') ||
    lower.endsWith('.installasjonsplan') ||
    lower.endsWith('.elektroplan')
  ) {
    return 'application/json';
  }
  if (lower.endsWith('.dxf')) return 'application/dxf';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.html')) return 'text/html';
  return 'application/octet-stream';
}

function buildPickerTypes(fileName: string, mimeType: string): FilePickerAcceptType[] | undefined {
  const lower = fileName.toLowerCase();
  if (
    lower.endsWith('.installasjonsplan.json') ||
    lower.endsWith('.elektroplan.json') ||
    lower.endsWith('.json')
  ) {
    return [{ description: 'Installasjonsplan prosjekt / JSON', accept: { 'application/json': ['.json'] } }];
  }
  if (lower.endsWith('.pdf')) {
    return [{ description: 'PDF-dokument', accept: { 'application/pdf': ['.pdf'] } }];
  }
  if (lower.endsWith('.png')) {
    return [{ description: 'PNG-bilde', accept: { 'image/png': ['.png'] } }];
  }
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return [{ description: 'JPEG-bilde', accept: { 'image/jpeg': ['.jpg', '.jpeg'] } }];
  }
  if (lower.endsWith('.csv')) {
    return [{ description: 'Regneark (CSV)', accept: { 'text/csv': ['.csv'] } }];
  }
  if (lower.endsWith('.html')) {
    return [{ description: 'HTML-dokument', accept: { 'text/html': ['.html'] } }];
  }
  if (lower.endsWith('.dxf')) {
    return [{ description: 'AutoCAD DXF', accept: { 'application/dxf': ['.dxf'] } }];
  }
  if (mimeType && mimeType !== 'application/octet-stream') {
    const extMatch = lower.match(/\.[a-z0-9]{1,8}$/);
    if (extMatch) {
      return [{ description: 'Fil', accept: { [mimeType]: [extMatch[0]] } }];
    }
  }
  return undefined;
}

function dataUrlToBlob(dataUrl: string, fallbackMime: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return new Blob([], { type: fallbackMime });
  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([^;]+)/i);
  const mimeType = (mimeMatch && mimeMatch[1]) || fallbackMime;
  const isBase64 = /;base64$/i.test(header);
  if (isBase64) {
    const binStr = window.atob(payload);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  }
  return new Blob([decodeURIComponent(payload)], { type: mimeType });
}

function extractBase64FromDataUrl(
  dataUrl: string,
  fileName: string,
  fallbackMime?: string
): { base64Data: string; mimeType: string } | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([^;]+)/i);
  const mimeType =
    (mimeMatch && mimeMatch[1]) || fallbackMime || guessMimeType(fileName);
  const isBase64 = /;base64$/i.test(header);
  const base64Data = isBase64
    ? payload
    : window.btoa(unescape(encodeURIComponent(decodeURIComponent(payload))));
  return { base64Data, mimeType };
}

function sendDataUrlToAndroid(dataUrl: string, fileName: string, fallbackMime?: string) {
  const bridge = window.AndroidDownloader;
  if (!bridge) return;
  const parsed = extractBase64FromDataUrl(dataUrl, fileName, fallbackMime);
  if (!parsed) return;
  bridge.saveBase64File(parsed.base64Data, fileName, parsed.mimeType);
}

function sendDataUrlToIos(dataUrl: string, fileName: string, fallbackMime?: string) {
  const plugin = getIosNativePlugin();
  if (!plugin) return;
  const parsed = extractBase64FromDataUrl(dataUrl, fileName, fallbackMime);
  if (!parsed) return;
  plugin
    .saveBase64File({
      base64Data: parsed.base64Data,
      fileName,
      mimeType: parsed.mimeType,
    })
    .catch(() => {
      // Ignored – user cancelled or picker dismissed
    });
}

let isBridgeInstalled = false;

/**
 * Sikrer at brukeren alltid får velge hvor filer skal lagres (både PDF, PNG, CSV, HTML og prosjektfiler):
 * - I Android-APK-en: åpner Androids innebygde «Lagre som»-mappevelger (Storage Access Framework).
 * - I iOS-appen: åpner iOS «Lagre i Filer»-velgeren (UIDocumentPickerViewController).
 * - På PC (Chrome/Edge/Brave): åpner operativsystemets «Lagre som»-dialog (showSaveFilePicker),
 *   med sømløs fallback til vanlig nedlasting hvis nettleseren ikke støtter det.
 *
 * Fanger både anchor.click() og jsPDFs anchor.dispatchEvent(new MouseEvent('click')).
 */
export function installAndroidDownloadBridge(): void {
  if (typeof window === 'undefined' || isBridgeInstalled) return;
  isBridgeInstalled = true;

  const hasAndroidBridge = Boolean(window.AndroidDownloader);
  const hasIosBridge = isIosNativeApp();
  const hasDesktopSavePicker = typeof window.showSaveFilePicker === 'function';
  if (!hasAndroidBridge && !hasIosBridge && !hasDesktopSavePicker) return;

  const origClick = HTMLAnchorElement.prototype.click;
  const origDispatchEvent = HTMLAnchorElement.prototype.dispatchEvent;

  const handleAnchorDownload = (
    anchor: HTMLAnchorElement,
    runOriginalFallback: () => void
  ): boolean => {
    if (anchor.dataset.bypassSaveBridge === '1') {
      return false;
    }
    const href = anchor.getAttribute('href') || anchor.href || '';
    const hasDownload = anchor.hasAttribute('download');
    if (!hasDownload || (!href.startsWith('blob:') && !href.startsWith('data:'))) {
      return false;
    }

    const fileName =
      (anchor.getAttribute('download') || '').trim() ||
      `installasjonsplan-${Date.now()}`;
    const mimeType = guessMimeType(fileName);

    // 1. Android APK: send til MainActivity -> Intent.ACTION_CREATE_DOCUMENT (mappevelger!)
    if (window.AndroidDownloader) {
      if (href.startsWith('data:')) {
        sendDataUrlToAndroid(href, fileName, mimeType);
        return true;
      }

      fetch(href)
        .then((res) => res.blob())
        .then((blob) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              sendDataUrlToAndroid(reader.result, fileName, blob.type || mimeType);
            }
          };
          reader.readAsDataURL(blob);
        })
        .catch(() => {
          anchor.dataset.bypassSaveBridge = '1';
          runOriginalFallback();
        });
      return true;
    }

    // 1b. iOS-app (Capacitor): send til InstallasjonsplanNativePlugin -> UIDocumentPickerViewController (Filer / iCloud)
    if (isIosNativeApp()) {
      if (href.startsWith('data:')) {
        sendDataUrlToIos(href, fileName, mimeType);
        return true;
      }

      fetch(href)
        .then((res) => res.blob())
        .then((blob) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              sendDataUrlToIos(reader.result, fileName, blob.type || mimeType);
            }
          };
          reader.readAsDataURL(blob);
        })
        .catch(() => {
          anchor.dataset.bypassSaveBridge = '1';
          runOriginalFallback();
        });
      return true;
    }

    // 2. Desktop Chrome/Edge: åpne OS «Lagre som»-dialog (showSaveFilePicker)
    if (typeof window.showSaveFilePicker === 'function') {
      // Les innholdet umiddelbart før eventuelle revokeObjectURL-timere løper ut
      const blobPromise = href.startsWith('data:')
        ? Promise.resolve(dataUrlToBlob(href, mimeType))
        : fetch(href).then((res) => res.blob());

      const pickerTypes = buildPickerTypes(fileName, mimeType);
      const pickerPromise = window.showSaveFilePicker({
        suggestedName: fileName,
        ...(pickerTypes ? { types: pickerTypes } : {}),
      });

      pickerPromise
        .then(async (handle) => {
          const blob = await blobPromise;
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
        })
        .catch((err: unknown) => {
          const errName = err instanceof DOMException ? err.name : (err as { name?: string })?.name;
          // Hvis brukeren selv trykket Avbryt i Lagre som-vinduet, respekter det!
          if (errName === 'AbortError') return;
          // Ved utløpt brukergest (f.eks. veldig treg PDF-generering) -> fall sømløst tilbake til vanlig nedlasting
          anchor.dataset.bypassSaveBridge = '1';
          runOriginalFallback();
        });
      return true;
    }

    return false;
  };

  HTMLAnchorElement.prototype.click = function patchedAnchorClick() {
    const handled = handleAnchorDownload(this, () => origClick.call(this));
    if (!handled) {
      origClick.call(this);
    }
  };

  HTMLAnchorElement.prototype.dispatchEvent = function patchedDispatchEvent(event: Event) {
    if (event && event.type === 'click') {
      const handled = handleAnchorDownload(this, () => origDispatchEvent.call(this, event));
      if (handled) return true;
    }
    return origDispatchEvent.call(this, event);
  };
}
