import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, Chain } from '../app/src/dsp/chain.js';
import { renderRiff, RIFF_NAMES } from '../app/src/demo.js';
import { complete } from '../app/src/params.js';
import { presetOf } from '../app/src/presets.js';
import { peak, play, RATE, sine } from '../test-support/sound.js';

test('перемикання звуків посеред ноти не клацає', () => {
  const note = sine(220, 1.2, 0.2);
  /** Найбільший стрибок між сусідніми семплами. */
  const jump = (x, from, to) => {
    let most = 0;
    for (let i = Math.round(from * RATE); i < to * RATE; i++) most = Math.max(most, Math.abs(x[i] - x[i - 1]));
    return most;
  };
  const dry = (p) => ({ ...p, gate: { on: false } });
  for (const [a, b] of [['crystal', 'jazz'], ['jazz', 'country'], ['dream', 'crystal'], ['crystal', 'fireside']]) {
    let done = false;
    const [l] = play(dry(presetOf(a).params), note, { during: (chain, t) => { if (!done && t >= 0.6) (chain.set(complete(dry(presetOf(b).params)), 'swap'), (done = true)); } });
    const calm = Math.max(jump(l, 0.4, 0.59), jump(l, 0.9, 1.1));
    assert.ok(jump(l, 0.595, 0.9) < calm * 1.6 + 0.004, `${a} → ${b}: ${jump(l, 0.595, 0.9).toFixed(4)} проти ${calm.toFixed(4)}`);
  }
});

test('ручки крутяться посеред ноти без клацань', () => {
  const base = complete({ amp: { model: 'clean', gain: 10 }, gate: { on: false } });
  const turn = (t) => ({ ...base, amp: { ...base.amp, level: 30 + 40 * t, bass: 100 * t, gain: 10 + 50 * t } });
  const [l] = play(base, sine(110, 1.2, 0.2), { during: (chain, t) => chain.set(turn(Math.min(1, t))) });
  let most = 0;
  for (let i = RATE / 4; i < RATE; i++) most = Math.max(most, Math.abs(l[i] - 2 * l[i - 1] + l[i - 2]));
  assert.ok(most < 0.02, most.toFixed(4));
});

test('встигає з великим запасом: найважчий звук рахується вчасно', () => {
  const chain = new Chain(RATE);
  chain.set(complete({ ...presetOf('shred').params, comp: { on: true }, wah: { on: true }, drive: { on: true }, eq: { on: true, b100: 3 }, mod: { on: true, type: 'phaser' } }), 'now');
  const riff = renderRiff('metal', RATE);
  const [l, r, m] = [0, 0, 0].map(() => new Float32Array(BLOCK));
  const started = performance.now();
  for (let i = 0; i + BLOCK <= riff.length; i += BLOCK) (m.set(riff.subarray(i, i + BLOCK)), chain.process(m, l, r, BLOCK));
  const share = (performance.now() - started) / 1000 / (riff.length / RATE);
  assert.ok(share < 0.35, `зайнято ${(share * 100).toFixed(0)} % часу`);
});

test('приклади: рівень справжньої гітари, кінчаються тишею', () => {
  for (const name of RIFF_NAMES) {
    const x = renderRiff(name, RATE);
    assert.ok(Math.abs(peak(x) - 0.5) < 0.01 && x.length > 3 * RATE && x.length < 8 * RATE, name);
    assert.ok(Math.abs(x.at(-1)) < 0.01, name);
  }
});
