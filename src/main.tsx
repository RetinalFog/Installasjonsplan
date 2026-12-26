import React from 'react';
import ReactDOM from 'react-dom/client';
import Konva from 'konva';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';
import { installAndroidDownloadBridge } from './utils/androidDownloadBridge';
import { isCapacitorNativeApp } from './utils/iosNativeBridge';

// Cap screen pixelRatio at 2x to cut GPU memory by >50% on 3x/4x mobile displays (PDF/PNG exports remain unaffected)
if (typeof window !== 'undefined') {
  Konva.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  // Apply saved or OS dark-mode preference synchronously before first paint to avoid white flash
  try {
    let themeMode: string = 'system';
    const raw = window.localStorage.getItem('installasjonsplan-view-v1');
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: { viewSettings?: { themeMode?: string } } };
      if (parsed?.state?.viewSettings?.themeMode) {
        themeMode = parsed.state.viewSettings.themeMode;
      }
    }
    const prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = themeMode === 'dark' || (themeMode === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  } catch {
    // Ignore storage restriction
  }
}

installAndroidDownloadBridge();

// Register lightweight offline PWA service worker when served over HTTPS (e.g. GitHub Pages)
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  window.location.protocol === 'https:' &&
  window.location.hostname !== 'localhost' &&
  !window.AndroidDownloader &&
  !isCapacitorNativeApp()
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore registration issues gracefully
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
