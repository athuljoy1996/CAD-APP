const { app, BrowserWindow, dialog, shell } = require('electron');

const appUrl = 'https://adam.new/cadam';

function createWindow() {
  const window = new BrowserWindow({
    title: 'CADAM',
    width: 1440,
    height: 960,
    minWidth: 960,
    minHeight: 640,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once('ready-to-show', () => window.show());

  window.webContents.setWindowOpenHandler(({ url }) => {
    const protocol = new URL(url).protocol;
    if (protocol === 'https:') return { action: 'allow' };
    if (protocol === 'mailto:' || protocol === 'tel:') {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).protocol !== 'https:') event.preventDefault();
  });

  window.loadURL(appUrl).catch((error) => {
    console.error('Unable to load CADAM:', error);
    dialog.showErrorBox(
      'Unable to open CADAM',
      'Check your internet connection and try again.',
    );
    app.quit();
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
