import test from 'node:test';
import assert from 'node:assert/strict';
import { Amp, AMP_MODELS } from '../app/src/dsp/amp.js';
import { Drive, DRIVE_TYPES } from '../app/src/dsp/drive.js';
import { Oversampler, TIMES } from '../app/src/dsp/oversample.js';
import { db, RATE, sine, through, tone } from '../test-support/sound.js';

const over = (work) => {
  const o = new Oversampler();
  return { process: (b, n) => o.process(b, n, work) };
};

test('зміна частоти не фарбує звуку: чутна смуга рівна', () => {
  for (const freq of [60, 440, 3000, 10000, 16000]) {
    const out = through(over(() => {}), sine(freq, 0.5));
    const change = db(tone(out, freq, 9600, 19200) / 0.2);
    assert.ok(Math.abs(change) < 0.3, `${freq} Гц: ${change.toFixed(2)} дБ`);
  }
});

test('зайві частоти зверху зрізано, перш ніж вони повернуться брязкотом', () => {
  // На вчетверо вищій частоті додаємо 30 кГц: після повернення це було б чутне 18 кГц.
  let i = 0;
  const out = through(over((b, n) => { for (let k = 0; k < n; k++) b[k] += 0.5 * Math.sin((2 * Math.PI * 30000 * i++) / (RATE * TIMES)); }), new Float32Array(24000));
  assert.ok(db(tone(out, 18000, 9600, 19200) / 0.5) < -70, db(tone(out, 18000, 9600, 19200) / 0.5).toFixed(1));
});

/** Найгучніша частота, якої бути не повинно: не кратна основній. */
function falseTones(out, freq) {
  let worst = 0;
  for (let k = Math.ceil(RATE / 2 / freq); k <= 60; k++) {
    let f = (freq * k) % RATE;
    if (f > RATE / 2) f = RATE - f;
    if (f > 60 && f < 15000 && Math.abs(f / freq - Math.round(f / freq)) > 0.02) worst = Math.max(worst, tone(out, f, 9600, 28800));
  }
  return db(worst / tone(out, freq, 9600, 28800));
}

test('перевантажена висока нота не народжує фальшивих частот', () => {
  const freq = 1318.5; // Мі на тонкій струні, 12-й лад вище
  for (const model of AMP_MODELS) {
    const amp = new Amp(RATE * TIMES);
    amp.set({ model, gain: 70, bass: 50, mid: 50, treble: 50, presence: 50, level: 50 });
    amp.jump();
    const level = falseTones(through(over((b, n) => amp.process(b, n)), sine(freq, 0.7)), freq);
    assert.ok(level < -55, `${model}: ${level.toFixed(1)} дБ`);
  }
  for (const type of DRIVE_TYPES) {
    const drive = new Drive(RATE * TIMES);
    drive.set({ on: true, type, gain: 70, tone: 50, level: 50 });
    drive.jump();
    const level = falseTones(through(over((b, n) => drive.process(b, n)), sine(freq, 0.7)), freq);
    assert.ok(level < -50, `${type}: ${level.toFixed(1)} дБ`);
  }
});
