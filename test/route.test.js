import test from 'node:test';
import assert from 'node:assert/strict';
import { isVirtual, levelWord, nearbyOutput, risk, trimFor } from '../app/src/route.js';
import { AMP_KNOBS, complete, DEFAULTS, PEDALS, same } from '../app/src/params.js';
import { PRESETS } from '../app/src/presets.js';

test('мікрофон і динаміки: спершу питаємо, кабель і навушники — ні', () => {
  const mic = 'MacBook Air Microphone (Built-in)';
  assert.equal(risk(mic, 'MacBook Air Speakers (Built-in)'), 'ask');
  assert.equal(risk(mic, 'Speakers (Realtek(R) Audio)'), 'ask');
  assert.equal(risk(mic, 'JBL Flip 5 (Bluetooth)'), 'ask');
  assert.equal(risk(mic, ''), 'ask');
  assert.equal(risk(mic, 'External Headphones (Built-in)'), 'safe');
  assert.equal(risk(mic, 'AirPods Pro (Bluetooth)'), 'safe');
  assert.equal(risk('USB AUDIO  CODEC (08bb:29c0)', 'MacBook Air Speakers (Built-in)'), 'safe');
  assert.equal(risk('M-Track Solo', 'MacBook Air Speakers (Built-in)'), 'safe');
  assert.equal(risk('USB Audio Headset', 'MacBook Air Speakers (Built-in)'), 'ask', 'мікрофон гарнітури — не кабель');
});

test('підказує вихід того самого інтерфейсу', () => {
  const input = { id: 'i', label: 'USB AUDIO  CODEC', group: 'g1' };
  const outputs = [{ id: 'a', label: 'MacBook Air Speakers', group: 'g0' }, { id: 'b', label: 'USB AUDIO  CODEC', group: 'g1' }];
  assert.equal(nearbyOutput(input, outputs, 'a').id, 'b');
  assert.equal(nearbyOutput(input, outputs, 'b'), null);
  assert.equal(nearbyOutput({ id: 'm', label: 'MacBook Air Microphone', group: 'g0' }, outputs, 'b'), null);
  assert.ok(isVirtual('BlackHole 2ch (Virtual)') && isVirtual('CABLE Input (VB-Audio Virtual Cable)') && !isVirtual('MacBook Air Speakers'));
});

test('рівень входу: слово й автоматичне підсилення', () => {
  assert.deepEqual([0, 0.02, 0.3, 0.8, 1].map(levelWord), ['silent', 'low', 'good', 'hot', 'clip']);
  assert.equal(trimFor(0.5), 0);
  assert.equal(trimFor(0.05), 20);
  assert.equal(trimFor(0.0001), 36);
});

test('збережений звук: зіпсоване й чуже відкидаємо, решту лишаємо', () => {
  assert.deepEqual(complete(), DEFAULTS);
  assert.deepEqual(complete(null), DEFAULTS);
  const odd = complete({ amp: { model: 'немає', gain: 900, bass: 'x', mid: NaN }, delay: { time: 5, type: 'pingpong' }, чуже: 1, trim: Infinity, gate: null });
  assert.equal(odd.amp.model, 'clean');
  assert.equal(odd.amp.gain, 100);
  assert.equal(odd.amp.bass, DEFAULTS.amp.bass);
  assert.equal(odd.amp.mid, DEFAULTS.amp.mid);
  assert.equal(odd.delay.time, 60);
  assert.equal(odd.delay.type, 'pingpong');
  assert.equal(odd.trim, 0);
  assert.ok(!('чуже' in odd));
});

test('готові звуки: усі різні, кожен описано, кожна ручка має пояснення', () => {
  assert.ok(PRESETS.length >= 25);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  assert.equal(new Set(PRESETS.map((p) => p.title)).size, PRESETS.length);
  PRESETS.forEach((a, i) => PRESETS.slice(i + 1).forEach((b) => assert.ok(!same(a.params, b.params), `${a.id} = ${b.id}`)));
  for (const p of PRESETS) assert.ok(p.note.length > 10 && p.note.endsWith('.'), p.id);
  for (const k of [...AMP_KNOBS, ...PEDALS.flatMap((p) => p.knobs)]) assert.ok(k.hint.length > 10, k.key);
});
