// Чи працює вже зібрана апка: відкриває її з окремим профілем, грає приклад, записує його разом
// із барабанами, зводить і дивиться, що файли справді не порожні.
// node tools/release/smoke.mjs <шлях до виконуваного файлу> [--keep]   --keep лишає файли, щоб їх послухати
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PORT = 9655;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
const exe = args.find((a) => !a.startsWith('--'));
if (!exe) throw new Error('Вкажи шлях до апки');
const profile = await mkdtemp(path.join(tmpdir(), 'kombik-smoke-'));
const folder = path.join(profile, 'музика');
const child = spawn(exe, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--mute-audio'], {
  stdio: 'ignore',
  env: { ...process.env, KOMBIK_RECORDINGS: folder, KOMBIK_HIDDEN: '1' }, // щоб не вискочити поверх того, хто саме грає
});
const fail = (text) => {
  console.log(`✖ ${text}`);
  child.kill();
  process.exit(1);
};
child.once('error', (e) => fail(`Апка не запустилась: ${e.message}`));
child.once('exit', (code) => fail(`Апка закрилась сама, код ${code}`));

let target;
for (let i = 0; i < 60 && !target; i++) {
  await sleep(500);
  const pages = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).catch(() => []);
  target = pages.find((p) => p.url.startsWith('kombik://'));
}
if (!target) fail('Вікно апки не відкрилося за пів хвилини');

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
const waiting = new Map();
const problems = [];
let id = 0;
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) waiting.get(m.id)(m.result);
  if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
};
const send = (method, params = {}) => new Promise((r) => (waiting.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
const run = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true })).result?.value;
const until = async (expression, what) => {
  for (let i = 0; i < 100; i++) {
    if (await run(expression)) return;
    await sleep(100);
  }
  fail(`Не дочекалися: ${what}. Унизу: ${await run('document.getElementById("recorder").innerText')} Повідомлення: ${await run('document.getElementById("notice").innerText')} Помилки: ${problems.join(' | ')}`);
};
const press = async (text) => {
  const done = await run(`(() => { const b = [...document.querySelectorAll('button')].find((b) => !b.disabled && b.checkVisibility() && (b.innerText.trim() === ${JSON.stringify(text)} || b.ariaLabel === ${JSON.stringify(text)})); b?.click(); return Boolean(b); })()`);
  if (!done) fail(`Немає кнопки «${text}». На екрані: ${await run("document.body.innerText.slice(-300)")}`);
};
const sees = (text) => until(`document.body.innerText.includes(${JSON.stringify(text)})`, `«${text}»`);

await send('Runtime.enable');
await send('Log.enable');
await until(`document.querySelectorAll('.tab').length === 5 && document.fonts.status === 'loaded'`, 'головний екран');

await press('Блюзовий хрип');
await press('Барабани');
await press('Послухати приклад');
await sleep(500);
await press('Записати');
await sees('Зупинити запис'); // найперший запуск свіжої збірки буває повільний: запис чекає на звук
await sleep(4000);
await press('Зупинити запис');
await sees('Збережено');
await press('Барабани');
await press('Трек'); // приклад і далі грає по колу
await press('Записати лінію');
await sees('Грай!');
await sleep(2500);
await press('Зупинити запис');
await until(`document.querySelector('.loop')`, 'записана лінія');
await press('Звести в один файл');
await sees('Готово:');
if (problems.length) fail(`Помилки на сторінці: ${problems.join(' | ')}`);

for (const file of (await readdir(folder)).filter((f) => f.endsWith('.wav'))) {
  const wav = await readFile(path.join(folder, file));
  let top = 0;
  for (let at = 44; at + 3 <= wav.length; at += 3) top = Math.max(top, Math.abs(wav.readIntLE(at, 3)) / 0x800000);
  const seconds = (wav.length - 44) / 6 / wav.readUInt32LE(24);
  if (seconds < 2 || top < 0.05) fail(`${file}: ${seconds.toFixed(1)} с, найгучніше ${top.toFixed(3)}`);
  console.log(`✔ ${file}: ${seconds.toFixed(1)} с, найгучніше ${top.toFixed(2)}`);
}
child.removeAllListeners('exit');
child.kill();
await Promise.race([new Promise((r) => child.once('exit', r)), sleep(5000)]);
if (args.includes('--keep')) console.log(`Файли: ${folder}`);
else await rm(profile, { recursive: true, force: true });
console.log('✔ Зібрана апка грає, записує й зводить');
process.exit(0);
