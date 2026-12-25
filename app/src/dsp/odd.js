// Дивина: прибулець (кільцевий модулятор), ігрова приставка (груба цифра) і заїжджена платівка.

import { between, DelayLine, mix, OnePole, Smooth } from './filters.js';

const TAU = 2 * Math.PI;
export const ODD_TYPES = ['alien', 'bits', 'vinyl'];

export class Odd {
  constructor(rate) {
    this.rate = rate;
    this.wet = new Smooth(0, rate, 20);
    this.amount = new Smooth(0.5, rate, 40);
    this.color = new Smooth(0.5, rate, 60);
    this.type = 'alien';
    this.phase = 0;
    this.slow = 0;
    this.fast = 0;
    this.level = 0; // наскільки гучно зараз грають
    this.rise = 1 - Math.exp(-1 / (0.002 * rate));
    this.fall = Math.exp(-1 / (0.09 * rate));
    this.linger = Math.exp(-1 / (0.7 * rate));
    this.held = 0;
    this.count = 1;
    this.line = new DelayLine(rate * 0.03);
    this.thin = new OnePole(200, rate);
    this.dull = [new OnePole(4000, rate), new OnePole(4000, rate)];
    this.dust = 0;
    this.seed = 1;
  }

  /** amount — скільки, color — характер, 0…100 */
  set({ on, type, amount, color }) {
    this.type = ODD_TYPES.includes(type) ? type : 'alien';
    this.wet.goal = on ? 1 : 0;
    this.amount.goal = amount / 100;
    this.color.goal = color / 100;
    this.thin.set(mix(140, 420, color), this.rate);
    this.dull.forEach((f) => f.set(between(8000, 2300, color), this.rate));
  }

  jump() {
    this.wet.jump();
    this.amount.jump();
    this.color.jump();
  }

  /** Випадкове число 0…1, щоразу та сама послідовність. */
  #chance() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  process(x, n) {
    if (this.wet.goal === 0 && this.wet.value < 1e-4) return;
    const { type, rate } = this;
    for (let i = 0; i < n; i++) {
      const v = x[i];
      const wet = this.wet.next();
      const amount = this.amount.next();
      const color = this.color.next();
      let y;
      if (type === 'alien') {
        // Множимо на синус: замість ноти чути суму й різницю двох висот.
        this.slow += (TAU * 0.35) / rate;
        this.phase += (TAU * 45 * 20 ** color * (1 + 0.012 * Math.sin(this.slow))) / rate;
        if (this.phase > TAU) this.phase -= TAU;
        y = v * (1 - amount) + 1.35 * amount * v * Math.sin(this.phase);
      } else if (type === 'bits') {
        // Сходинки рахуємо від теперішньої гучності: інакше тиха нота просто зникла б.
        const loud = Math.abs(v);
        this.level = loud > this.level ? this.level + (loud - this.level) * this.rise : this.level * this.fall;
        this.count += (between(16000, 2600, color * 100) / rate);
        if (this.count >= 1) {
          this.count -= 1;
          const steps = 2 ** (6 - 4.6 * amount);
          const top = Math.max(this.level, 1e-5);
          this.held = this.level < 3e-4 ? 0 : (Math.round((v / top) * steps) / steps) * top;
        }
        y = this.held;
      } else {
        // Платівка: пливе раз на оберт, тріщить і не має ні низів, ні верхів.
        this.level = Math.max(Math.abs(v), this.level * this.linger);
        this.slow += (TAU * 0.5555) / rate; // 33 оберти за хвилину
        this.fast += (TAU * 6.3) / rate;
        this.line.write(v);
        const ms = 6 + amount * (3.4 * Math.sin(this.slow) + 0.1 * Math.sin(this.fast));
        y = this.line.read((ms * rate) / 1000);
        // Тріск лише поруч із музикою: у тиші голка мовчить.
        if (this.#chance() < (14 * amount) / rate) this.dust = (this.#chance() - 0.5) * (0.4 + 2.4 * this.#chance() ** 4);
        const hush = Math.min(1, this.level * 12);
        y += hush * amount * 0.14 * (this.dust + 0.05 * (this.#chance() - 0.5));
        this.dust *= 0.72;
        y = 1.25 * this.thin.high(this.dull[1].low(this.dull[0].low(y)));
      }
      x[i] = v + (y - v) * wet;
    }
    if (this.slow > TAU) this.slow -= TAU;
    if (this.fast > TAU) this.fast -= TAU;
  }
}
