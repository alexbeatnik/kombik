import test from 'node:test';
import assert from 'node:assert/strict';
import { Amp, AMP_MODELS } from '../app/src/dsp/amp.js';
import { Cabinet } from '../app/src/dsp/cabinet.js';
import { Compressor } from '../app/src/dsp/compressor.js';
import { Drive, DRIVE_TYPES } from '../app/src/dsp/drive.js';
import { Eq, EQ_BANDS } from '../app/src/dsp/eq.js';
import { Gate } from '../app/src/dsp/gate.js';
import { Modulation, MOD_TYPES } from '../app/src/dsp/modulation.js';
import { Delay, Reverb } from '../app/src/dsp/space.js';
import { Wah } from '../app/src/dsp/wah.js';
import { renderNote } from '../app/src/string.js';
import { db, peak, RATE, rms, seeded, sine, through, throughStereo, tone } from '../test-support/sound.js';

const ready = (block, params) => (block.set(params), block.jump?.(), block);
const guitar = (seconds, notes) => {
  const out = new Float32Array(seconds * RATE);
  for (const [at, midi, dur, gain = 1] of notes) renderNote(midi, RATE, 0, dur).forEach((v, i) => at * RATE + i < out.length && (out[Math.round(at * RATE) + i] += v * gain));
  return out;
};
const hiss = (x, level, random = seeded(4)) => x.map((v) => v + level * (random() * 2 - 1));

test('шумодав: шипіння в тиші стихає, нота й удар лишаються', () => {
  const audio = hiss(guitar(4, [[1.5, 57, 1.4]]), 0.0006);
  const out = through(ready(new Gate(RATE), { on: true, amount: 80 }), audio);
  assert.ok(rms(out, RATE, 1.4 * RATE) < rms(audio, RATE, 1.4 * RATE) * 0.1, 'шипіння');
  assert.ok(Math.abs(rms(out, 1.5 * RATE, 2.6 * RATE) / rms(audio, 1.5 * RATE, 2.6 * RATE) - 1) < 0.03, 'нота');
  assert.ok(rms(out, 1.5 * RATE, 1.51 * RATE) > rms(audio, 1.5 * RATE, 1.51 * RATE) * 0.8, 'удар');
});

test('шумодав: гудіння 50 Гц стихає, довга тиха нота дзвенить до кінця', () => {
  const hum = guitar(4, [[1.5, 40, 2]]).map((v, i) => v + 0.002 * Math.sin((2 * Math.PI * 50 * i) / RATE));
  const quiet = through(ready(new Gate(RATE), { on: true, amount: 80 }), hum);
  assert.ok(rms(quiet, RATE, 1.4 * RATE) < rms(hum, RATE, 1.4 * RATE) * 0.1);
  const soft = hiss(guitar(5, [[0.5, 45, 4, 0.06]]), 0.0002);
  const out = through(ready(new Gate(RATE), { on: true, amount: 100 }), soft);
  for (const at of [1, 2, 3]) assert.ok(rms(out, at * RATE, (at + 0.3) * RATE) > rms(soft, at * RATE, (at + 0.3) * RATE) * 0.9, `${at} с`);
});

test('шумодав вимкнено: звук такий самий', () => {
  const audio = hiss(guitar(2, [[0.5, 57, 1]]), 0.0006);
  const out = through(ready(new Gate(RATE), { on: false, amount: 80 }), audio);
  assert.ok(Math.abs(rms(out, 0.1 * RATE) / rms(audio, 0.1 * RATE) - 1) < 0.01);
});

test('компресор: різниця між тихим і гучним меншає, нота тягнеться довше', () => {
  const comp = () => ready(new Compressor(RATE), { on: true, amount: 60, level: 50 });
  const loud = rms(through(comp(), sine(220, 1, 0.4)), RATE / 2);
  const soft = rms(through(comp(), sine(220, 1, 0.04)), RATE / 2);
  assert.ok(db(loud / soft) < 10, `було 20 дБ різниці, стало ${db(loud / soft).toFixed(1)}`);
  const note = guitar(4, [[0, 57, 4]]);
  const out = through(comp(), note);
  const fade = (x) => db(rms(x, 3 * RATE, 3.3 * RATE) / rms(x, 0.1 * RATE, 0.4 * RATE));
  assert.ok(fade(out) > fade(note) + 4, `${fade(note).toFixed(1)} → ${fade(out).toFixed(1)}`);
});

test('автовау: від сильного удару фільтр відкривається вище', () => {
  const bright = (gain) => {
    const out = through(ready(new Wah(RATE), { on: true, sense: 50, peak: 60 }), sine(400, 0.5, gain).map((v, i) => v + gain * Math.sin((2 * Math.PI * 2000 * i) / RATE)));
    return db(tone(out, 2000, 9600, 19200) / tone(out, 400, 9600, 19200));
  };
  assert.ok(bright(0.25) > bright(0.01) + 12, `${bright(0.01).toFixed(1)} → ${bright(0.25).toFixed(1)}`);
});

/** Скільки в звуці обертонів, яких на вході не було, % */
function distortion(out, freq) {
  let sum = 0;
  for (let k = 2; k <= 10; k++) sum += tone(out, freq * k, 24000, 43200) ** 2;
  return (100 * Math.sqrt(sum)) / tone(out, freq, 24000, 43200);
}

test('педаль перевантаження: ручка «Хрип» додає обертонів, гучність майже та сама', () => {
  for (const type of DRIVE_TYPES) {
    const at = (gain) => through(ready(new Drive(RATE), { on: true, type, gain, tone: 60, level: 50 }), sine(220, 1, 0.15));
    const [low, high] = [at(5), at(80)];
    assert.ok(distortion(high, 220) > 15, `${type}: ${distortion(high, 220).toFixed(1)} %`);
    if (type === 'over') assert.ok(distortion(low, 220) < distortion(high, 220) / 2);
    const change = db(rms(high, 24000) / rms(low, 24000));
    assert.ok(Math.abs(change) < 6, `${type}: гучність стрибнула на ${change.toFixed(1)} дБ`);
  }
});

test('педаль вимкнено: звук той самий до семпла', () => {
  const audio = sine(220, 0.2);
  assert.deepEqual(through(ready(new Drive(RATE), { on: false, type: 'dist', gain: 90, tone: 50, level: 90 }), audio), audio);
});

test('підсилювачі: чистий чистий, метал хрипить найбільше', () => {
  const at = (model, gain) => distortion(through(ready(new Amp(RATE), { model, gain, bass: 50, mid: 50, treble: 50, presence: 50, level: 50 }), sine(330, 1, 0.12)), 330);
  assert.ok(at('clean', 10) < 4, `чистий: ${at('clean', 10).toFixed(1)} %`);
  assert.ok(at('metal', 60) > 25, `метал: ${at('metal', 60).toFixed(1)} %`);
  for (const model of AMP_MODELS) assert.ok(at(model, 85) > at(model, 5), model);
});

test('ручки тембру роблять те, що на них написано', () => {
  const at = (knob, value, freq) => {
    const params = { model: 'clean', gain: 5, bass: 50, mid: 50, treble: 50, presence: 50, level: 50, [knob]: value };
    return db(tone(through(ready(new Amp(RATE), params), sine(freq, 0.6, 0.02)), freq, 9600, 28800));
  };
  for (const [knob, freq, far] of [['bass', 80, 3000], ['mid', 500, 6000], ['treble', 5000, 150], ['presence', 4200, 200]]) {
    assert.ok(at(knob, 100, freq) - at(knob, 0, freq) > 10, `${knob}: ${(at(knob, 100, freq) - at(knob, 0, freq)).toFixed(1)} дБ`);
    assert.ok(Math.abs(at(knob, 100, far) - at(knob, 0, far)) < 4, `${knob} не має чіпати ${far} Гц`);
  }
  assert.ok(at('level', 80, 440) > at('level', 50, 440) + 6);
});

test('динамік зрізає колючі верхи, «без динаміка» лишає', () => {
  const at = (type, freq) => db(tone(through(ready(new Cabinet(RATE), { type }), sine(freq, 0.5)), freq, 9600, 19200) / 0.2);
  for (const type of ['open', 'twin', 'stack']) {
    assert.ok(at(type, 12000) < -20, `${type}: 12 кГц ${at(type, 12000).toFixed(1)}`);
    assert.ok(at(type, 2500) > -1, `${type}: 2,5 кГц ${at(type, 2500).toFixed(1)}`);
  }
  assert.ok(at('radio', 120) < -20, 'приймач не має низів');
  assert.ok(Math.abs(at('none', 12000) - at('none', 200)) < 0.5);
});

test('еквалайзер: кожен повзунок рухає свою смугу', () => {
  for (const band of EQ_BANDS) {
    const eq = new Eq(RATE);
    const flat = Object.fromEntries(EQ_BANDS.map((b) => [b.key, 0]));
    const freq = band.type === 'low' ? 50 : band.type === 'high' ? 12000 : band.freq;
    const out = through(ready(eq, { on: true, ...flat, [band.key]: 9 }), sine(freq, 0.5, 0.05));
    const change = db(tone(out, freq, 9600, 19200) / 0.05);
    assert.ok(change > 7 && change < 10, `${band.key}: ${change.toFixed(1)} дБ`);
  }
});

test('рухомі ефекти: звук хвилюється, хорус і фленджер розводять його на два вуха', () => {
  const note = guitar(3, [[0, 57, 3]]);
  for (const type of MOD_TYPES) {
    const [l, r] = throughStereo(ready(new Modulation(RATE), { on: true, type, rate: 40, depth: 80 }), note);
    const moved = l.map((v, i) => v - note[i]);
    assert.ok(rms(moved) > rms(note) * 0.1, type);
    const wide = rms(l.map((v, i) => v - r[i])) / rms(l);
    if (['tremolo', 'vibrato'].includes(type)) assert.ok(wide < 1e-6);
    else assert.ok(wide > 0.05, `${type}: ширина ${wide.toFixed(2)}`);
    assert.ok(Math.abs(db(rms(l) / rms(note))) < 4, `${type}: ${db(rms(l) / rms(note)).toFixed(1)} дБ`);
  }
});

test('луна: повтори приходять вчасно й слабшають', () => {
  const click = new Float32Array(2 * RATE);
  for (let i = 0; i < 400; i++) click[i] = Math.sin((2 * Math.PI * 800 * i) / RATE) * Math.sin((Math.PI * i) / 400);
  const [l] = throughStereo(ready(new Delay(RATE), { on: true, type: 'straight', time: 300, repeats: 50, mix: 60 }), click);
  const at = (s) => peak(l.subarray(Math.round((s - 0.01) * RATE), Math.round((s + 0.03) * RATE)));
  assert.ok(at(0.3) > 0.3 && at(0.6) > 0.1 && at(0.9) > 0.03);
  assert.ok(at(0.3) > at(0.6) && at(0.6) > at(0.9));
  assert.ok(at(0.45) < 0.01, 'між повторами тихо');
  const [a, b] = throughStereo(ready(new Delay(RATE), { on: true, type: 'pingpong', time: 300, repeats: 60, mix: 60 }), click);
  const side = (x, s) => rms(x, (s - 0.01) * RATE, (s + 0.03) * RATE);
  assert.ok(side(a, 0.3) > 5 * side(b, 0.3) && side(b, 0.6) > 5 * side(a, 0.6), 'повтори мають стрибати');
});

test('луна: на найбільших повторах не розганяється', () => {
  const [l] = throughStereo(ready(new Delay(RATE), { on: true, type: 'straight', time: 60, repeats: 100, mix: 100 }), hiss(new Float32Array(8 * RATE), 0.2));
  assert.ok(peak(l) < 3, peak(l).toFixed(2));
  assert.ok(rms(l, 6 * RATE) < rms(l, 2 * RATE, 4 * RATE) * 1.3);
});

test('зала: собор звучить довше за кімнату, хвіст згасає', () => {
  const tail = (size) => {
    const x = new Float32Array(5 * RATE);
    const burst = hiss(new Float32Array(RATE / 10), 0.3);
    x.set(burst);
    const [l] = throughStereo(ready(new Reverb(RATE), { on: true, size, mix: 60 }), x);
    const start = rms(l, 0.15 * RATE, 0.3 * RATE);
    for (let t = 0.3; t < 4.9; t += 0.05) if (db(rms(l, t * RATE, (t + 0.05) * RATE) / start) < -30) return t;
    return 5;
  };
  const [room, hall, church] = [tail(10), tail(50), tail(95)];
  assert.ok(room < 0.6, `кімната ${room.toFixed(2)} с`);
  assert.ok(hall > room * 1.5 && hall < 2, `зала ${hall.toFixed(2)} с`);
  assert.ok(church > hall * 1.8, `собор ${church.toFixed(2)} с`);
});
