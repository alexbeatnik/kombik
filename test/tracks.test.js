import test from 'node:test';
import assert from 'node:assert/strict';
import { renderKit } from '../app/src/kit.js';
import { mixdown } from '../app/src/mixdown.js';
import { barOf, completeTrack, LEAD, levelGain, lineStart, newTrack, planOf, tapTempo, toggleHit, trackBars, trackSeconds } from '../app/src/tracks.js';
import { peak, RATE } from '../test-support/sound.js';

const line = (extra) => ({ id: 'a', file: 'a.wav', title: 'Рок', at: 0, seconds: 8, shift: 0, level: 70, mute: false, ...extra });

test('збережений трек: зіпсоване й чуже відкидаємо, решту лишаємо', () => {
  for (const bad of [null, {}, { id: 1 }, { id: 1, folder: '../..' }, 'трек']) assert.equal(completeTrack(bad)?.folder ?? null, null);
  const t = completeTrack({ id: 't', folder: 'Моя/пісня', bpm: 9999, drums: { rhythm: 'немає', every: 5, level: 'х', rows: { kick: 'x', snare: 'x'.repeat(16), хтось: 'x'.repeat(16) } }, lines: [{ id: 'l', file: 'a.wav', shift: 1e9 }, { id: 'без файлу' }] });
  assert.equal(t.folder, 'Моя пісня');
  assert.equal(t.bpm, 220);
  assert.deepEqual(t.drums, { on: true, rhythm: 'rock', kit: 'live', level: 70, every: 4, rows: { snare: 'x'.repeat(16) } });
  assert.equal(t.lines.length, 1);
  assert.equal(t.lines[0].shift, 400);
  assert.deepEqual(completeTrack(JSON.parse(JSON.stringify(t))), t);
  const [first, second] = [newTrack([]), newTrack([newTrack([])])];
  assert.deepEqual([first.title, second.title, first.lines.length], ['Трек 1', 'Трек 2', 0]);
});

test('довжина трека: у цілих тактах, вимкнені лінії не рахуємо', () => {
  const track = { ...newTrack([]), bpm: 120 }; // такт — дві секунди
  assert.equal(barOf(track), 2);
  assert.equal(trackBars(track), 1);
  assert.equal(trackBars({ ...track, lines: [line({ seconds: 8 + LEAD })] }), 4);
  assert.equal(trackBars({ ...track, lines: [line({ seconds: 8.15 + LEAD })] }), 4, 'крихта за рискою — не новий такт');
  assert.equal(trackBars({ ...track, lines: [line({ seconds: 9 + LEAD }), line({ at: 20, mute: true })] }), 5);
  assert.equal(trackSeconds({ ...track, lines: [line({ mute: true })] }), 0);
});

test('малюнок ритму й темп на дотик', () => {
  const rows = toggleHit({ kick: 'X...' }, 'kick', 0, 4);
  assert.deepEqual(toggleHit(rows, 'snare', 2, 4), { kick: '....', snare: '..x.' });
  assert.equal(tapTempo([0]), null);
  assert.equal(tapTempo([0, 500, 1000, 1500]), 120);
  assert.equal(tapTempo([0, 10]), 220);
});

test('зведення: лінії й барабани збігаються до семпла, гучність і вимкнення діють', () => {
  const track = { ...newTrack([]), bpm: 120 };
  const kit = { kick: { left: Float32Array.of(1), right: Float32Array.of(1) } };
  // У файлі лінії перший удар стоїть через LEAD після початку: саме так пише апка.
  const file = new Float32Array(Math.round(4.2 * RATE));
  file[Math.round(LEAD * RATE)] = 0.5;
  file[Math.round((LEAD + 2) * RATE)] = 0.25;
  const mix = (l, drums = {}) =>
    mixdown({ plan: planOf({ ...track, drums: { ...track.drums, rhythm: 'disco', every: 0, ...drums } }), kit, bars: 2, barSeconds: 2, rate: RATE, lines: [{ left: file, right: file, start: lineStart(l), gain: levelGain(l.level) }] });
  const quiet = mix(line(), { on: false }).left;
  assert.ok(Math.abs(quiet[0] / quiet[2 * RATE] - 2) < 1e-4, 'перший удар на самому початку, другий рівно через такт');
  assert.equal([...quiet.keys()].filter((i) => quiet[i] !== 0).length, 2);
  const late = mix(line({ shift: 50 }), { on: false }).left;
  assert.notEqual(late[Math.round(0.05 * RATE)], 0, 'зсув на 50 мс пізніше');
  assert.equal(mix(line({ shift: -50 }), { on: false }).left[0], 0, 'зсув раніше за початок не ламає зведення');
  const both = mix(line()).left;
  assert.ok(both[0] > both[RATE / 2] && both[RATE / 2] > 0, 'удар гітари ліг просто на удар бочки');
  assert.ok(Math.abs(both[RATE / 2] / (both[0] - both[RATE / 2]) - 0.42 / 0.5) < 1e-3, 'барабани не змінили гучності гітари');
});

test('зведення справжніми барабанами: не перевантажено, кінчається тишею, встигає швидко', () => {
  const track = { ...newTrack([]), bpm: 110 };
  const loud = Float32Array.from({ length: 60 * RATE }, (_, i) => 0.8 * Math.sin(i / 20) * Math.exp(-((i % RATE) / RATE) * 4));
  const started = performance.now();
  const { left, right } = mixdown({ plan: planOf(track), kit: renderKit('live', RATE), bars: 28, barSeconds: barOf(track), rate: RATE, lines: [{ left: loud, right: loud, start: -LEAD, gain: 2 }, { left: loud, right: loud, start: 1, gain: 1 }] });
  assert.ok(performance.now() - started < 5000);
  assert.ok(peak(left) <= 0.8901 && peak(right) <= 0.8901 && peak(left) > 0.6);
  assert.ok(Math.abs(left.at(-1)) < 0.01);
});
