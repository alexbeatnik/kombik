import { Engine } from './engine.js';
import { connectScreen } from './screen-connect.js';
import { rhythmOf } from './rhythms.js';
import { recordingsScreen } from './screen-recordings.js';
import { soundScreen } from './screen-sound.js';
import { trackScreen } from './screen-track.js';
import { tunerScreen } from './screen-tuner.js';
import { store } from './store.js';
import { Studio } from './studio.js';
import { clock, h, icon } from './ui.js';

document.documentElement.dataset.platform = window.desktop.platform;
const engine = new Engine();
const studio = new Studio(engine);
const $ = (id) => document.getElementById(id);

// ——— Екрани ———
const SCREENS = { sound: ['Звук', soundScreen], tuner: ['Тюнер', tunerScreen], track: ['Трек', trackScreen], recordings: ['Записи', recordingsScreen], connect: ['Підключення', connectScreen] };
let current = null;
let screen = '';
const tabs = Object.entries(SCREENS).map(([id, [title]]) => h('button', { type: 'button', class: 'tab', 'data-screen': id, onclick: () => go(id) }, title));

function go(id) {
  current?.destroy();
  screen = id;
  current = SCREENS[id][1](engine, go, studio);
  $('screen').replaceChildren(current.element);
  $('screen').scrollTop = 0;
  tabs.forEach((t) => (t.dataset.screen === id ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current')));
  refresh();
}

// ——— Шапка ———
const meter = h('span', { class: 'meter', title: 'Рівень гітари на вході' });
const powerText = h('span', {});
const power = h('button', { type: 'button', class: 'power', onclick: () => (engine.state === 'off' || engine.state === 'error' ? engine.turnOn() : engine.turnOff()) }, h('span', { class: 'jewel' }), powerText);
$('top').append(h('strong', { class: 'brand' }, 'Комбік'), h('nav', { class: 'tabs', 'aria-label': 'Екрани' }, tabs), h('div', { class: 'spacer' }), meter, power);

// ——— Повідомлення під шапкою ———
/** Поки гітару чує лише тюнер, про навушники можна не питати: свистіти нічому. */
const stateNow = () => (engine.state === 'asking' && engine.hushed ? 'on' : engine.state);

function notice() {
  if (stateNow() === 'asking') {
    return [
      h('p', {}, h('strong', {}, 'Навушники вдягнено? '), `Звук зараз іде в «${engine.output.label || 'невідомий вихід'}», а гітару чує мікрофон. Якщо це динаміки, мікрофон почує сам себе й засвистить.`),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => engine.confirmHeadphones() }, 'Так, навушники на мені'), h('button', { type: 'button', onclick: () => engine.turnOff() }, 'Не вмикати')),
    ];
  }
  const text = engine.message || engine.recordError;
  if (!text) return [];
  const hide = () => ((engine.message = ''), (engine.recordError = ''), refresh());
  return [
    h('p', {}, text),
    h('div', { class: 'row' }, engine.denied ? h('button', { type: 'button', class: 'primary', onclick: () => window.desktop.openMicrophoneSettings() }, 'Відкрити налаштування') : null, h('button', { type: 'button', onclick: hide }, 'Зрозуміло')),
  ];
}

// ——— Запис ———
/** Та сама кнопка: на екрані «Трек» пише нову лінію поверх інших, деінде — звичайний запис. */
function toggleRecording() {
  if (engine.recording) return engine.recording.line ? studio.stopLine() : engine.stopRecording();
  if (screen === 'tuner') go('sound'); // у тюнері тиша, записувати нічого
  return screen === 'track' ? studio.recordLine() : engine.record();
}
const recordText = h('span', {});
const record = h('button', { type: 'button', class: 'record', onclick: toggleRecording }, h('span', { class: 'dot' }), recordText);
const time = h('span', { class: 'time' }, '0:00');
const wave = h('canvas', { class: 'wave', width: 640, height: 80, 'aria-hidden': 'true' });
const status = h('p', { class: 'status', 'aria-live': 'polite' });
const volume = h('input', { type: 'range', min: '0', max: '100', 'aria-label': 'Гучність у навушниках', value: String(store.settings.volume), oninput: () => engine.setVolume(Number(volume.value)) });
const drums = h('button', { type: 'button', class: 'drums', onclick: () => studio.toggleDrums() }, icon('drum'), h('span', {}, 'Барабани'));
$('recorder').append(record, time, wave, drums, status, h('label', { class: 'volume' }, h('span', {}, 'Гучність у навушниках'), volume));

const BARS = 160;
let bars = [];
let last = null;
function drawWave() {
  const g = wave.getContext('2d');
  const style = getComputedStyle(wave);
  g.clearRect(0, 0, wave.width, wave.height);
  g.fillStyle = engine.recording ? style.getPropertyValue('--record') : style.getPropertyValue('--line-strong');
  const step = wave.width / BARS;
  bars.forEach((v, i) => {
    const height = Math.max(3, Math.min(1, v) ** 0.7 * wave.height);
    g.fillRect((BARS - bars.length + i) * step, (wave.height - height) / 2, step * 0.55, height);
  });
}

function showTime() {
  const at = engine.recording?.line ? studio.position : engine.recordedSeconds;
  time.textContent = clock(Math.max(0, at ?? 0));
}
// Відлік перед лінією: скільки доль лишилося; null — палички ще не почали.
let count = null;
engine.addEventListener('step', ({ detail }) => {
  if (!engine.recording?.line || count === detail.count) return;
  count = detail.count;
  refresh();
});

let hold = 0;
engine.addEventListener('meter', ({ detail: { peak, out } }) => {
  meter.style.setProperty('--level', String(Math.min(1, Math.max(0, 1 + Math.log10(Math.max(peak, 1e-6)) / 2.5))));
  meter.classList.toggle('is-clip', peak >= 0.985);
  hold = Math.max(hold, out);
  if ((drawWave.tick = (drawWave.tick ?? 0) + 1) % 2) return;
  bars.push(hold);
  hold = 0;
  if (bars.length > BARS) bars.shift();
  drawWave();
  if (engine.recording) showTime();
});
engine.addEventListener('saved', ({ detail }) => {
  last = detail;
  refresh();
});

function refresh() {
  const state = stateNow();
  document.documentElement.dataset.state = state;
  power.setAttribute('aria-pressed', String(state === 'on'));
  powerText.textContent = { off: 'Увімкнути гітару', error: 'Увімкнути гітару', starting: 'Вмикаю…', asking: 'Чекаю на відповідь', on: 'Вимкнути гітару' }[state];
  if (state !== 'on') meter.style.setProperty('--level', '0');
  $('notice').replaceChildren(...notice());
  $('notice').hidden = !$('notice').childElementCount;

  const { recording } = engine;
  record.classList.toggle('is-on', Boolean(recording));
  recordText.textContent = recording ? 'Зупинити запис' : screen === 'track' ? 'Записати лінію' : 'Записати';
  if (!recording) time.textContent = clock(screen === 'track' ? 0 : (last?.seconds ?? 0));
  if (!recording) count = null;
  drums.setAttribute('aria-pressed', String(studio.drumming));
  const { bpm, drums: machine } = studio.track;
  drums.title = `${rhythmOf(machine.rhythm).title}, темп ${bpm}. Ритм вибирають на екрані «Трек».`;
  status.classList.toggle('is-count', Boolean(recording?.line && count !== 0));
  status.replaceChildren(...statusText(recording));
}

function statusText(recording) {
  if (recording?.line) return [count !== 0 ? `Приготуйся${count ? `: ${count}` : '…'}` : 'Грай! Записую лише гітару, інші лінії лишаються цілі.'];
  if (recording) return [studio.drumming ? 'Записую гітару разом із барабанами.' : 'Записую оброблений звук. Гучність у навушниках на запис не впливає.'];
  if (screen === 'track') return ['Нова лінія ляже поверх інших. Спершу один такт відліку.'];
  if (last) return ['Збережено. ', h('button', { type: 'button', class: 'link', onclick: () => go('recordings') }, 'Послухати й забрати файл')];
  return ['Запише звук уже з ефектами, у файл WAV.'];
}
engine.addEventListener('change', refresh);
window.desktop.onRecordKey(toggleRecording);

go('sound');
