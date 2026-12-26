const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, Menu, nativeTheme, net, protocol, shell } = require('electron');

const APP_SCHEME = 'app';
const APP_HOST = 'installasjonsplan';
const DIST_DIR = path.resolve(__dirname, 'dist');

// Unlock full GPU-accelerated 2D Canvas & rasterization on Linux / Flatpak
if (
  process.platform === 'linux' &&
  process.env.DISPLAY &&
  !process.env.ELECTRON_OZONE_PLATFORM_HINT &&
  !process.argv.some((arg) => arg.startsWith('--ozone-platform'))
) {
  app.commandLine.appendSwitch('ozone-platform', 'x11');
}
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('enable-accelerated-2d-canvas');
app.commandLine.appendSwitch(
  'enable-features',
  'WaylandWindowDecorations,CanvasOopRasterization,VaapiVideoDecoder'
);

// Register privileged custom protocol BEFORE app.whenReady() so the webapp runs
// in a full Secure Context (enabling persistent IndexedDB and File System Access API).
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow = null;

function resolveDistFile(requestUrl) {
  const parsed = new URL(requestUrl);
  let relPath = decodeURIComponent(parsed.pathname || '/');
  if (relPath === '/' || relPath === '') {
    relPath = '/index.html';
  }
  const normalized = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  let targetPath = path.join(DIST_DIR, normalized);

  if (targetPath !== DIST_DIR && !targetPath.startsWith(DIST_DIR + path.sep)) {
    return path.join(DIST_DIR, 'index.html');
  }
  if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
    targetPath = path.join(DIST_DIR, 'index.html');
  }
  return targetPath;
}

function buildAppMenu() {
  const template = [
    {
      label: 'Fil',
      submenu: [
        { label: 'Lukk vindu', role: 'close' },
        { label: 'Avslutt Installasjonsplan', role: 'quit' },
      ],
    },
    {
      label: 'Rediger',
      submenu: [
        { label: 'Klipp ut', role: 'cut' },
        { label: 'Kopier', role: 'copy' },
        { label: 'Lim inn', role: 'paste' },
        { label: 'Merk alt', role: 'selectAll' },
      ],
    },
    {
      label: 'Visning',
      submenu: [
        { label: 'Last inn på nytt', role: 'reload' },
        { type: 'separator' },
        { label: 'Fullskjerm', role: 'togglefullscreen' },
        { label: 'Utviklerverktøy', role: 'toggleDevTools' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  const iconPath = path.join(DIST_DIR, 'icon-512.png');

  mainWindow = new BrowserWindow({
    title: 'Installasjonsplan',
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f172a' : '#f1f5f9',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  // Open external http(s) links (privacy policy, GitHub issues, updates) in the system browser;
  // allow only about:blank popups for HTML print views and deny all other schemes.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    }
    if (url === 'about:blank' || url === '') {
      return { action: 'allow' };
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(`${APP_SCHEME}://${APP_HOST}/`)) {
      return;
    }
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
  });

  mainWindow.loadURL(`${APP_SCHEME}://${APP_HOST}/index.html`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  protocol.handle(APP_SCHEME, (request) => {
    const filePath = resolveDistFile(request.url);
    return net.fetch(pathToFileURL(filePath).toString());
  });

  buildAppMenu();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
