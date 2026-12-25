import test from 'node:test';
import assert from 'node:assert/strict';
import { PitchFinder } from '../app/src/dsp/finder.js';
import { renderNote } from '../app/src/string.js';
import { advice, freqOf, noteName, Tuner, TUNINGS, tuningOf } from '../app/src/tuner.js';
import { RATE, seeded, sine } from '../test-support/sound.js';

const PIECE = 2048;
/** Усе, що почув тюнер: [{ freq, time }]. */
function listen(x, { rate = RATE, finder = new PitchFinder(rate) } = {}) {
  const heard = [];
  for (let i = 0; i + PIECE <= x.length; i += PIECE) heard.push({ freq: finder.hear(x.subarray(i, i + PIECE)), time: (i + PIECE) / rate });
  return heard;
}
const cents = (freq, want) => 1200 * Math.log2(freq / want);
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
/** Струна з трохи фальшивими обертонами, як у справжньої; strong — які обертони найгучніші. */
const string = (freq, seconds, { level = 0.2, stiff = 1e-4, rate = RATE, weights = [1, 0.8, 0.6, 0.45, 0.35, 0.3, 0.2, 0.15] } = {}) =>
  Float32Array.from({ length: seconds * rate }, (_, i) => level * Math.exp((-i / rate) * 0.7) * weights.reduce((s, w, k) => s + w * Math.sin((2 * Math.PI * freq * (k + 1) * Math.sqrt(1 + stiff * (k + 1) ** 2) * i) / rate + k), 0));
const add = (...list) => list[0].map((_, i) => list.reduce((s, x) => s + (x[i] ?? 0), 0));

test('висота: кожна струна кожного строю, точно до двох сотих півтону', () => {
  for (const midi of new Set(TUNINGS.flatMap((t) => t.midis)))
    for (const off of [-37, 22]) {
      const want = freqOf(midi + off / 100);
      for (const [what, x] of [['гітара', renderNote(midi + off / 100, RATE, 0, 1)], ['жорстка струна', string(want, 1)]]) {
        const heard = listen(x).filter((h) => h.time > 0.4).map((h) => h.freq);
        assert.ok(heard.every((f) => f && Math.abs(cents(f, want)) < 5), `${what} ${midi}${off}: ${heard.map((f) => cents(f, want).toFixed(1))}`);
        assert.ok(Math.abs(cents(middle(heard), want)) < 2, `${what} ${midi}${off}: ${cents(middle(heard), want).toFixed(2)}`);
      }
    }
});

test('висота: слабкий основний тон і гучна октава не збивають на октаву', () => {
  for (const midi of [38, 40, 45, 50, 55, 59, 64])
    for (const weights of [[0.15, 1, 0.5, 0.3], [0.3, 0.2, 1, 0.4], [1, 0.05, 0.02]]) {
      const heard = listen(string(freqOf(midi), 1, { weights })).filter((h) => h.time > 0.4);
      assert.ok(heard.every((h) => Math.abs(cents(h.freq, freqOf(midi))) < 6), `${midi} ${weights}: ${heard.map((h) => h.freq.toFixed(1))}`);
    }
});

test('висота: товста струна через мікрофон, який майже не чує її основного тону', () => {
  for (const midi of [38, 39, 40, 44, 45])
    for (const lost of [0, 0.01]) {
      const heard = listen(string(freqOf(midi), 1.2, { weights: [lost, 1, 0.8, 0.5, 0.35, 0.3, 0.2, 0.15] })).filter((h) => h.time > 0.4);
      assert.ok(heard.length && heard.every((h) => Math.abs(cents(h.freq, freqOf(midi))) < 6), `${midi} ${lost}: ${heard.map((h) => h.freq.toFixed(1))}`);
    }
});

test('висота: 44,1 і 96 кГц, тиха гітара, шум і гудіння мережі', () => {
  for (const rate of [44100, 96000]) {
    const heard = listen(string(110, 1.2, { rate }), { rate }).filter((h) => h.time > 0.4);
    assert.ok(heard.length && heard.every((h) => Math.abs(cents(h.freq, 110)) < 2), `${rate}`);
  }
  const random = seeded(5);
  const hiss = Float32Array.from({ length: 2 * RATE }, () => 0.0006 * (random() * 2 - 1));
  const hum = add(sine(50, 2, 0.0008), sine(100, 2, 0.0006), hiss);
  assert.ok(listen(hum).every((h) => !h.freq), 'гудіння саме — не нота');
  const finder = new PitchFinder(RATE);
  listen(hum, { finder });
  const heard = listen(add(hum, string(freqOf(40), 2, { level: 0.012 })), { finder }).filter((h) => h.time > 0.4 && h.time < 1.2);
  assert.ok(heard.every((h) => Math.abs(cents(h.freq, freqOf(40))) < 6), heard.map((h) => h.freq.toFixed(1)).join());
});

test('висота: тиша, шум і дві струни разом — нічого', () => {
  const random = seeded(9);
  assert.ok(listen(new Float32Array(RATE)).every((h) => !h.freq));
  assert.ok(listen(Float32Array.from({ length: 2 * RATE }, () => 0.1 * (random() * 2 - 1))).every((h) => !h.freq));
  const two = listen(add(string(110, 1.5), string(freqOf(50), 1.5))).filter((h) => h.time > 0.4);
  assert.ok(two.filter((h) => h.freq && Math.abs(cents(h.freq, 110)) < 40).length < two.length / 4);
});

test('висота: дві струни не вдають третю, нижчу', () => {
  // Відкриті Сі й тонке Мі разом повторюються з частотою товстого Мі; квінтові акорди — на октаву нижче за свій бас.
  for (const [a, b, false_] of [[59, 64, 40], [55, 64, 36], [48, 55, 36], [50, 57, 38], [47, 54, 35]])
    for (const make of [(m) => string(freqOf(m), 1.5), (m) => renderNote(m, RATE, 0, 1.5)]) {
      const heard = listen(add(make(a), make(b))).filter((h) => h.time > 0.3 && h.freq);
      assert.ok(heard.every((h) => Math.abs(cents(h.freq, freqOf(false_))) > 100), `${a}+${b}: ${heard.map((h) => h.freq.toFixed(1))}`);
    }
});

test('тюнер: впізнає струну, радить, куди крутити, і відзначає настроєну', () => {
  const tuner = new Tuner(tuningOf('standard').midis);
  let time = 0;
  const play = (freq, seconds) => {
    let shown;
    for (const end = time + seconds; time < end; time += 0.043) shown = tuner.hear(freq, time);
    return shown;
  };
  const low = play(freqOf(45 - 0.3), 1);
  assert.deepEqual([low.string, Math.round(low.cents), low.good], [1, -30, false]);
  assert.equal(advice(low), 'Нижче, ніж треба: підтягни струну.');
  assert.equal(advice(play(freqOf(45.1), 0.5)), 'Трішки вище, ніж треба: послаб струну.');
  assert.equal(tuner.done.size, 0);
  assert.equal(play(freqOf(45.02), 0.3).good, true);
  assert.equal(tuner.done.size, 0, 'мить — ще не настроєно');
  play(freqOf(45.02), 0.6);
  assert.deepEqual([...tuner.done], [1]);
  // Стихла: ще трохи показуємо, а тоді забуваємо.
  assert.equal(play(0, 1).string, 1);
  assert.equal(play(0, 2.5), null);
  // Настроїли іншу, а ця попливла.
  assert.equal(play(freqOf(50), 1).string, 2);
  play(freqOf(45.2), 1);
  assert.deepEqual([...tuner.done], [2]);
});

test('тюнер: вибрана струна лишається вибраною, хоч би як звучала', () => {
  const tuner = new Tuner(tuningOf('standard').midis);
  tuner.lock(4); // Сі, а звучить на три півтони нижче, ближче до Соль
  let shown;
  for (let t = 0; t < 1; t += 0.043) shown = tuner.hear(freqOf(56), t);
  assert.deepEqual([shown.string, Math.round(shown.cents)], [4, -300]);
  assert.equal(advice(shown), 'Набагато нижче, ніж треба: підтягни струну.');
  tuner.lock(null);
  assert.equal(tuner.hear(0, 2), null);
  for (let t = 2; t < 3; t += 0.043) shown = tuner.hear(freqOf(56), t);
  assert.equal(shown.string, 3);
});

test('строї: шість струн, назви українською, невідомий стає звичайним', () => {
  for (const t of TUNINGS) assert.ok(t.midis.length === 6 && t.midis.every((m, i) => !i || m > t.midis[i - 1]), t.id);
  assert.deepEqual(tuningOf('half').midis.map((m) => noteName(m).letter), ['E♭', 'A♭', 'D♭', 'G♭', 'B♭', 'E♭']);
  assert.deepEqual(tuningOf('standard').midis.map((m) => noteName(m).name), ['Мі', 'Ля', 'Ре', 'Соль', 'Сі', 'Мі']);
  assert.equal(tuningOf('щось').id, 'standard');
});
