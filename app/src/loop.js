// Обрізана й зациклена лінія: кілька цілих тактів, що повторюються без шва.

import { LEAD } from './tracks.js';

const SEAM = 0.08; // секунд, за які кінець кола переходить у початок

export const EDGE = 0.02; // секунд, за які звук наростає перед обрізаним початком і стихає перед кінцем

/**
 * Лишити звук від from до to (секунди файлу), решта — тиша. Те, що повернемо, починається із секунди origin.
 * Наростає ще перед самим краєм: удар просто на рисці не втрачає початку.
 */
export function trimmed(channels, rate, { from, to, origin }) {
  const length = channels[0].length;
  const [a, b, o] = [from, to, origin].map((s) => Math.min(length, Math.round(s * rate)));
  const edge = Math.round(EDGE * rate);
  return channels.map((x) => {
    const out = new Float32Array(Math.max(1, b - o));
    for (let i = Math.max(o, a && a - edge); i < b; i++) {
      const rise = a ? Math.min(1, (i - a + edge) / edge) : 1;
      const fall = b < length ? Math.min(1, (b - i) / edge) : 1;
      out[i - o] = x[i] * rise * fall;
    }
    return out;
  });
}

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
