// Цеглинки для всіх ефектів: фільтри й плавні ручки. Працюють по одному семплу.

const TAU = 2 * Math.PI;

export const dbToGain = (db) => 10 ** (db / 20);
export const gainToDb = (gain) => 20 * Math.log10(Math.max(gain, 1e-9));
/** Ручка 0…100 -> частка 0…1 між двома значеннями, рівномірно на слух (за логарифмом). */
export const between = (from, to, knob) => from * (to / from) ** (knob / 100);
export const mix = (from, to, knob) => from + (to - from) * (knob / 100);

/** Фільтр другого порядку за формулами RBJ. */
export class Biquad {
  constructor(type, freq, q, gain, rate) {
    this.b0 = 1;
    this.b1 = 0;
    this.b2 = 0;
    this.a1 = 0;
    this.a2 = 0;
    this.z1 = 0;
    this.z2 = 0;
    if (type) this.set(type, freq, q, gain, rate);
  }

  set(type, freq, q, gain, rate) {
    const w = (TAU * Math.min(freq, rate * 0.45)) / rate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const A = 10 ** (gain / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lowpass') {
      [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
      [a0, a1, a2] = [1 + alpha, -2 * cos, 1 - alpha];
    } else if (type === 'highpass') {
      [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
      [a0, a1, a2] = [1 + alpha, -2 * cos, 1 - alpha];
    } else if (type === 'peak') {
      [b0, b1, b2] = [1 + alpha * A, -2 * cos, 1 - alpha * A];
      [a0, a1, a2] = [1 + alpha / A, -2 * cos, 1 - alpha / A];
    } else {
      // Полиці: 'low' піднімає низи, 'high' — верхи.
      const s = type === 'low' ? 1 : -1;
      const r = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - s * (A - 1) * cos + r);
      b1 = s * 2 * A * (A - 1 - s * (A + 1) * cos);
      b2 = A * (A + 1 - s * (A - 1) * cos - r);
      a0 = A + 1 + s * (A - 1) * cos + r;
      a1 = -s * 2 * (A - 1 + s * (A + 1) * cos);
      a2 = A + 1 + s * (A - 1) * cos - r;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
    return this;
  }

  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }

  reset() {
    this.z1 = 0;
    this.z2 = 0;
  }
}

/** Найпростіший зріз верхів; те, що він прибрав, — це зріз низів (high). */
export class OnePole {
  constructor(freq, rate) {
    this.y = 0;
    this.set(freq, rate);
  }

  set(freq, rate) {
    this.k = 1 - Math.exp((-TAU * Math.min(freq, rate * 0.49)) / rate);
    return this;
  }

  low(x) {
    this.y += (x - this.y) * this.k;
    return this.y;
  }

  high(x) {
    return x - this.low(x);
  }

  reset() {
    this.y = 0;
  }
}

/** Значення, що підходить до цілі плавно: ручки не клацають. */
export class Smooth {
  constructor(value, rate, ms = 12) {
    this.value = value;
    this.goal = value;
    this.k = 1 - Math.exp(-1000 / (ms * rate));
  }

  next() {
    this.value += (this.goal - this.value) * this.k;
    return this.value;
  }

  jump(value = this.goal) {
    this.goal = value;
    this.value = value;
  }
}

/** Лінія затримки, яку читають у будь-якій точці, навіть між семплами. */
export class DelayLine {
  constructor(length) {
    let size = 1;
    while (size < length + 4) size *= 2;
    this.data = new Float32Array(size);
    this.mask = size - 1;
    this.at = 0;
  }

  write(x) {
    this.at = (this.at + 1) & this.mask;
    this.data[this.at] = x;
  }

  /** delay = 0 — щойно записаний семпл. */
  read(delay) {
    const whole = Math.floor(delay);
    const part = delay - whole;
    const a = this.data[(this.at - whole) & this.mask];
    const b = this.data[(this.at - whole - 1) & this.mask];
    return a + (b - a) * part;
  }

  reset() {
    this.data.fill(0);
  }
}
