declare global {
  interface Window {
    AndroidDownloader?: {
      saveBase64File: (base64Data: string, fileName: string, mimeType: string) => void;
    };
  }
}

function guessMimeType(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.json') || lower.endsWith('.elektroplan')) return 'application/json';
  if (lower.endsWith('.dxf')) return 'application/dxf';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.html')) return 'text/html';
  return 'application/octet-stream';
}

function sendDataUrlToAndroid(dataUrl: string, fileName: string, fallbackMime?: string) {
  const bridge = window.AndroidDownloader;
  if (!bridge) return;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return;
  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([^;]+)/i);
  const mimeType =
    (mimeMatch && mimeMatch[1]) || fallbackMime || guessMimeType(fileName);
  const isBase64 = /;base64$/i.test(header);
  const base64Data = isBase64
    ? payload
    : window.btoa(unescape(encodeURIComponent(decodeURIComponent(payload))));
  bridge.saveBase64File(base64Data, fileName, mimeType);
}

/**
 * Når webappen kjører inne i Android-APK-en (Capacitor WebView), fanges alle
 * blob:- og data:-nedlastinger (<a download>, jsPDF.save, PNG-eksport, prosjektfil)
 * automatisk opp og lagres direkte i Androids Nedlastinger-mappe.
 */
export function installAndroidDownloadBridge(): void {
  if (typeof window === 'undefined' || !window.AndroidDownloader) return;

  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function patchedAnchorClick() {
    const href = this.getAttribute('href') || this.href || '';
    const hasDownload = this.hasAttribute('download');

    if (hasDownload && (href.startsWith('blob:') || href.startsWith('data:'))) {
      const fileName =
        (this.getAttribute('download') || '').trim() ||
        `nodia-installasjonsplan-${Date.now()}`;

      if (href.startsWith('data:')) {
        sendDataUrlToAndroid(href, fileName);
        return;
      }

      fetch(href)
        .then((res) => res.blob())
        .then((blob) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              sendDataUrlToAndroid(reader.result, fileName, blob.type);
            }
          };
          reader.readAsDataURL(blob);
        })
        .catch(() => {
          origClick.call(this);
        });
      return;
    }

    return origClick.call(this);
  };
}
