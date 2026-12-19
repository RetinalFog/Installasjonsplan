import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { installAndroidDownloadBridge } from './utils/androidDownloadBridge';

installAndroidDownloadBridge();

// Register lightweight offline PWA service worker when served over HTTPS (e.g. GitHub Pages)
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  window.location.protocol === 'https:' &&
  window.location.hostname !== 'localhost' &&
  !window.AndroidDownloader
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore registration issues gracefully
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
