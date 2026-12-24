import test from 'node:test';
import assert from 'node:assert/strict';
import { loopOffset, makeLoop } from '../app/src/loop.js';
import { mixdown } from '../app/src/mixdown.js';
import { barOf, completeTrack, cycleOf, isEndless, LEAD, levelGain, lineStart, mixBars, newTrack, planOf, trackBars, wholeBars } from '../app/src/tracks.js';
import { RATE } from '../test-support/sound.js';

const line = (extra) => ({ id: 'a', file: 'a.wav', title: 'Рок', at: 0, seconds: 8 + LEAD, shift: 0, level: 70, mute: false, loop: 0, ...extra });
const track = (lines, extra) => ({ ...newTrack([]), bpm: 120, lines, ...extra }); // такт — дві секунди

test('коло — цілі такти, хоч запис зупинили трохи раніше чи пізніше риски', () => {
  const t = track([]);
  assert.deepEqual([7.4, 8, 8.9, 0.5].map((s) => wholeBars(t, line({ seconds: s + LEAD }))), [4, 4, 4, 1]);
  assert.equal(completeTrack({ id: 1, folder: 'а', bars: 7, lines: [line({ loop: 2.4 }), line({ loop: -3 })] }).lines.map((l) => l.loop).join(), '2,0');
});

test('довжина трека: зациклене тягнеться до кінця найдовшої лінії, саме по собі — без кінця', () => {
  assert.equal(isEndless(track([line({ loop: 2 })])), true);
  const mixed = track([line({ loop: 2 }), line({ seconds: 20 + LEAD })]);
  assert.equal(isEndless(mixed), false);
  assert.equal(trackBars(mixed), 10);
  assert.equal(isEndless(track([line({ loop: 2 }), line({ mute: true })])), true, 'вимкнену лінію не чекаємо');
  assert.equal(trackBars(track([line({ loop: 2 })], { bars: 12 })), 12);
  assert.equal(trackBars(track([line()], { bars: 12 })), 4, 'без циклів призначений кінець не діє');
  // Кола по 2 і 3 такти збігаються раз на шість; у файл іде не менше шістнадцяти.
  const two = track([line({ loop: 2 }), line({ loop: 3, at: 4 })]);
  assert.deepEqual(cycleOf(two), { start: 2, bars: 6 });
  assert.equal(mixBars(two), 20);
  assert.equal(mixBars(track([line({ loop: 4 })])), 16);
});

test('шов без клацання: довга нота через край кола звучить рівно', () => {
  const seconds = 2;
  // Тон, що не вкладається в коло цілим числом хвиль: груба склейка тут клацнула б.
  const wave = Float32Array.from({ length: 3 * RATE }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 110.37 * i) / RATE));
  const { channels: [x], from, to } = makeLoop([wave], RATE, seconds);
  assert.equal(to - from, seconds * RATE);
  const joined = [...x.subarray(to - 2000), ...x.subarray(from, from + 2000)];
  const bend = (a, i) => Math.abs(a[i] - 2 * a[i - 1] + a[i - 2]);
  const calm = Math.max(...Array.from({ length: 2000 }, (_, i) => bend(wave, i + 2)));
  const most = Math.max(...Array.from({ length: joined.length - 2 }, (_, i) => bend(joined, i + 2)));
  assert.ok(most < calm * 1.6, `${most.toExponential(2)} проти ${calm.toExponential(2)}`);
});

test('удар на мить раніше за «раз» чути на кожному повторі', () => {
  const wave = new Float32Array(3 * RATE);
  const early = Math.round((LEAD - 0.02) * RATE);
  wave[early] = 1;
  const { channels: [x], to } = makeLoop([wave], RATE, 2);
  assert.equal(x[early], 1, 'перед першим колом — як зіграно');
  assert.ok(x[to - Math.round(0.02 * RATE)] > 0.85, 'і перед кожним наступним');
});

test('увімкнути посеред гри: коло стає на те саме місце, де було б від початку', () => {
  const loop = { from: 100, to: 500 };
  assert.deepEqual([0, 3, 4.99, 5, 9, 13.5].map((s) => Math.round(loopOffset(loop, 100, s) * 100) / 100), [0, 3, 4.99, 1, 1, 1.5]);
});

test('зведення: кожен повтор рівно на рисці такту, а в кінці лінія стихає', () => {
  const bpm = 107; // такт не вкладається в цілу кількість семплів: похибка не має накопичуватися
  const t = track([], { bpm });
  const bar = barOf(t);
  const wave = new Float32Array(Math.round((bar + LEAD + 0.3) * RATE));
  wave[Math.round(LEAD * RATE)] = 1;
  const l = line({ loop: 1 });
  const { channels: [x], from, to } = makeLoop([wave], RATE, bar);
  const bars = 60;
  const { left } = mixdown({ plan: { ...planOf(t), gain: 0 }, kit: {}, bars, barSeconds: bar, rate: RATE, lines: [{ left: x, right: x, start: lineStart(l), gain: levelGain(70), end: bars * bar, loop: { from, to, seconds: bar } }] });
  const hits = [...left.keys()].filter((i) => left[i] > 0.01);
  assert.equal(hits.length, bars);
  hits.forEach((at, i) => assert.ok(Math.abs(at - i * bar * RATE) <= 1, `повтор ${i}`));
  assert.ok(left.length < (bars * bar + 0.01) * RATE);
});
