import test from 'node:test';
import assert from 'node:assert/strict';
import { Modulation } from '../app/src/dsp/modulation.js';
import { Octave } from '../app/src/dsp/octave.js';
import { Odd, ODD_TYPES } from '../app/src/dsp/odd.js';
import { Shifter } from '../app/src/dsp/pitch.js';
import { Delay, Reverb, REVERB_TYPES } from '../app/src/dsp/space.js';
import { DEFAULTS, PEDALS, complete } from '../app/src/params.js';
import { renderNote } from '../app/src/string.js';
import { db, peak, play, RATE, rms, seeded, sine, through, throughStereo, tone } from '../test-support/sound.js';

const ready = (block, params) => (block.set(params), block.jump?.(), block);
const noise = (seconds, level, random = seeded(3)) => Float32Array.from({ length: seconds * RATE }, () => level * (random() * 2 - 1));
/** Найрізкіший злам хвилі: клацання видно саме по ньому. */
const bend = (x, from = 2) => {
  let most = 0;
  for (let i = from; i < x.length; i++) most = Math.max(most, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]));
  return most;
};

test('зсув висоти: нота точна, гучність та сама, без клацань', () => {
  for (const [freq, ratio] of [[82.4, 0.5], [147, 0.5], [82.4, 2], [220, 2], [440, 2 ** (15 / 1200)], [440, 2 ** (-15 / 1200)]]) {
    const shifter = new Shifter(RATE, ratio);
    const y = Float32Array.from(sine(freq, 2, 0.2), (v) => shifter.run(v));
    const label = `${freq} Гц × ${ratio.toFixed(3)}`;
    assert.ok(Math.abs(tone(y, freq * ratio, 24000, 72000) / 0.2 - 1) < 0.08, label);
    assert.ok(Math.abs(db(rms(y, 24000) / rms(sine(freq, 2, 0.2)))) < 0.5, label);
    assert.ok(bend(y, 4800) < bend(sine(freq * ratio, 1, 0.2)) * 3 + 0.002, `${label}: ${bend(y, 4800)}`);
  }
});

test('зсув висоти: акорд теж не деренчить', () => {
  const chord = new Float32Array(2 * RATE);
  for (const midi of [45, 52, 57, 61]) renderNote(midi, RATE, 0, 2).forEach((v, i) => (chord[i] += v * 0.4));
  for (const ratio of [0.5, 2]) {
    const shifter = new Shifter(RATE, ratio);
    const y = Float32Array.from(chord, (v) => shifter.run(v));
    for (const midi of [45, 57]) {
      const f = 440 * 2 ** ((midi - 69) / 12);
      const near = tone(y, f * ratio, 24000, 72000);
      assert.ok(near > 0.4 * tone(chord, f, 24000, 72000), `${ratio}: ${midi}`);
    }
    assert.ok(Math.abs(db(rms(y, 4800) / rms(chord, 4800))) < 2, String(ratio));
  }
});

test('октава: «бас» грає лише нижню ноту, вимкнена не чіпає звуку', () => {
  const x = sine(220, 1.5, 0.2);
  const bass = through(ready(new Octave(RATE), { on: true, down: 80, up: 0, dry: 0 }), x);
  assert.ok(tone(bass, 110, 24000, 72000) > 10 * tone(bass, 220, 24000, 72000));
  const organ = through(ready(new Octave(RATE), { on: true, down: 0, up: 70, dry: 50 }), x);
  assert.ok(tone(organ, 440, 24000, 72000) > 0.08 && tone(organ, 220, 24000, 72000) > 0.08);
  assert.deepEqual(through(ready(new Octave(RATE), { on: false, down: 80, up: 80, dry: 0 }), x), x);
});

test('дивина: звук справді міняється, гучність лишається схожою, у тиші тихо', () => {
  const note = renderNote(57, RATE, 0, 2).map((v) => v * 0.4);
  for (const type of ODD_TYPES) {
    const pedal = ready(new Odd(RATE), { on: true, type, amount: 80, color: 50 });
    const y = through(pedal, note);
    assert.ok(rms(y.map((v, i) => v - note[i])) > 0.2 * rms(note), type);
    assert.ok(Math.abs(db(rms(y) / rms(note))) < 5, `${type}: ${db(rms(y) / rms(note)).toFixed(1)} дБ`);
    const after = through(pedal, new Float32Array(6 * RATE));
    assert.ok(peak(after.subarray(5 * RATE)) < 1e-3, `${type}: у тиші ${peak(after.subarray(5 * RATE))}`);
  }
  // Прибулець: замість ноти сума й різниця двох висот.
  const alien = through(ready(new Odd(RATE), { on: true, type: 'alien', amount: 100, color: 0 }), sine(600, 1, 0.2));
  assert.ok(tone(alien, 600, 9600, 38400) < 0.02 && tone(alien, 555, 9600, 38400) > 0.02 && tone(alien, 645, 9600, 38400) > 0.02);
});

test('хонкі-тонк: поруч із нотою звучать вища й нижча, від цього вона биється', () => {
  const x = sine(440, 4, 0.2);
  const [l, r] = throughStereo(ready(new Modulation(RATE), { on: true, type: 'honky', rate: 60, depth: 80 }), x);
  const beats = (y) => {
    const levels = Array.from({ length: 150 }, (_, i) => rms(y, (1 + i * 0.02) * RATE, (1.02 + i * 0.02) * RATE));
    return Math.max(...levels) / Math.min(...levels);
  };
  assert.ok(beats(l) > 2 && beats(r) > 2, `${beats(l).toFixed(1)}, ${beats(r).toFixed(1)}`);
  const share = 4 * (32 / 4) ** 0.6; // сотих півтону
  assert.ok(tone(l, 440 * 2 ** (share / 1200), 48000, 192000) > 2 * tone(r, 440 * 2 ** (share / 1200), 48000, 192000), 'вища — ліворуч');
});

test('вібрато: висота гойдається на ту саму величину за будь-якої швидкості', () => {
  const spread = (rate) => {
    const [y] = throughStereo(ready(new Modulation(RATE), { on: true, type: 'vibrato', rate, depth: 80 }), sine(500, 3, 0.2));
    const gaps = [];
    let last = null;
    for (let i = RATE; i < y.length; i++) {
      if (y[i - 1] < 0 && y[i] >= 0) {
        const at = i - y[i] / (y[i] - y[i - 1]);
        if (last !== null) gaps.push(RATE / (at - last));
        last = at;
      }
    }
    return Math.max(...gaps) / Math.min(...gaps);
  };
  assert.ok(Math.abs(spread(20) - spread(80)) < 0.01 && spread(50) > 1.03, `${spread(20)} ${spread(80)}`);
});

test('луна навпаки: удар із хвостом повертається хвостом уперед', () => {
  const hit = new Float32Array(3 * RATE);
  // Різкий початок і довгий спад: навпаки це повільне наростання й обрив.
  for (let i = 0; i < 0.3 * RATE; i++) hit[RATE + i] = 0.5 * Math.sin((2 * Math.PI * 600 * i) / RATE) * Math.exp(-i / (0.05 * RATE));
  const [l] = throughStereo(ready(new Delay(RATE), { on: true, type: 'reverse', time: 500, repeats: 0, mix: 100 }), hit);
  const wet = l.map((v, i) => v - hit[i]);
  const size = 0.01 * RATE;
  const shape = Array.from({ length: 150 }, (_, i) => rms(wet, RATE + i * size, RATE + (i + 1) * size));
  const top = shape.indexOf(Math.max(...shape));
  const before = shape.slice(Math.max(0, top - 8), top).reduce((s, v) => s + v, 0);
  const after = shape.slice(top + 1, top + 9).reduce((s, v) => s + v, 0);
  assert.ok(shape[top] > 0.02, 'повтор має бути');
  assert.ok(before > 2 * after, `наростає ${before.toFixed(3)}, після ${after.toFixed(3)}`);
});

test('луна навпаки й стрічка: паузу крутять на ходу — без клацань і без розгону', () => {
  for (const type of ['reverse', 'tape']) {
    const delay = ready(new Delay(RATE), { on: true, type, time: 300, repeats: 60, mix: 80 });
    const x = sine(220, 6, 0.1);
    const out = new Float32Array(x.length);
    const [l, r] = [new Float32Array(128), new Float32Array(128)];
    for (let i = 0; i + 128 <= x.length; i += 128) {
      if (i % (128 * 300) === 0) delay.set({ on: true, type, time: 150 + ((i / 128) % 700), repeats: 60, mix: 80 });
      l.set(x.subarray(i, i + 128));
      r.set(l);
      delay.process(l, r, 128);
      out.set(l, i);
    }
    assert.ok(peak(out) < 1, `${type}: ${peak(out)}`);
    assert.ok(bend(out) < 0.003, `${type}: ${bend(out)}`);
    const [loud] = throughStereo(ready(new Delay(RATE), { on: true, type, time: 60, repeats: 100, mix: 100 }), noise(8, 0.2));
    assert.ok(peak(loud) < 3 && rms(loud, 6 * RATE) < 1.3 * rms(loud, 2 * RATE, 4 * RATE), type);
  }
});

test('космос: після ноти вгорі з’являється вища, на найбільшому не розганяється', () => {
  const x = new Float32Array(4 * RATE);
  x.set(sine(440, 1, 0.2));
  const sky = (type) => {
    const [l] = throughStereo(ready(new Reverb(RATE), { on: true, type, size: 70, mix: 80 }), x);
    return tone(l, 880, 60000, 108000) / tone(l, 440, 60000, 108000);
  };
  assert.ok(sky('cosmos') > 20 * sky('hall') && sky('cosmos') > 0.1, `${sky('cosmos')} проти ${sky('hall')}`);
  for (const type of REVERB_TYPES) {
    for (const size of [0, 30, 60, 100]) {
      const long = new Float32Array(12 * RATE);
      long.set(noise(5, 0.2));
      const [l] = throughStereo(ready(new Reverb(RATE), { on: true, type, size, mix: 100 }), long);
      const at = (from, to) => rms(l, from * RATE, to * RATE);
      assert.ok(at(3.5, 5) < 1.3 * at(1, 2.5), `${type}, розмір ${size}: росте`);
      // У тиші хвіст лише згасає: коло саме себе не розганяє.
      assert.ok(at(7, 8) < 0.2 * at(3.5, 5) && at(11, 12) < 0.3 * at(7, 8) + 1e-7, `${type}, розмір ${size}: не стихає`);
    }
  }
});

test('пружина: високі частоти біжать довше за низькі', () => {
  const first = (freq) => {
    const x = new Float32Array(RATE);
    for (let i = 0; i < 480; i++) x[i] = Math.sin((2 * Math.PI * freq * i) / RATE) * Math.sin((Math.PI * i) / 480) ** 2;
    const [l] = throughStereo(ready(new Reverb(RATE), { on: true, type: 'spring', size: 50, mix: 100 }), x);
    const wet = l.map((v, i) => v - x[i]);
    const shape = Array.from({ length: 70 }, (_, i) => rms(wet, i * 48, (i + 1) * 48));
    return shape.indexOf(Math.max(...shape)); // мс
  };
  assert.ok(first(3200) > first(500) + 3, `${first(500)} → ${first(3200)} мс`);
});

test('старий збережений звук не має нових педалей: вони вимкнені, решта та сама', () => {
  const old = { amp: { model: 'lead', gain: 61 }, reverb: { on: true, size: 90, mix: 40 }, mod: { on: true, type: 'phaser', rate: 20, depth: 30 } };
  const now = complete(old);
  assert.deepEqual([now.octave.on, now.odd.on, now.reverb.type, now.reverb.size, now.mod.type], [false, false, 'hall', 90, 'phaser']);
  assert.equal(complete({ reverb: { type: 'щось' }, odd: { type: 5 } }).reverb.type, 'hall');
  for (const p of PEDALS) assert.equal(DEFAULTS[p.id].on, p.id === 'gate', p.id);
});

test('усі нові ефекти на 96 кГц: числа скінченні, стеля тримається', () => {
  const x = sine(196, 1.5, 0.3, 96000);
  for (const extra of [{ mod: { on: true, type: 'honky' }, reverb: { on: true, type: 'cosmos', size: 90, mix: 90 }, odd: { on: true, type: 'vinyl' } }, { mod: { on: true, type: 'rotor' }, reverb: { on: true, type: 'spring', size: 90, mix: 90 }, delay: { on: true, type: 'reverse', mix: 90 }, odd: { on: true, type: 'bits' } }]) {
    const [l, r] = play({ octave: { on: true, down: 60, up: 60 }, ...extra }, x, { rate: 96000 });
    assert.ok(l.every(Number.isFinite) && r.every(Number.isFinite));
    assert.ok(Math.max(peak(l), peak(r)) <= 0.8901);
  }
});
