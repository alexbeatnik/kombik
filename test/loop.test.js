import test from 'node:test';
import assert from 'node:assert/strict';
import { EDGE, loopOffset, makeLoop, trimmed } from '../app/src/loop.js';
import { mixdown } from '../app/src/mixdown.js';
import { barOf, completeTrack, cutLine, cycleOf, firstBar, isEndless, LEAD, levelGain, lineStart, lineStops, mixBars, newTrack, planOf, trackBars, trackSeconds, wholeBars } from '../app/src/tracks.js';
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

test('коло з лічбою: має власний кінець, і трек на нього зважає', () => {
  const thrice = track([line({ loop: 2, times: 3 })]);
  assert.equal(isEndless(thrice), false);
  assert.equal(trackBars(thrice), 6);
  assert.equal(mixBars(thrice), 6);
  assert.equal(trackBars({ ...thrice, bars: 4 }), 6, 'призначений кінець — лише для кіл без кінця');
  assert.equal(trackBars(track([line({ loop: 2, times: 3, at: 4 })])), 8, 'з третього такту — на два такти довше');
  assert.equal(trackBars(track([line({ loop: 2, times: 3, shift: 400 })])), 6, 'зсув нового такту не додає');
  const both = track([line({ loop: 4 }), line({ loop: 1, times: 5 })]);
  assert.deepEqual([isEndless(both), trackBars(both), trackBars({ ...both, bars: 16 })], [false, 5, 16]);
  assert.equal(lineStops(both, both.lines[0]), Infinity);
  assert.equal(isEndless(track([line({ loop: 4 }), line({ loop: 1, times: 5, mute: true })])), true);
  assert.deepEqual(completeTrack({ id: 1, folder: 'а', lines: [line({ loop: 2, times: 4 }), line({ loop: 2, times: -1 }), line({ loop: 2 })] }).lines.map((l) => l.times), [4, 0, 0]);
});

test('коло з лічбою у зведенні: рівно стільки разів, і початку зайвого кола не чути', () => {
  const wave = new Float32Array(Math.round((2 + LEAD + 0.3) * RATE));
  wave[Math.round((LEAD - 0.02) * RATE)] = 1; // удар на мить раніше за «раз»: його підмішано під кінець кожного кола
  const { channels: [x], from, to } = makeLoop([wave], RATE, 2);
  for (const shift of [0, 40, -40]) {
    const l = line({ loop: 1, times: 3, at: 4, shift });
    const t = track([l]);
    const { left } = mixdown({ plan: { ...planOf(t), gain: 0 }, kit: {}, bars: 20, barSeconds: 2, rate: RATE, lines: [{ left: x, right: x, start: lineStart(l), gain: 1, end: lineStops(t, l), loop: { from, to, seconds: 2 } }] });
    const hits = [...left.keys()].filter((i) => left[i] > 0.01).map((i) => Math.round((i / RATE - shift / 1000) * 100) / 100);
    assert.deepEqual(hits, [3.98, 5.98, 7.98], `зсув ${shift}`);
  }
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

test('обрізана лінія: лишається на своєму місці, край не клацає, удар на рисці цілий', () => {
  const wave = new Float32Array(4 * RATE).fill(0.5);
  const [x] = trimmed([wave], RATE, { from: 1, to: 3, origin: 1 - EDGE });
  assert.equal(x.length, Math.round((2 + EDGE) * RATE));
  assert.equal(x[Math.round(EDGE * RATE)], 0.5, 'з першого ж семпла після краю — повна гучність');
  assert.ok(x[0] < 0.01 && Math.abs(x.at(-1)) < 0.01);
  assert.ok(x.every((v, i) => !i || Math.abs(v - x[i - 1]) < 0.001), 'без стрибків');
  assert.deepEqual([...trimmed([wave], RATE, { from: 0, to: Infinity, origin: 0 })[0].slice(0, 3)], [0.5, 0.5, 0.5], 'необрізаного краю не чіпаємо');
  // Музичне місце те саме: зведений удар на 2-й секунді там і лишається.
  const file = new Float32Array(4 * RATE);
  file[Math.round((LEAD + 2) * RATE)] = 1;
  const t = track([line({ seconds: 4, from: 1.5 })]);
  const [cut] = trimmed([file], RATE, { from: 1.5, to: 4, origin: 1.5 - EDGE });
  const { left } = mixdown({ plan: { ...planOf(t), gain: 0 }, kit: {}, bars: 2, barSeconds: 2, rate: RATE, lines: [{ left: cut, right: cut, start: lineStart(t.lines[0]) + 1.5 - EDGE, gain: 1 }] });
  assert.ok(left[2 * RATE] > 0.5);
});

test('обрізана лінія коротшає в треку, а повернута — знову ціла', () => {
  const t = track([line()]); // 4 такти
  const cut = (from, to, extra) => ({ ...t.lines[0], ...extra, ...cutLine(t, { ...t.lines[0], ...extra }, from, to) });
  const short = cut(0, 4 + LEAD);
  assert.equal(trackBars({ ...t, lines: [short] }), 2);
  assert.equal(trackSeconds({ ...t, lines: [short] }), 4);
  assert.deepEqual(cutLine(t, short, 0, 8 + LEAD), { from: 0, to: 0 });
  assert.deepEqual(cutLine(t, t.lines[0], 3, 3.01), { from: 0, to: 0 }, 'майже нічого не лишилося: краще ціла');
  assert.deepEqual(completeTrack({ id: 1, folder: 'а', lines: [{ ...short, from: -5, to: 99 }] }).lines.map((l) => [l.from, l.to]), [[0, 8 + LEAD]]);
});

test('обрізане коло: крутяться лише ті такти, що лишилися', () => {
  const t = track([line({ loop: 4 })]);
  const l = { ...t.lines[0], ...cutLine(t, t.lines[0], LEAD + 2, 6 + LEAD) }; // без першого й останнього такту
  assert.deepEqual([firstBar(t, l), l.loop], [1, 2]);
  assert.deepEqual(cycleOf({ ...t, lines: [l] }), { start: 1, bars: 2 });
  assert.equal(trackBars({ ...t, lines: [l], bars: 0 }), 3);
  assert.equal(cutLine(t, { ...t.lines[0], loop: 2 }, 0, 6 + LEAD).loop, 2, 'власний вибір довжини лишається');
  assert.equal(cutLine(t, { ...t.lines[0], loop: 2 }, 0, 2 + LEAD).loop, 1, 'але не довше за те, що лишилося');
  // Удари на кожному такті різної сили: у колі мають бути лише другий і третій.
  const file = new Float32Array(Math.round((8 + LEAD) * RATE));
  [0.1, 0.2, 0.3, 0.4].forEach((v, i) => (file[Math.round((LEAD + 2 * i) * RATE)] = v));
  const origin = firstBar(t, l) * 2;
  const { channels: [x], from, to } = makeLoop(trimmed([file], RATE, { from: l.from, to: l.to, origin }), RATE, 4);
  const { left } = mixdown({ plan: { ...planOf(t), gain: 0 }, kit: {}, bars: 9, barSeconds: 2, rate: RATE, lines: [{ left: x, right: x, start: lineStart(l) + origin, gain: 1, end: 18, loop: { from, to, seconds: 4 } }] });
  const hits = [...left.keys()].filter((i) => left[i] > 0.05);
  assert.deepEqual(hits.map((i) => Math.round((i / RATE) * 100) / 100), [2, 4, 6, 8, 10, 12, 14, 16]);
  assert.ok(Math.abs(left[hits[1]] / left[hits[0]] - 1.5) < 0.01);
});
