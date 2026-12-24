import test from 'node:test';
import assert from 'node:assert/strict';
import { renderRiff } from '../app/src/demo.js';
import { PRESETS } from '../app/src/presets.js';
import { loudness, peak, play, RATE } from '../test-support/sound.js';

test('готові звуки: однаково гучні (перша половина), без тріску понад стелю', () => {
  for (const p of PRESETS.filter((_, i) => i % 2 === 0)) {
    const [l, r] = play(p.params, renderRiff(p.riff, RATE));
    assert.ok(l.every(Number.isFinite) && r.every(Number.isFinite), p.id);
    assert.ok(Math.max(peak(l), peak(r)) <= 0.8901, `${p.id}: пік ${peak(l)}`);
    const level = loudness(l, r);
    assert.ok(Math.abs(level + 19) < 1.5, `${p.title}: ${level.toFixed(1)} замість −19. Запусти node tools/levels.mjs`);
  }
});
