/**
 * Felles sikkerhets-, sanitiserings- og EXIF-hjelpefunksjoner.
 */

const SAFE_IMAGE_DATA_URL_PREFIX =
  /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml)(;[a-z0-9=+-]+)*,/i;

/**
 * Escaper tekst/attributter trygt for HTML og SVG/XML.
 */
export function escapeHtmlAttr(value: unknown): string {
  const s = value == null ? '' : String(value);
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validerer at en streng er en gyldig data:image/...-URL (hindrer javascript:, text/html osv.).
 * Returnerer ren streng eller null dersom den er ugyldig.
 */
export function sanitizeImageDataUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_IMAGE_DATA_URL_PREFIX.test(trimmed)) return null;
  const commaIdx = trimmed.indexOf(',');
  if (commaIdx === -1) return null;
  const header = trimmed.slice(0, commaIdx);
  const payload = trimmed.slice(commaIdx + 1);
  // Header must never contain quotes, angle brackets, or whitespace
  if (/["'<>\s]/.test(header)) return null;

  // If SVG is non-base64 text, make sure it is safely percent-encoded and sanitized
  if (/^data:image\/svg\+xml/i.test(header) && !/;base64$/i.test(header)) {
    try {
      const decoded = decodeURIComponent(payload);
      const cleaned = sanitizeSvgMarkup(decoded);
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleaned)}`;
    } catch {
      return null;
    }
  }

  return trimmed;
}

/**
 * Validerer og escaper en bilde-dataURL for trygg innsetting i HTML/SVG `src`/`href`-attributt.
 */
export function toSafeHtmlImageAttr(raw: unknown): string | null {
  const safe = sanitizeImageDataUrl(raw);
  return safe ? escapeHtmlAttr(safe) : null;
}

/**
 * Fjerner potensielt skadelige elementer og hendelseshåndterere fra opplastet SVG-kode.
 */
export function sanitizeSvgMarkup(svgText: string): string {
  return svgText
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(?:xlink:)?href\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
}

/**
 * Validerer at en ekstern URL bruker https:// (eller http:// kun for lokal utvikling på localhost).
 */
export function isSafeExternalUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Tapsfri binær fjerning av EXIF/GPS (APP1) og IPTC (APP13) metadata-segmenter fra en JPEG-fil.
 * Endrer ikke bildedata eller fargeprofil (ICC/APP2). Faller trygt tilbake til original ved avvik.
 */
export function stripJpegExifFromArrayBuffer(buffer: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return buffer;
  }

  const chunks: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  let stripped = false;

  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      return buffer;
    }
    // Skip any padding 0xFF bytes
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset++;
    }
    if (offset >= bytes.length) break;

    const marker = bytes[offset++];

    // Start of Scan (0xDA) or End of Image (0xD9): keep remaining image bytes untouched
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(bytes.subarray(offset - 2));
      break;
    }

    // Standalone markers without length payload (RST0..RST7, TEM)
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      chunks.push(new Uint8Array([0xff, marker]));
      continue;
    }

    if (offset + 2 > bytes.length) return buffer;
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) {
      return buffer;
    }

    // Strip APP1 (EXIF/GPS/XMP = 0xE1) and APP13 (IPTC/Photoshop = 0xED), preserve everything else
    if (marker === 0xe1 || marker === 0xed) {
      stripped = true;
    } else {
      chunks.push(bytes.subarray(offset - 2, offset + segLen));
    }
    offset += segLen;
  }

  if (!stripped) return buffer;

  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out.buffer;
}
