// Малює build/icon.png (1024) і electron/drag.png (64) з build/icon.svg.  electron tools/release/icon.cjs
const { app, BrowserWindow } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../..');
app.dock?.hide();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1024, height: 1024, show: false, webPreferences: { offscreen: true } });
  const svg = Buffer.from(readFileSync(path.join(root, 'build/icon.svg'))).toString('base64');
  await win.loadURL('data:text/html,<canvas id="c"></canvas>');
  const draw = (size) => win.webContents.executeJavaScript(`new Promise((done) => { const i = new Image(); i.onload = () => { c.width = c.height = ${size}; c.getContext('2d').drawImage(i, 0, 0, ${size}, ${size}); done(c.toDataURL('image/png').split(',')[1]); }; i.src = 'data:image/svg+xml;base64,${svg}'; })`);
  writeFileSync(path.join(root, 'build/icon.png'), Buffer.from(await draw(1024), 'base64'));
  writeFileSync(path.join(root, 'electron/drag.png'), Buffer.from(await draw(64), 'base64'));
  app.quit();
});
