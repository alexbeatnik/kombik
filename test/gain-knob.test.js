import test from 'node:test';
import assert from 'node:assert/strict';
import { renderRiff } from '../app/src/demo.js';
import { loudness, play, RATE } from '../test-support/sound.js';

test('ручка «Хрип» міняє звук, а не гучність', () => {
  for (const model of ['clean', 'tweed', 'british', 'lead', 'metal']) {
    const levels = [10, 40, 70, 100].map((gain) => loudness(...play({ amp: { model, gain } }, renderRiff('riff', RATE))));
    assert.ok(Math.max(...levels) - Math.min(...levels) < 9, `${model}: ${levels.map((v) => v.toFixed(1)).join(' ')}`);
  }
});
