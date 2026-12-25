// Короткі приклади: щоб почути звук, коли гітари під рукою немає. Грають чисту гітару, а весь характер дає ланцюжок.

import { renderNote } from './string.js';

/** Струни: нота MIDI відкритої струни, від шостої (найтовстішої). */
const OPEN = [40, 45, 50, 55, 59, 64];
/** Акорд за ладами від шостої струни, null — не грати. */
const strum = (at, frets, dur, { gain = 1, up = false, gap = 0.009, mute = false } = {}) => {
  const strings = frets.map((fret, i) => (fret === null ? null : OPEN[i] + fret)).filter((m) => m !== null);
  if (up) strings.reverse();
  return strings.map((midi, i) => ({ at: at + i * gap, midi, dur: dur - i * gap, gain: gain * 0.62, mute }));
};
const line = (from, step, notes) => notes.flatMap((n, i) => (n === null ? [] : [{ at: from + i * step, midi: n.m ?? n, dur: (n.d ?? 1) * step, gain: n.g ?? 1, mute: n.x ?? false }]));

const E = [0, 2, 2, 0, 0, 0]; // Em
const C = [null, 3, 2, 0, 1, 0];
const G = [3, 2, 0, 0, 0, 3];
const D = [null, null, 0, 2, 3, 2];
const power = (root) => [root, root + 2, root + 2, null, null, null];

const picks = (frets, order) => order.map((s) => ({ m: OPEN[s] + frets[s], d: 5, g: 0.8 }));

const RIFFS = {
  arpeggio: () => [
    ...line(0, 0.26, picks(E, [0, 3, 4, 5, 4, 3])),
    ...line(1.56, 0.26, picks(C, [1, 3, 4, 5, 4, 3])),
    ...line(3.12, 0.26, picks(G, [0, 3, 4, 5, 4, 3])),
    ...strum(4.68, D, 1.6),
  ],
  chords: () => [...strum(0, [null, 0, 2, 0, 1, 0], 1.4, { gap: 0.02 }), ...strum(1.5, [null, null, 0, 2, 1, 1], 1.4, { gap: 0.02 }), ...strum(3, G, 1.4, { gap: 0.02 }), ...strum(4.5, C, 1.8, { gap: 0.025 })],
  lick: () => line(0, 0.21, [69, 72, { m: 74, d: 2 }, null, 76, { m: 74, d: 2 }, null, 72, 69, { m: 67, d: 1 }, { m: 69, d: 4 }, null, null, null, 64, 67, { m: 69, d: 2 }, null, 72, 69, 67, 64, { m: 57, d: 6 }]),
  lead: () => line(0, 0.34, [{ m: 69, d: 3 }, null, null, 72, { m: 74, d: 2 }, null, { m: 76, d: 4 }, null, null, null, 74, 72, { m: 74, d: 3 }, null, null, { m: 69, d: 4 }]),
  riff: () => line(0, 0.2, [40, 40, { m: 52 }, 40, 50, 52, { m: 55, d: 2 }, null, 40, 40, 52, 40, 50, { m: 47, d: 2 }, null, 45, 40, 40, 52, 40, 50, 52, { m: 55, d: 2 }, null]).concat(strum(4.8, [0, 2, 2, 1, 0, 0], 1.4)),
  power: () => [0, 0.3, 0.6, 1.05, 1.35].flatMap((t) => strum(t, power(0), 0.28)).concat([1.8, 2.1, 2.4, 2.85].flatMap((t) => strum(t, power(3), 0.28)), [3.3, 3.6].flatMap((t) => strum(t, power(5), 0.28)), strum(3.9, power(0), 2)),
  metal: () => [0, 0.14, 0.28, 0.56, 0.7, 0.84, 1.12, 1.26, 2.24, 2.38, 2.52, 2.8, 2.94, 3.08].flatMap((t) => strum(t, [0, 2, null, null, null, null], 0.13, { gain: 1.1, mute: true })).concat(strum(0.42, power(3), 0.13), strum(1.4, power(5), 0.7), strum(2.66, power(3), 0.13), strum(3.36, power(1), 0.6), strum(4, power(0), 1.8)),
  // Салун: бас і акорд навперемін, а наприкінці пробіжка.
  saloon: () => {
    const pair = (at, bass, chord) => [{ at, midi: bass, dur: 0.2, gain: 0.95, mute: false }, ...strum(at + 0.21, chord, 0.17, { gain: 0.85, gap: 0.003 })];
    const [c, f, g] = [[null, null, null, 0, 1, 0], [null, null, null, 2, 1, 1], [null, null, null, 0, 0, 1]];
    return [[48, c], [43, c], [48, c], [52, c], [53, f], [48, f], [50, g], [43, g]].flatMap(([bass, chord], i) => pair(i * 0.42, bass, chord)).concat(line(3.36, 0.14, [72, 71, 72, 69, 67, 69, 67, 64, { m: 60, d: 2 }]), strum(4.76, [null, 3, 2, 0, 1, 0], 1.4, { gap: 0.02 }));
  },
  funk: () => [0, 0.32, 0.48, 0.96, 1.28, 1.6, 1.76, 2.24, 2.56, 2.88, 3.04, 3.52, 3.84].flatMap((t, i) => strum(t, [null, null, null, 7, 8, 7], i % 3 === 2 ? 0.28 : 0.1, { gain: i % 2 ? 0.75 : 1, up: i % 2 === 1, gap: 0.004 })).concat(line(4.16, 0.16, [57, 60, 62, { m: 64, d: 6 }])),
};

const cache = new Map();

/** Готовий звук прикладу: чиста гітара, моно. */
export function renderRiff(name, rate) {
  const key = `${name}:${rate}`;
  if (cache.has(key)) return cache.get(key);
  const notes = RIFFS[name]();
  const out = new Float32Array(Math.ceil((Math.max(...notes.map((n) => n.at + n.dur)) + 0.05) * rate));
  notes.forEach((n, i) => {
    const wave = renderNote(n.midi, rate, i % 3, Math.min(4, n.dur + 0.05));
    const from = Math.round(n.at * rate);
    const length = Math.min(Math.round(n.dur * rate), wave.length, out.length - from);
    const release = Math.min(length, Math.round(0.012 * rate));
    const damp = n.mute ? Math.exp(-1 / (0.05 * rate)) : 1; // долоня на струнах
    let g = n.gain;
    for (let k = 0; k < length; k++) {
      out[from + k] += wave[k] * g * Math.min(1, (length - k) / release);
      g *= damp;
    }
  });
  // Сильний акорд — близько половини шкали, як гітара з правильно виставленим рівнем.
  const top = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (let i = 0; i < out.length; i++) out[i] *= 0.5 / top;
  cache.set(key, out);
  return out;
}
export const RIFF_NAMES = Object.keys(RIFFS);
