// Зсув висоти наживо: вище або нижче, а темп той самий. Читаємо недавній звук швидше чи повільніше, ніж він пишеться,
// а коли читання наздоганяє запис (або надто відстає), перескакуємо туди, де хвиля така сама. Тому акорди не деренчать.

import { DelayLine } from './filters.js';

const FADE = 0.007; // секунд на перехід між двома місцями
const HOP = [0.008, 0.025]; // як далеко можна перескочити
const LOOK = 0.01; // скільки звуку порівнюємо, шукаючи схоже місце

export class Shifter {
  constructor(rate, ratio = 1) {
    this.rate = rate;
    this.line = new DelayLine(rate * 0.08);
    this.length = Math.round(FADE * rate);
    [this.least, this.most] = HOP.map((s) => Math.round(s * rate));
    this.look = Math.round(LOOK * rate);
    this.stride = Math.max(1, Math.round(rate / 12000));
    this.ratio = ratio;
    this.reset();
  }

  reset() {
    this.line.reset();
    this.delay = this.near + 1;
    this.old = 0;
    this.left = 0; // скільки семплів переходу лишилося
    this.alike = 1;
  }

  /** Ближче не можна: поки триває перехід, старе місце ще має що читати. */
  get near() {
    return 2 + this.length * Math.max(0, this.ratio - 1);
  }

  run(x) {
    this.line.write(x);
    const step = 1 - this.ratio;
    this.delay += step;
    if (!this.left) {
      if (step < 0 && this.delay < this.near) this.#hop(1);
      else if (step > 0 && this.delay > this.most + 3) this.#hop(-1);
      else return this.line.read(this.delay);
    } else this.old += step;
    const w = 0.5 + 0.5 * Math.cos((Math.PI * this.left--) / this.length);
    const v = 1 - w;
    // Що менше схожі два місця, то більше гучності губить перехід: повертаємо її.
    const whole = 1 / Math.sqrt(w * w + v * v + 2 * this.alike * w * v);
    return (this.line.read(this.delay) * w + this.line.read(this.old) * v) * whole;
  }

  /** Перескочити туди, де останні мілісекунди звучали так само. way: 1 — у давніше, −1 — у новіше. */
  #hop(way) {
    const { data, mask, at } = this.line;
    const { stride, look } = this;
    const here = at - Math.floor(this.delay);
    const score = (hop, every) => {
      const there = here - way * hop;
      let both = 0;
      let a2 = 1e-12;
      let b2 = 1e-12;
      for (let k = 0; k < look; k += every) {
        const a = data[(here - k) & mask];
        const b = data[(there - k) & mask];
        both += a * b;
        a2 += a * a;
        b2 += b * b;
      }
      return both / Math.sqrt(a2 * b2);
    };
    let best = this.most;
    let top = -Infinity;
    const wide = Math.max(1, stride >> 1);
    for (let hop = this.least; hop <= this.most; hop += wide) {
      const s = score(hop, stride);
      if (s > top) (top = s), (best = hop);
    }
    const rough = best;
    top = -Infinity;
    for (let hop = Math.max(this.least, rough - wide); hop <= Math.min(this.most, rough + wide); hop++) {
      const s = score(hop, wide);
      if (s > top) (top = s), (best = hop);
    }
    this.alike = Math.max(0, top);
    this.old = this.delay;
    this.delay += way * best;
    this.left = this.length;
  }
}
