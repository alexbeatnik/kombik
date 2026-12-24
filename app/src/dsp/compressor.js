// Компресор: гучні удари притишує, тихі підтягує, тому ноти рівні й довше тягнуться.

import { dbToGain, gainToDb, mix, Smooth } from './filters.js';

const USUAL = -17; // звичайна гучність гітари на вході, дБ: під неї рахуємо, скільки повернути

export class Compressor {
  constructor(rate) {
    this.attack = 1 - Math.exp(-1 / (0.004 * rate));
    this.release = 1 - Math.exp(-1 / (0.13 * rate));
    this.follow = Math.exp(-1 / (0.012 * rate));
    this.level = 0;
    this.cut = 0; // на скільки дБ зараз притишено
    this.wet = new Smooth(0, rate);
    this.makeup = new Smooth(1, rate);
    this.threshold = -20;
    this.ratio = 3;
  }

  /** amount 0…100, level 0…100 (50 — без змін) */
  set({ on, amount, level }) {
    this.wet.goal = on ? 1 : 0;
    this.threshold = mix(-18, -40, amount);
    this.ratio = mix(2, 7, amount);
    const typical = Math.max(0, USUAL - this.threshold) * (1 - 1 / this.ratio);
    this.makeup.goal = dbToGain(typical * 0.85 + (level - 50) * 0.24);
  }

  jump() {
    this.wet.jump();
    this.makeup.jump();
  }

  process(buffer, n) {
    if (this.wet.goal === 0 && this.wet.value < 1e-4) return;
    for (let i = 0; i < n; i++) {
      const x = buffer[i];
      this.level = Math.max(Math.abs(x), this.level * this.follow);
      // М'який поріг: 6 дБ переходу, щоб не було чути, коли компресор вмикається.
      const over = gainToDb(this.level) - this.threshold;
      const soft = over < -3 ? 0 : over > 3 ? over : (over + 3) ** 2 / 12;
      const goal = soft * (1 - 1 / this.ratio);
      this.cut += (goal - this.cut) * (goal > this.cut ? this.attack : this.release);
      const y = x * dbToGain(-this.cut) * this.makeup.next();
      buffer[i] = x + (y - x) * this.wet.next();
    }
  }
}
