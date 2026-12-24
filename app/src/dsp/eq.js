// Еквалайзер: п'ять повзунків, кожен робить свою смугу гучнішою або тихішою.

import { Biquad, Smooth } from './filters.js';

export const EQ_BANDS = [
  { key: 'b100', freq: 100, type: 'low', q: 0.7 },
  { key: 'b300', freq: 300, type: 'peak', q: 0.9 },
  { key: 'b900', freq: 900, type: 'peak', q: 0.9 },
  { key: 'b2500', freq: 2500, type: 'peak', q: 0.9 },
  { key: 'b6000', freq: 6000, type: 'high', q: 0.7 },
];

export class Eq {
  constructor(rate) {
    this.rate = rate;
    this.wet = new Smooth(0, rate);
    this.bands = EQ_BANDS.map((b) => ({ ...b, filter: new Biquad(b.type, b.freq, b.q, 0, rate), now: 0, goal: 0 }));
  }

  /** b100…b6000 у дБ, −12…12 */
  set(params) {
    this.wet.goal = params.on ? 1 : 0;
    for (const band of this.bands) band.goal = params[band.key] ?? 0;
  }

  jump() {
    this.wet.jump();
    for (const band of this.bands) band.now = NaN;
  }

  process(buffer, n) {
    if (this.wet.goal === 0 && this.wet.value < 1e-4) return;
    for (const band of this.bands) {
      if (band.now === band.goal) continue;
      band.now = Number.isNaN(band.now) || Math.abs(band.goal - band.now) < 0.05 ? band.goal : band.now + (band.goal - band.now) * 0.25;
      band.filter.set(band.type, band.freq, band.q, band.now, this.rate);
    }
    const [a, b, c, d, e] = this.bands.map((band) => band.filter);
    for (let i = 0; i < n; i++) {
      const x = buffer[i];
      buffer[i] = x + (e.run(d.run(c.run(b.run(a.run(x))))) - x) * this.wet.next();
    }
  }
}
