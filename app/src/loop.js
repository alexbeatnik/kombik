// Зациклена лінія: кілька цілих тактів, що повторюються без шва.

import { LEAD } from './tracks.js';

const SEAM = 0.08; // секунд, за які кінець кола переходить у початок

/**
 * channels — звук лінії, seconds — довжина кола. Повертає { channels, from, to }: спершу LEAD секунд заспіву,
 * що звучить один раз, а далі від from до to — саме коло. Перед його кінцем підмішано те, що звучало
 * перед початком, тому перший удар, зіграний на мить раніше, чути й на кожному повторі.
 */
export function makeLoop(channels, rate, seconds) {
  const from = Math.round(LEAD * rate);
  const to = from + Math.round(seconds * rate);
  const seam = Math.min(Math.round(SEAM * rate), from, to - from);
  const looped = channels.map((x) => {
    const out = new Float32Array(to);
    out.set(x.subarray(0, Math.min(to, x.length)));
    for (let i = 0; i < seam; i++) {
      const w = ((i + 0.5) / seam) * (Math.PI / 2);
      out[to - seam + i] = out[to - seam + i] * Math.cos(w) + (x[from - seam + i] ?? 0) * Math.sin(w);
    }
    return out;
  });
  return { channels: looped, from, to };
}

/** Де в зацикленому звуці ми будемо через skip секунд після його початку. */
export function loopOffset({ from, to }, rate, skip) {
  const [a, b] = [from / rate, to / rate];
  return skip < b ? skip : a + ((skip - a) % (b - a));
}
