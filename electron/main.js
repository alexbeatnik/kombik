import { app, BrowserWindow, ipcMain, Menu, nativeImage, nativeTheme, protocol, session, shell, systemPreferences } from 'electron';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { Recordings } from './recordings.js';

const ROOT = path.join(import.meta.dirname, '..', 'app');
const ORIGIN = 'kombik://app';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
};
/** Єдині сторінки, які апка може відкрити в браузері. */
const PAGES = {
  blackhole: 'https://existential.audio/blackhole/',
  cable: 'https://vb-audio.com/Cable/',
};

// Перевірки працюють без вікна на екрані: воно забирало б клавіатуру й натискання в людини, яка саме грає.
const hidden = Boolean(process.env.KOMBIK_HIDDEN);
if (hidden) app.setActivationPolicy?.('accessory');

let recordings;
let quitting = false; // завершують усю програму, а не лише закривають вікно

// Власна схема замість file://: модулі, звуковий потік і збережені звуки працюють як на звичайному сайті.
protocol.registerSchemesAsPrivileged([{ scheme: 'kombik', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const missing = () => new Response('Not found', { status: 404 });

/** Запис для програвання: шматками, щоб можна було перемотувати. */
async function serveRecording(name, track, range) {
  const file = recordings.locate(name, track);
  const size = file ? (await stat(file).catch(() => null))?.size : null;
  if (!size) return missing();
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? [];
  const start = from ? Number(from) : to ? size - Number(to) : 0;
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  if (start < 0 || start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  return new Response(Readable.toWeb(createReadStream(file, { start, end })), {
    status: range ? 206 : 200,
    headers: {
      'content-type': 'audio/wav',
      'accept-ranges': 'bytes',
      'content-length': String(end - start + 1),
      ...(range ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}),
    },
  });
}

async function serve(request) {
  const url = new URL(request.url);
  if (url.host !== 'app') return missing();
  const name = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const [, place, ...rest] = url.pathname.split('/').map(decodeURIComponent);
  if (place === 'recordings') return serveRecording(rest[0], null, request.headers.get('range'));
  if (place === 'tracks') return serveRecording(rest[1], rest[0], request.headers.get('range'));
  const file = path.join(ROOT, name);
  const type = TYPES[path.extname(file)];
  if (!type || !file.startsWith(ROOT + path.sep)) return missing();
  try {
    return new Response(await readFile(file), { headers: { 'content-type': type } });
  } catch {
    return missing();
  }
}

function allowOnlySound() {
  const ours = (origin) => (origin ?? '').startsWith(ORIGIN);
  session.defaultSession.setPermissionRequestHandler((contents, permission, done, details) => {
    const audioOnly = (details.mediaTypes ?? []).every((t) => t === 'audio');
    done(permission === 'media' && audioOnly && ours(contents.getURL()));
  });
  // Вхід гітари й вибір навушників, більше нічого.
  session.defaultSession.setPermissionCheckHandler(
    (_contents, permission, origin, details) =>
      ours(origin) && (permission === 'speaker-selection' || (permission === 'media' && details.mediaType !== 'video')),
  );
}

ipcMain.handle('microphone:ask', () => (process.platform === 'darwin' ? systemPreferences.askForMediaAccess('microphone') : true));
ipcMain.handle('microphone:settings', () => {
  const page = {
    darwin: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
    win32: 'ms-settings:privacy-microphone',
  }[process.platform];
  if (page) return shell.openExternal(page);
});
ipcMain.handle('page:open', (_event, name) => Object.hasOwn(PAGES, name) && shell.openExternal(PAGES[name]));

ipcMain.handle('recording:start', (_event, sound, rate, track) => recordings.start(String(sound), Number(rate), track));
ipcMain.on('recording:piece', async (event, samples) => {
  try {
    await recordings.add(samples);
  } catch (err) {
    // Найчастіше скінчилося місце: те, що записано, зберігаємо й кажемо про це.
    if (!recordings.current) return;
    const done = await recordings.stop().catch(() => null);
    if (!event.sender.isDestroyed()) event.sender.send('recording:failed', { full: err.code === 'ENOSPC', done });
  }
});
ipcMain.handle('recording:stop', () => recordings.stop());
ipcMain.handle('recording:list', () => recordings.list());
ipcMain.handle('recording:peaks', (_event, name, count) => recordings.peaks(name, count));
ipcMain.handle('recording:trim', (_event, name, from, to) => recordings.trim(name, from, to));
ipcMain.handle('recording:reveal', async (_event, name, track) => {
  const file = recordings.locate(name, track);
  if (file) return shell.showItemInFolder(file);
  const home = recordings.home(track);
  if (!home) return;
  await mkdir(home, { recursive: true });
  await shell.openPath(home);
});
// Усе прибране йде в кошик, а не назавжди.
ipcMain.handle('recording:trash', async (_event, name, track) => {
  const file = recordings.locate(name, track);
  if (file) await shell.trashItem(file);
});
ipcMain.handle('track:trash', async (_event, track) => {
  const home = track && recordings.home(track);
  if (home && (await stat(home).catch(() => null))) await shell.trashItem(home);
});
ipcMain.on('recording:drag', (event, name) => {
  const file = recordings.locate(name);
  if (file) event.sender.startDrag({ file, icon: nativeImage.createFromPath(path.join(import.meta.dirname, 'drag.png')) });
});

function buildMenu(win) {
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac
        ? [{ label: app.name, submenu: [{ role: 'about', label: 'Про «Комбік»' }, { type: 'separator' }, { role: 'hide', label: 'Сховати' }, { role: 'quit', label: 'Завершити' }] }]
        : []),
      {
        label: 'Запис',
        submenu: [
          { label: 'Почати або зупинити запис', accelerator: 'CmdOrCtrl+R', click: () => win.webContents.send('menu:record') },
          { label: 'Відкрити папку із записами', click: () => shell.openPath(recordings.folder) },
        ],
      },
      // Без цього меню на Mac не працюють ⌘C, ⌘V і ⌘A у полі назви.
      {
        label: 'Редагування',
        submenu: [
          { role: 'undo', label: 'Скасувати' },
          { role: 'redo', label: 'Повторити' },
          { type: 'separator' },
          { role: 'cut', label: 'Вирізати' },
          { role: 'copy', label: 'Копіювати' },
          { role: 'paste', label: 'Вставити' },
          { role: 'selectAll', label: 'Вибрати все' },
        ],
      },
      {
        label: 'Вигляд',
        submenu: [
          { role: 'resetZoom', label: 'Звичайний розмір' },
          { role: 'zoomIn', label: 'Більше' },
          { role: 'zoomOut', label: 'Менше' },
          { role: 'togglefullscreen', label: 'На весь екран' },
          ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'toggleDevTools', label: 'Інструменти розробника' }]),
        ],
      },
      ...(mac ? [{ label: 'Вікно', submenu: [{ role: 'minimize', label: 'Згорнути' }, { role: 'close', label: 'Закрити' }] }] : []),
    ]),
  );
}

function openWindow() {
  const win = new BrowserWindow({
    width: 1240,
    height: 880,
    minWidth: 960,
    minHeight: 660,
    title: 'Комбік',
    show: !hidden,
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#12171c' : '#e9edf0',
    // На Mac шапка апки й є шапкою вікна; у Windows і Linux лишаємо звичну рамку.
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 20, y: 21 } } : {}),
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'),
      backgroundThrottling: false, // звук і запис не мають збиватися, коли вікно не зверху
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  // Вікно закрили посеред запису: спершу дописуємо файл.
  win.on('close', (event) => {
    if (!recordings.current) return;
    event.preventDefault();
    recordings.stop().finally(() => {
      win.destroy();
      if (quitting) app.quit(); // притримавши вікно, ми скасували й вихід
    });
  });
  buildMenu(win);
  win.loadURL(`${ORIGIN}/`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(() => {
    recordings = new Recordings(process.env.KOMBIK_RECORDINGS ?? path.join(app.getPath('music'), 'Комбік'));
    protocol.handle('kombik', serve);
    allowOnlySound();
    openWindow();
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) openWindow();
    });
  });
  app.on('before-quit', () => (quitting = true));
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
