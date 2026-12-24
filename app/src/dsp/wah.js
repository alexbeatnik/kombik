// Автовау: фільтр сам відкривається від сили удару й каже «вау».

import { between, mix, Smooth } from './filters.js';

export class Wah {
  constructor(rate) {
    this.rate = rate;
    this.up = 1 - Math.exp(-1 / (0.008 * rate));
    this.down = 1 - Math.exp(-1 / (0.16 * rate));
    this.level = 0;
    this.low = 0;
    this.band = 0;
    this.wet = new Smooth(0, rate);
    this.sense = 8;
    this.damp = 0.3;
  }

  /** sense — чутливість, peak — виразність, 0…100 */
  set({ on, sense, peak }) {
    this.wet.goal = on ? 1 : 0;
    this.sense = between(2, 14, sense);
    this.damp = mix(0.55, 0.14, peak);
  }

  jump() {
    this.wet.jump();
  }

  process(buffer, n) {
    if (this.wet.goal === 0 && this.wet.value < 1e-4) return;
    for (let i = 0; i < n; i++) {
      const x = buffer[i];
      const loud = Math.abs(x);
      this.level += (loud - this.level) * (loud > this.level ? this.up : this.down);
      const freq = 380 * 6.2 ** Math.min(1, this.level * this.sense); // 380…2350 Гц
      const g = Math.tan((Math.PI * freq) / this.rate);
      const d = this.damp;
      // Фільтр змінного стану: лишає смугу навколо freq.
      const h = (x - this.low - (2 * d + g) * this.band) / (1 + 2 * d * g + g * g);
      const b = g * h + this.band;
      const l = g * b + this.low;
      this.band = g * h + b;
      this.low = g * b + l;
      const y = (b * 2 * d) * 2.4 + l * 0.18;
      buffer[i] = x + (y - x) * this.wet.next();
    }
  }
}
