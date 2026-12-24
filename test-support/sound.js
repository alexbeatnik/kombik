// Спільне для перевірок звуку: прогнати крізь ланцюжок і виміряти.
import { BLOCK, Chain } from '../app/src/dsp/chain.js';
import { complete } from '../app/src/params.js';

export const RATE = 48000;

/** Випадок, що повторюється, щоб перевірки не блимали. */
export function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rms = (x, from = 0, to = x.length) => {
  let sum = 0;
  for (let i = Math.round(from); i < Math.round(to); i++) sum += x[i] * x[i];
  return Math.sqrt(sum / (Math.round(to) - Math.round(from)));
};
export const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
export const db = (x) => 20 * Math.log10(Math.max(x, 1e-12));
export const sine = (freq, seconds, gain = 0.2, rate = RATE) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => gain * Math.sin((2 * Math.PI * freq * i) / rate));

/** Сила однієї частоти в шматку звуку (Герцель із вікном Ханна), як розмах синусоїди. */
export function tone(x, freq, from = 0, to = x.length, rate = RATE) {
  const w = (2 * Math.PI * freq) / rate;
  let re = 0;
  let im = 0;
  const n = to - from;
  for (let i = 0; i < n; i++) {
    const v = x[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    re += v * Math.cos(w * i);
    im += v * Math.sin(w * i);
  }
  return (4 * Math.hypot(re, im)) / n;
}

/** Блок, що змінює буфер на місці: process(buffer, n). */
export function through(block, x) {
  const out = new Float32Array(x.length);
  const piece = new Float32Array(BLOCK);
  for (let i = 0; i < x.length; i += BLOCK) {
    const n = Math.min(BLOCK, x.length - i);
    piece.set(x.subarray(i, i + n));
    block.process(piece, n);
    out.set(piece.subarray(0, n), i);
  }
  return out;
}

/** Стереоблок: process(left, right, n). */
export function throughStereo(block, x) {
  const outs = [new Float32Array(x.length), new Float32Array(x.length)];
  const [l, r] = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
  for (let i = 0; i + BLOCK <= x.length; i += BLOCK) {
    l.set(x.subarray(i, i + BLOCK));
    r.set(l);
    block.process(l, r, BLOCK);
    outs[0].set(l, i);
    outs[1].set(r, i);
  }
  return outs;
}

/** Увесь ланцюжок. params — неповний набір; during(chain, секунда) — покрутити ручки посеред гри. */
export function play(params, x, { rate = RATE, during, chain = new Chain(rate) } = {}) {
  chain.set(complete(params), 'now');
  const left = new Float32Array(x.length);
  const right = new Float32Array(x.length);
  const mono = new Float32Array(BLOCK);
  const [l, r] = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
  for (let i = 0; i + BLOCK <= x.length; i += BLOCK) {
    during?.(chain, i / rate);
    mono.set(x.subarray(i, i + BLOCK));
    chain.process(mono, l, r, BLOCK);
    left.set(l, i);
    right.set(r, i);
  }
  return [left, right];
}

/** Гучність на слух: зважування K із ITU-R BS.1770 для 48 кГц, тихі проміжки відкинуто. */
export function loudness(left, right) {
  const weigh = (x) => {
    const out = new Float64Array(x.length);
    const stages = [
      [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
      [1, -2, 1, -1.99004745483398, 0.99007225036621],
    ];
    let source = x;
    for (const [b0, b1, b2, a1, a2] of stages) {
      let z1 = 0;
      let z2 = 0;
      for (let i = 0; i < x.length; i++) {
        const v = source[i];
        const y = b0 * v + z1;
        z1 = b1 * v - a1 * y + z2;
        z2 = b2 * v - a2 * y;
        out[i] = y;
      }
      source = out;
    }
    return out;
  };
  const [l, r] = [weigh(left), weigh(right)];
  const size = Math.round(0.4 * RATE);
  const blocks = [];
  for (let i = 0; i + size <= l.length; i += size / 4) {
    let sum = 0;
    for (let k = i; k < i + size; k++) sum += l[k] * l[k] + r[k] * r[k];
    blocks.push(sum / size);
  }
  const level = (list) => -0.691 + 10 * Math.log10(list.reduce((s, v) => s + v, 0) / list.length || 1e-12);
  const loud = blocks.filter((v) => -0.691 + 10 * Math.log10(v) > -70);
  const gate = level(loud) - 10;
  return level(loud.filter((v) => -0.691 + 10 * Math.log10(v) > gate));
}
