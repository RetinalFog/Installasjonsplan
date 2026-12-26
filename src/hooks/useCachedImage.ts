import { useEffect, useState } from 'react';

// Small symbol SVGs (< 50 KB) stay permanently cached for instant zero-flicker rendering.
// Large images (PDF floor-plan backgrounds & site photos) use a bounded LRU cache to prevent RAM bloat.
const SMALL_IMAGE_THRESHOLD = 50_000;
const MAX_LARGE_IMAGES = 24;

const smallImageCache = new Map<string, HTMLImageElement>();
const largeImageCache = new Map<string, HTMLImageElement>();

function getCachedImage(cacheKey: string, isSmall: boolean): HTMLImageElement | undefined {
  if (isSmall) {
    return smallImageCache.get(cacheKey);
  }
  const hit = largeImageCache.get(cacheKey);
  if (hit) {
    largeImageCache.delete(cacheKey);
    largeImageCache.set(cacheKey, hit);
  }
  return hit;
}

function setCachedImage(cacheKey: string, isSmall: boolean, img: HTMLImageElement): void {
  if (isSmall) {
    smallImageCache.set(cacheKey, img);
    return;
  }
  if (largeImageCache.has(cacheKey)) {
    largeImageCache.delete(cacheKey);
  } else if (largeImageCache.size >= MAX_LARGE_IMAGES) {
    const oldestKey = largeImageCache.keys().next().value;
    if (oldestKey !== undefined) {
      largeImageCache.delete(oldestKey);
    }
  }
  largeImageCache.set(cacheKey, img);
}

/**
 * Re-colors dark-line SVG data URLs to crisp white line-art for Dark Canvas mode
 * without any per-frame canvas filter overhead.
 */
function buildInvertedSvgDataUrl(src: string): string | null {
  const utf8Prefix = 'data:image/svg+xml;charset=utf-8,';
  const plainPrefix = 'data:image/svg+xml,';
  const isUtf8 = src.startsWith(utf8Prefix);
  const isPlain = !isUtf8 && src.startsWith(plainPrefix);
  if (!isUtf8 && !isPlain) return null;

  try {
    const rawSvg = decodeURIComponent(
      src.slice(isUtf8 ? utf8Prefix.length : plainPrefix.length)
    );
    // Swap white fills first via placeholder so new light strokes aren't overwritten
    const transformed = rawSvg
      .replace(/#ffffff\b/gi, '__DARK_BG__')
      .replace(/#fff\b/gi, '__DARK_BG__')
      .replace(/fill="white"/gi, 'fill="__DARK_BG__"')
      .replace(/#0f172a\b/gi, '#f1f5f9')
      .replace(/#1e293b\b/gi, '#e2e8f0')
      .replace(/#000000\b/gi, '#f1f5f9')
      .replace(/#000\b/gi, '#f1f5f9')
      .replace(/stroke="black"/gi, 'stroke="#f1f5f9"')
      .replace(/fill="black"/gi, 'fill="#f1f5f9"')
      .replace(/__DARK_BG__/g, '#141b26');
    return `${utf8Prefix}${encodeURIComponent(transformed)}`;
  } catch {
    return null;
  }
}

/**
 * Inverts a loaded raster image once onto an offscreen canvas (invert + hue-rotate 180°),
 * turning white architect PDFs dark while preserving colored markings and alpha transparency.
 */
function invertRasterImageOnce(
  sourceImg: HTMLImageElement,
  preserveAlpha: boolean
): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    try {
      const w = sourceImg.naturalWidth || sourceImg.width;
      const h = sourceImg.naturalHeight || sourceImg.height;
      if (w < 1 || h < 1) {
        resolve(sourceImg);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(sourceImg);
        return;
      }
      ctx.filter = 'invert(1) hue-rotate(180deg)';
      ctx.drawImage(sourceImg, 0, 0, w, h);
      const outUrl = preserveAlpha
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', 0.9);
      const outImg = new window.Image();
      outImg.onload = () => resolve(outImg);
      outImg.onerror = () => resolve(sourceImg);
      outImg.src = outUrl;
    } catch {
      resolve(sourceImg);
    }
  });
}

export function useCachedImage(
  src?: string,
  invertForDarkCanvas = false
): HTMLImageElement | undefined {
  const cacheKey = src ? (invertForDarkCanvas ? `dark::${src}` : src) : '';
  const isSmall = src ? src.length <= SMALL_IMAGE_THRESHOLD : true;

  const [image, setImage] = useState<HTMLImageElement | undefined>(() =>
    cacheKey ? getCachedImage(cacheKey, isSmall) : undefined
  );

  useEffect(() => {
    if (!src || !cacheKey) {
      setImage(undefined);
      return;
    }

    const cached = getCachedImage(cacheKey, isSmall);
    if (cached && cached.complete) {
      setImage(cached);
      return;
    }

    let cancelled = false;

    if (invertForDarkCanvas) {
      const invertedSvg = buildInvertedSvgDataUrl(src);
      if (invertedSvg) {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          setCachedImage(cacheKey, isSmall, img);
          if (!cancelled) setImage(img);
        };
        img.onerror = () => {
          if (!cancelled) setImage(undefined);
        };
        img.src = invertedSvg;
        return () => {
          cancelled = true;
        };
      }

      // Raster image / PDF background: load base image then invert once into cache
      const baseCached = getCachedImage(src, isSmall);
      const preserveAlpha = !src.startsWith('data:image/jpeg') && !src.startsWith('data:image/jpg');
      const runInvert = (loadedBase: HTMLImageElement) => {
        invertRasterImageOnce(loadedBase, preserveAlpha).then((invImg) => {
          setCachedImage(cacheKey, isSmall, invImg);
          if (!cancelled) setImage(invImg);
        });
      };

      if (baseCached && baseCached.complete) {
        runInvert(baseCached);
      } else {
        const baseImg = new window.Image();
        baseImg.crossOrigin = 'anonymous';
        baseImg.onload = () => {
          setCachedImage(src, isSmall, baseImg);
          runInvert(baseImg);
        };
        baseImg.onerror = () => {
          if (!cancelled) setImage(undefined);
        };
        baseImg.src = src;
      }

      return () => {
        cancelled = true;
      };
    }

    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setCachedImage(cacheKey, isSmall, img);
      if (!cancelled) {
        setImage(img);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setImage(undefined);
      }
    };
    img.src = src;

    return () => {
      cancelled = true;
    };
  }, [src, cacheKey, isSmall, invertForDarkCanvas]);

  return image;
}
