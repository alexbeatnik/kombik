// Запускає справжню апку для перевірки: окремий профіль і папка записів, без звуку й без запиту до мікрофона.
import { appendFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { app, shell, systemPreferences } from 'electron';

const profile = process.env.KOMBIK_E2E_PROFILE;
app.setPath('userData', profile);
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (process.platform === 'darwin') systemPreferences.askForMediaAccess = async () => true;
// Нічого не відкриваємо назовні, лише записуємо, що відкрилося б.
const note = (what) => async (where) => appendFileSync(path.join(profile, 'opened.txt'), `${what} ${where}\n`);
shell.openExternal = note('сайт');
shell.openPath = note('папка');
shell.showItemInFolder = note('файл');
shell.trashItem = async (file) => {
  await note('кошик')(file);
  rmSync(file, { recursive: true }); // справжнього кошика не чіпаємо: файл лежить у тимчасовій папці
};

await import('../../electron/main.js');
