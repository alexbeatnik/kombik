import test from 'node:test';
import assert from 'node:assert/strict';
import { Drums } from '../app/src/dsp/drums.js';
import { renderKit } from '../app/src/kit.js';
import { barSeconds, DRUMS, KITS, RHYTHMS, rhythmOf } from '../app/src/rhythms.js';
import { loudness, peak, RATE } from '../test-support/sound.js';

const BLOCK = 128;
/** Замість барабанів — одиничні клацання: видно, коли саме був удар і наскільки сильний. */
const clicks = (names) => Object.fromEntries(names.map((name) => [name, { left: Float32Array.of(1), right: Float32Array.of(1) }]));
const plan = (rhythm, extra) => ({ ...rhythmOf(rhythm), every: 0, gain: 1, ...extra });

/** Зіграти seconds секунд; during(drums, семпл) — щось змінити посеред гри. */
function run(machine, seconds, during) {
  const n = Math.ceil((seconds * RATE) / BLOCK) * BLOCK;
  const [left, right] = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i += BLOCK) {
    during?.(machine, i);
    machine.process(left.subarray(i, i + BLOCK), right.subarray(i, i + BLOCK), BLOCK, i);
  }
  return left;
}
function machine(kit, options, start = { frame: 0 }) {
  const d = new Drums(RATE);
  d.setKit(kit);
  d.set(options);
  d.start(start);
  return d;
}
const hits = (x) => [...x.keys()].filter((i) => x[i] !== 0);

test('удари стоять на своїх місцях до семпла, навіть через десять хвилин', () => {
  const x = run(machine(clicks(['kick']), plan('disco', { bpm: 118 })), 600);
  const beat = (60 / 118) * RATE;
  const found = hits(x);
  assert.equal(found.length, Math.ceil(x.length / beat));
  found.forEach((at, i) => assert.ok(Math.abs(at - i * beat) <= 1, `удар ${i}: ${at} замість ${(i * beat).toFixed(1)}`));
});

test('відлік: рівно один такт паличок, потім музика, і саме з потрібного такту', () => {
  const kit = clicks(['stick']);
  const bar = barSeconds(4, 120) * RATE;
  const sticks = hits(run(machine(kit, plan('rock', { bpm: 120 }), { frame: bar, bar: 5, count: true }), 6));
  assert.deepEqual(sticks, [0, 1, 2, 3].map((i) => (i * bar) / 4));
  const kicks = hits(run(machine(clicks(['kick']), plan('rock', { bpm: 120 }), { frame: bar, bar: 5, count: true }), 3.9));
  assert.equal(kicks[0], bar, 'перший удар бочки — одразу після відліку');
  // Відлік чути, навіть коли барабани в треку вимкнено.
  assert.equal(hits(run(machine(kit, plan('rock', { bpm: 120, gain: 0 }), { frame: bar, count: true }), 4)).length, 4);
  // Вальс рахують на три.
  assert.equal(hits(run(machine(kit, plan('waltz'), { frame: 3 * RATE, count: true }), 4)).length, 3);
});

test('перебивка — у кожному четвертому такті, після неї креш', () => {
  const bar = barSeconds(4, 120) * RATE;
  const x = run(machine(clicks(['high', 'crash']), plan('rock', { bpm: 120, every: 4 })), 17);
  const bars = (name) => [...new Set(hits(run(machine(clicks([name]), plan('rock', { bpm: 120, every: 4 })), 17)).map((i) => Math.floor(i / bar)))];
  assert.ok(peak(x) > 0);
  assert.deepEqual(bars('high'), [3, 7]);
  assert.deepEqual(bars('crash'), [4, 8]);
  assert.deepEqual(bars('snare').length, 9, 'малий є в кожному такті');
});

test('останній такт: бочка з крешем на «раз», а далі тиша', () => {
  const bar = barSeconds(4, 120) * RATE;
  const x = run(machine(clicks(['kick', 'crash', 'snare', 'hat']), plan('rock', { bpm: 120 }), { frame: 0, last: 2 }), 8);
  assert.equal(hits(x).at(-1), 2 * bar);
});

test('темп можна міняти під час гри: жоден удар не губиться й не двоїться', () => {
  const kit = clicks(['kick']);
  const x = run(machine(kit, plan('disco', { bpm: 100 })), 8, (d, i) => {
    if (i % (BLOCK * 40) === 0) d.set(plan('disco', { bpm: 100 + (i / BLOCK / 40) * 1.5 }));
  });
  const gaps = hits(x).map((at, i, all) => at - all[i - 1]).slice(1);
  assert.ok(gaps.every((g, i) => i === 0 || g <= gaps[i - 1] + 1), 'проміжки лише коротшають');
  assert.ok(Math.min(...gaps) > 0.2 * RATE && Math.max(...gaps) <= 0.6 * RATE);
  // Інший розмір такту посеред гри: починаємо з цілого такту.
  let changed = 0;
  const y = hits(run(machine(kit, plan('disco', { bpm: 120 })), 8, (d, i) => { if (!changed && i > 2.6 * RATE) (d.set(plan('waltz', { bpm: 120 })), (changed = i)); }));
  assert.ok(y.some((at) => at > changed) && y.every((at, i) => i === 0 || at - y[i - 1] > 0.2 * RATE));
});

test('стулений хет глушить розтулений', () => {
  const ring = { left: new Float32Array(RATE).fill(0.5), right: new Float32Array(RATE).fill(0.5) };
  const rows = { open: 'x...............', hat: '....x...........' };
  const x = run(machine({ open: ring, hat: { left: new Float32Array(1), right: new Float32Array(1) } }, plan('rock', { bpm: 120, rows })), 1);
  assert.ok(x[Math.round(0.49 * RATE)] > 0.1 && x[Math.round(0.52 * RATE)] === 0);
});

test('готові ритми: рядки правильної довжини, знайомі барабани, схожа гучність', () => {
  assert.ok(RHYTHMS.length >= 15);
  assert.equal(new Set(RHYTHMS.map((r) => r.title)).size, RHYTHMS.length);
  for (const r of RHYTHMS) {
    for (const rows of [r.rows, r.fill ?? {}]) {
      for (const [id, row] of Object.entries(rows)) assert.ok(DRUMS.some((d) => d.id === id) && row.length === r.steps && /^[Xxo.]+$/.test(row), `${r.id} ${id}`);
    }
    assert.ok(r.note && KITS.some((k) => k.id === r.kit) && r.bpm >= 40 && r.bpm <= 220, r.id);
    if (r.plain) continue;
    const d = machine(renderKit(r.kit, RATE), { ...r, every: 4, gain: 1 });
    const seconds = barSeconds(r.beats, r.bpm) * 4;
    const x = run(d, seconds);
    assert.ok(peak(x) < 0.89, `${r.id}: пік ${peak(x).toFixed(2)}`);
    const level = loudness(x, x);
    assert.ok(level > -23 && level < -14, `${r.id}: ${level.toFixed(1)}`);
  }
});

test('звуки барабанів: справжні числа, кінчаються тишею, не довші за три секунди', () => {
  for (const rate of [44100, 48000]) {
    for (const { id } of KITS) {
      for (const [name, { left, right }] of Object.entries(renderKit(id, rate))) {
        for (const x of [left, right]) assert.ok(x.every(Number.isFinite) && peak(x) <= 1.0001 && peak(x) > 0.05 && Math.abs(x.at(-1)) < 0.001 && x.length < 3 * rate, `${id} ${name}`);
      }
    }
  }
});
