import test from 'node:test';
import assert from 'node:assert/strict';
import { renderRiff } from '../app/src/demo.js';
import { presetOf } from '../app/src/presets.js';
import { db, play, RATE, rms } from '../test-support/sound.js';

test('інші частоти запису: 44,1 і 96 кГц звучать так само гучно', () => {
  for (const rate of [44100, 96000]) {
    for (const id of ['crystal', 'tight']) {
      const p = presetOf(id);
      const [l] = play(p.params, renderRiff(p.riff, rate), { rate });
      const [same] = play(p.params, renderRiff(p.riff, RATE));
      assert.ok(Math.abs(db(rms(l) / rms(same))) < 1.5, `${id} на ${rate}: ${db(rms(l) / rms(same)).toFixed(1)} дБ`);
    }
  }
});
