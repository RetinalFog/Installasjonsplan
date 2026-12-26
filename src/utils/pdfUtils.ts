import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerCode from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';
import {
  sanitizeSvgMarkup,
  stripJpegExifFromArrayBuffer,
} from './sanitizeUtils';

let workerInitialized = false;

const MAX_BACKGROUND_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_SMALL_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

function ensurePdfWorker(): void {
  if (workerInitialized) return;
  workerInitialized = true;
  try {
    const blob = new Blob([pdfWorkerCode], { type: 'text/javascript' });
    pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
  } catch {
    // Fallback if Blob workers are unavailable in a restricted WebView
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Kunne ikke lese bildefilen.'));
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(blob);
  });
}

export interface LoadedBackgroundImage {
  dataUrl: string;
  width: number;
  height: number;
  numPages?: number;
  fileName: string;
}

/**
 * Rendrer en side fra en opplastet PDF-fil til et høyoppløselig bakgrunnsbilde i nettleseren.
 * Bruker inline Blob-worker slik at PDF-import også fungerer i frittstående HTML-fil (offline / file://).
 */
export async function renderPdfToImage(
  file: File,
  pageNumber = 1,
  targetScale = 2.2
): Promise<LoadedBackgroundImage> {
  ensurePdfWorker();

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: arrayBuffer,
    isEvalSupported: false,
  });
  const pdf = await loadingTask.promise;

  const safePage = Math.min(Math.max(1, pageNumber), pdf.numPages);
  const page = await pdf.getPage(safePage);

  const baseViewport = page.getViewport({ scale: 1 });
  const maxDim = 2400;
  const maxScale = Math.min(
    targetScale,
    maxDim / Math.max(baseViewport.width, baseViewport.height)
  );
  const viewport = page.getViewport({ scale: Math.max(1, maxScale) });

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Kunne ikke opprette 2D-canvas for PDF-rendering.');
  }

  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: context,
    viewport,
  }).promise;

  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  const displayScale = Math.min(1, 1100 / Math.max(canvas.width, canvas.height));

  return {
    dataUrl,
    width: Math.round(canvas.width * displayScale),
    height: Math.round(canvas.height * displayScale),
    numPages: pdf.numPages,
    fileName: file.name,
  };
}

/**
 * Leser et opplastet bilde (PNG, JPG, WebP, SVG) og returnerer dataUrl og dimensjoner.
 * Fjerner EXIF/GPS-metadata tapsfritt fra JPEG og renser eventuell SVG-kode.
 */
export async function readImageFile(
  file: File,
  maxDisplayDim = 1100
): Promise<LoadedBackgroundImage> {
  if (file.size > MAX_BACKGROUND_IMAGE_BYTES) {
    throw new Error('Bildefilen er for stor (maks 25 MB).');
  }

  const lowerName = file.name.toLowerCase();
  const isJpeg =
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg');
  const isSvg = file.type === 'image/svg+xml' || lowerName.endsWith('.svg');

  let dataUrl: string;
  if (isJpeg) {
    const rawBuf = await file.arrayBuffer();
    const cleanBuf = stripJpegExifFromArrayBuffer(rawBuf);
    dataUrl = await blobToDataUrl(new Blob([cleanBuf], { type: 'image/jpeg' }));
  } else if (isSvg) {
    const cleanedSvg = sanitizeSvgMarkup(await file.text());
    dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanedSvg)}`;
  } else {
    dataUrl = await blobToDataUrl(file);
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Ugyldig bildeformat.'));
    img.onload = () => {
      const naturalW = img.naturalWidth || 800;
      const naturalH = img.naturalHeight || 600;
      const displayScale = Math.min(1, maxDisplayDim / Math.max(naturalW, naturalH));
      resolve({
        dataUrl,
        width: Math.round(naturalW * displayScale),
        height: Math.round(naturalH * displayScale),
        fileName: file.name,
      });
    };
    img.src = dataUrl;
  });
}

/**
 * Leser et lite symbol- eller logobilde til dataUrl (med størrelsesgrense, EXIF-fjerning og SVG-sanitisering).
 */
export async function readSmallImageDataUrl(file: File): Promise<string> {
  if (file.size > MAX_SMALL_IMAGE_BYTES) {
    throw new Error('Filen er for stor (maks 2 MB for symbol/logo).');
  }

  const lowerName = file.name.toLowerCase();
  const isSvg = file.type === 'image/svg+xml' || lowerName.endsWith('.svg');
  const isJpeg =
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg');

  if (isSvg) {
    const cleanedSvg = sanitizeSvgMarkup(await file.text());
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanedSvg)}`;
  }

  if (isJpeg) {
    const rawBuf = await file.arrayBuffer();
    const cleanBuf = stripJpegExifFromArrayBuffer(rawBuf);
    return blobToDataUrl(new Blob([cleanBuf], { type: 'image/jpeg' }));
  }

  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Ugyldig bildeformat. Velg SVG, PNG, JPG eller WebP.');
  }

  return blobToDataUrl(file);
}
