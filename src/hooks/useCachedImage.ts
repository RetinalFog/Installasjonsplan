import { useEffect, useState } from 'react';

// Small symbol SVGs (< 50 KB) stay permanently cached for instant zero-flicker rendering.
// Large images (PDF floor-plan backgrounds & site photos) use a bounded LRU cache to prevent RAM bloat.
const SMALL_IMAGE_THRESHOLD = 50_000;
const MAX_LARGE_IMAGES = 24;

const smallImageCache = new Map<string, HTMLImageElement>();
const largeImageCache = new Map<string, HTMLImageElement>();

function getCachedImage(src: string): HTMLImageElement | undefined {
  if (src.length <= SMALL_IMAGE_THRESHOLD) {
    return smallImageCache.get(src);
  }
  const hit = largeImageCache.get(src);
  if (hit) {
    // Refresh LRU recency
    largeImageCache.delete(src);
    largeImageCache.set(src, hit);
  }
  return hit;
}

function setCachedImage(src: string, img: HTMLImageElement): void {
  if (src.length <= SMALL_IMAGE_THRESHOLD) {
    smallImageCache.set(src, img);
    return;
  }
  if (largeImageCache.has(src)) {
    largeImageCache.delete(src);
  } else if (largeImageCache.size >= MAX_LARGE_IMAGES) {
    const oldestKey = largeImageCache.keys().next().value;
    if (oldestKey !== undefined) {
      largeImageCache.delete(oldestKey);
    }
  }
  largeImageCache.set(src, img);
}

export function useCachedImage(src?: string): HTMLImageElement | undefined {
  const [image, setImage] = useState<HTMLImageElement | undefined>(() =>
    src ? getCachedImage(src) : undefined
  );

  useEffect(() => {
    if (!src) {
      setImage(undefined);
      return;
    }

    const cached = getCachedImage(src);
    if (cached && cached.complete) {
      setImage(cached);
      return;
    }

    let cancelled = false;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setCachedImage(src, img);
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
  }, [src]);

  return image;
}
