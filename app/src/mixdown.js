// Зведення: барабани й усі лінії в один стереозвук. Грає той самий код, що й у навушниках.

import { Drums } from './dsp/drums.js';

const BLOCK = 128;
const TAIL = 2.4; // секунд після останнього удару, щоб дозвучала тарілка
const TOP = 0.89;
export const LINE_FADE = 0.05; // секунд, за які стихає обірвана лінія

/**
 * lines: [{ left, right, start, gain, loop, end }], start — секунда музики, коли звучить перший семпл.
 * loop: { from, to, seconds } — зациклена частина (див. loop.js); end — на якій секунді лінію стишити.
 * plan і kit — драм-машина; bars — скільки тактів вона грає.
 */
export function mixdown({ plan, kit, bars, barSeconds, lines, rate }) {
  const drums = plan.gain > 0;
  const longest = lines.reduce((m, l) => Math.max(m, l.loop ? l.end : Math.min(l.end ?? Infinity, l.start + l.left.length / rate)), 0);
  const seconds = drums ? Math.max(bars * barSeconds + TAIL, longest) : longest;
  const n = Math.ceil((seconds * rate) / BLOCK) * BLOCK;
  const [left, right] = [new Float32Array(n), new Float32Array(n)];
  for (const line of lines) {
    const { loop } = line;
    const end = Math.min(n, Math.round((line.end ?? Infinity) * rate));
    /** Покласти шматок запису [a, b) так, щоб його початок прийшовся на семпл at. */
    const lay = (at, a, b) => {
      for (let i = Math.max(a, a - at); i < b && at + i - a < end; i++) {
        const gain = line.gain * Math.min(1, (end - (at + i - a)) / (LINE_FADE * rate));
        left[at + i - a] += line.left[i] * gain;
        right[at + i - a] += line.right[i] * gain;
      }
    };
    if (!loop) lay(Math.round(line.start * rate), 0, line.left.length);
    else {
      lay(Math.round(line.start * rate), 0, loop.from);
      const first = line.start * rate + loop.from;
      for (let k = 0; first + k * loop.seconds * rate < end; k++) lay(Math.round(first + k * loop.seconds * rate), loop.from, loop.to);
    }
  }
  if (drums) {
    const machine = new Drums(rate);
    machine.setKit(kit);
    machine.set(plan);
    machine.start({ frame: 0, last: bars });
    for (let i = 0; i < n; i += BLOCK) machine.process(left.subarray(i, i + BLOCK), right.subarray(i, i + BLOCK), BLOCK, i);
  }
  // Одна гучність на весь файл: не перевантажено й не затихо.
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const gain = peak > 1e-4 ? Math.min(TOP / peak, 3) : 1;
  for (let i = 0; i < n; i++) {
    left[i] *= gain;
    right[i] *= gain;
  }
  return { left, right };
}
