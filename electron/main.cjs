// App de escritorio: arranca server.cjs en un puerto local y lo muestra en una ventana.
// Nube: si existe <userData>/config.json con {"url": "https://tu-web"}, abre esa web en vez del servidor local.
const { app, BrowserWindow, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Puerto fijo: el origen (http://127.0.0.1:PUERTO) decide dónde se guardan la sesión de Firebase y la caché, así que si
 * cambiara en cada arranque habría que volver a iniciar sesión siempre. Si está ocupado se usa uno libre.
 */
const PREFERRED_PORT = 47823;

function cloudUrl() {
  try {
    const { url } = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'config.json'), 'utf8'));
    return typeof url === 'string' && /^https?:\/\//.test(url) ? url : null;
  } catch {
    return null; // sin config: modo local
  }
}

function localUrl() {
  // el asar es de solo lectura: los datos van a la carpeta del usuario (%APPDATA%\Gestor tiempo)
  process.env.DATA_FILE = path.join(app.getPath('userData'), 'gestor-datos.json');
  const server = require('../server.cjs');
  const listen = (port) =>
    new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        resolve(`http://127.0.0.1:${server.address().port}`);
      });
    });
  return listen(PREFERRED_PORT).catch(() => listen(0));
}

/** Ventanas del inicio de sesión con Google (Firebase): se abren dentro de la app para que el popup pueda devolver la sesión. */
function isAuthPopup(link) {
  try {
    const { hostname, pathname } = new URL(link);
    return hostname === 'accounts.google.com' || pathname.startsWith('/__/auth/');
  } catch {
    return false;
  }
}

app.whenReady().then(async () => {
  const url = cloudUrl() ?? (await localUrl());
  const win = new BrowserWindow({ width: 1280, height: 820, backgroundColor: '#131313', autoHideMenuBar: true, title: 'Gestor tiempo' });
  win.webContents.setWindowOpenHandler(({ url: link }) => {
    if (isAuthPopup(link)) return { action: 'allow', overrideBrowserWindowOptions: { width: 500, height: 680, autoHideMenuBar: true } };
    shell.openExternal(link); // enlaces externos al navegador, no dentro de la app
    return { action: 'deny' };
  });
  win.loadURL(url);
});

app.on('window-all-closed', () => app.quit());
