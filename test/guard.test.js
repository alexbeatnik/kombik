import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelPicker, HowlDetector, Limiter } from '../app/src/dsp/guard.js';
import { complete } from '../app/src/params.js';
import { Chain } from '../app/src/dsp/chain.js';
import { presetOf } from '../app/src/presets.js';
import { renderNote } from '../app/src/string.js';
import { renderRiff } from '../app/src/demo.js';
import { peak, RATE, sine } from '../test-support/sound.js';

const N = 128;
const mixNotes = (seconds, notes) => {
  const out = new Float32Array(seconds * RATE);
  for (const [at, midi, dur, gain = 1] of notes) renderNote(midi, RATE, 0, dur).forEach((v, i) => at * RATE + i < out.length && (out[Math.round(at * RATE) + i] += v * gain));
  return out;
};
/** На якій секунді спрацював сторож, або null. */
const alarm = (x, patience) => {
  const howl = new HowlDetector(RATE);
  if (patience) howl.patience = patience;
  for (let i = 0; i + N <= x.length; i += N) if (howl.process(x.subarray(i, i + N), N)) return i / RATE;
  return null;
};

/** Мікрофон чує динаміки: вихід повертається на вхід через кімнату. loop — підсилення кола. */
function room(presetId, loop, seconds = 8) {
  const guitar = mixNotes(seconds, [[0.3, 45, 2, 0.5], [1.5, 52, 2, 0.5]]);
  const delay = Math.round(0.03 * RATE);
  const air = new Float32Array(guitar.length + delay + N);
  const howl = new HowlDetector(RATE);
  const chain = new Chain(RATE);
  chain.set(complete(presetOf(presetId).params), 'now');
  const [mic, l, r] = [0, 0, 0].map(() => new Float32Array(N));
  let low = 0;
  for (let i = 0; i + N <= guitar.length; i += N) {
    for (let k = 0; k < N; k++) mic[k] = Math.max(-1, Math.min(1, guitar[i + k] + air[i + k]));
    if (howl.process(mic, N)) return i / RATE;
    chain.process(mic, l, r, N);
    for (let k = 0; k < N; k++) {
      low += (l[k] * loop - low) * 0.3;
      air[i + k + delay] = low;
    }
  }
  return null;
}

test('сторож свисту: мікрофон біля динаміків ловить за кілька секунд', () => {
  for (const id of ['crystal', 'classic', 'tight']) {
    for (const loop of [0.5, 1]) {
      const at = room(id, loop);
      assert.ok(at !== null && at < 6, `${id}, коло ${loop}: ${at}`);
    }
  }
  assert.equal(room('crystal', 0.01), null, 'тихе коло не свистить');
});

test('сторож свисту: ловить і тоді, коли гітара не замовкає', () => {
  for (const name of ['riff', 'lead', 'funk']) {
    const riff = renderRiff(name, RATE);
    // Свист починається на першій секунді й за секунду виростає до стелі.
    const x = Float32Array.from({ length: 6 * RATE }, (_, i) => riff[i % riff.length] + (i < RATE ? 0 : Math.min(0.6, 0.02 * Math.exp((4 * (i - RATE)) / RATE)) * Math.sin((2 * Math.PI * 1900 * i) / RATE)));
    assert.equal(alarm(riff), null, `${name}: сама гра`);
    const at = alarm(x);
    assert.ok(at !== null && at < 4, `${name}: ${at}`);
  }
});

test('сторож свисту: тихий високий писк теж ловить, гудіння мережі — ні', () => {
  assert.ok(alarm(sine(1900, 4, 0.02)) !== null);
  assert.equal(alarm(sine(50, 6, 0.02)), null);
  assert.equal(alarm(sine(100, 6, 0.02)), null);
});

test('сторож свисту не чіпає звичайної гри', () => {
  const strings = [40, 45, 50, 55, 59, 64];
  for (const [name, x] of Object.entries({
    'довгі ноти': mixNotes(11, strings.map((m, i) => [0.2 + i * 1.7, m, 1.7, 1.3])),
    'довгі ноти вгорі': mixNotes(9, [76, 79, 81, 83].map((m, i) => [0.2 + i * 2.1, m, 2.1, 1.3])),
    'шістнадцяті': mixNotes(8, Array.from({ length: 60 }, (_, i) => [0.1 + i * 0.125, 40, 0.125])),
    'акорд': mixNotes(6, strings.map((m) => [0.1, m, 5, 0.5])),
    'тихо': mixNotes(8, strings.map((m, i) => [0.2 + i * 1.2, m + 12, 1.2, 0.05])),
  })) assert.equal(alarm(x), null, name);
});

test('з кабелем сторож терпить зовнішню педаль, що тримає ноту рівно', () => {
  const pedal = mixNotes(3.6, [[0.2, 45, 3.2]]).map((v) => 0.3 * Math.tanh(v * 400));
  assert.notEqual(alarm(pedal), null, 'приклад має бути справді рівним');
  assert.equal(alarm(pedal, 4), null);
});

test('обмежувач: нічого вище стелі, тихе не чіпає', () => {
  const loud = [sine(110, 0.5, 3), sine(110, 0.5, 2)];
  new Limiter(RATE, 0.89).process(...loud, loud[0].length);
  assert.ok(Math.max(...loud.map(peak)) <= 0.8901);
  const quiet = [sine(110, 0.5, 0.5), sine(110, 0.5, 0.5)];
  new Limiter(RATE, 0.89).process(...quiet, quiet[0].length);
  assert.deepEqual(quiet[0], sine(110, 0.5, 0.5));
});

test('вхід вибирається сам: гітара в другому гнізді', () => {
  const picker = new ChannelPicker();
  const noise = sine(50, 0.01, 0.0003).subarray(0, N);
  const guitar = sine(220, 0.01, 0.2).subarray(0, N);
  for (let i = 0; i < 20; i++) picker.pick([noise, guitar], N);
  assert.equal(picker.channel, 1);
  picker.choice = '0';
  assert.equal(picker.pick([noise, guitar], N), noise);
  assert.equal(picker.pick([guitar], N), guitar, 'мікрофон має лише один канал');
});
