import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../app/src/presets.js';
import { db, play, RATE, rms, seeded } from '../test-support/sound.js';

test('готові звуки: у тиші не шиплять', () => {
  // Справжній вхід завжди трохи шумить: −70 дБ, як недорогий інтерфейс.
  const random = seeded(9);
  const noise = Float32Array.from({ length: 3 * RATE }, () => 0.0003 * (random() * 2 - 1));
  for (const p of PRESETS) {
    const [l] = play(p.params, noise);
    const level = db(rms(l, 2 * RATE));
    assert.ok(level < -45, `${p.title}: ${level.toFixed(1)} дБ`);
  }
});
