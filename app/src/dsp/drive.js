// Педаль перевантаження: три характери. Рахується на вчетверо вищій частоті разом із підсилювачем.

import { between, Biquad, dbToGain, mix, OnePole, Smooth } from './filters.js';

const TYPICAL = 0.22; // звичайний розмах гітари: під нього вирівнюємо гучність

/** Плавне обрізання: до 1 майже як є, далі стеля. Крутіше за лампу, м'якше за сходинку. */
const clip = (x) => {
  const v = x * x * x * x;
  return x / Math.sqrt(Math.sqrt(1 + v));
};

const TYPES = {
  // Легкий хрип із серединою: чистий звук лишається під спотвореним.
  over: { gain: [6, 40], low: 620, tone: [900, 6500], bias: 0.18, dry: 0.7 },
  // Щільний і різкий.
  dist: { gain: [18, 54], low: 130, tone: [1100, 7500], bias: 0.05, dry: 0 },
  // Кошлатий фаз: майже прямокутна хвиля.
  fuzz: { gain: [30, 64], low: 60, tone: [800, 5500], bias: 0.3, dry: 0 },
};
export const DRIVE_TYPES = Object.keys(TYPES);

export class Drive {
  constructor(rate) {
    this.rate = rate;
    this.wet = new Smooth(0, rate);
    this.gain = new Smooth(1, rate);
    this.out = new Smooth(1, rate);
    this.low = new OnePole(620, rate);
    this.block = new OnePole(20, rate); // прибирає постійний зсув після несиметричного обрізання
    this.tone = new Biquad('lowpass', 3000, 0.6, 0, rate);
    this.scoop = new Biquad('peak', 900, 0.7, 0, rate);
    this.type = 'over';
  }

  /** type, gain, tone, level: 0…100, level 50 — без зміни гучності */
  set({ on, type, gain, tone, level }) {
    const t = TYPES[type] ?? TYPES.over;
    this.type = type;
    this.t = t;
    this.wet.goal = on ? 1 : 0;
    const boost = dbToGain(mix(...t.gain, gain));
    this.gain.goal = boost;
    const passed = TYPICAL * (260 / Math.hypot(260, t.low)); // скільки звичайної ноти пройде повз зріз низів
    this.out.goal = (TYPICAL / Math.hypot(clip(passed * boost), t.dry * TYPICAL)) * dbToGain((level - 50) * 0.32 + 1.5);
    this.low.set(t.low, this.rate);
    this.tone.set('lowpass', between(...t.tone, tone), 0.6, 0, this.rate);
    this.scoop.set('peak', 900, 0.7, type === 'fuzz' ? -7 : type === 'dist' ? -2 : 0, this.rate);
  }

  jump() {
    this.wet.jump();
    this.gain.jump();
    this.out.jump();
  }

  get idle() {
    return this.wet.goal === 0 && this.wet.value < 1e-4;
  }

  process(buffer, n) {
    if (this.idle) return;
    const { bias, dry } = this.t;
    const shift = clip(bias);
    for (let i = 0; i < n; i++) {
      const x = buffer[i];
      let y = clip(this.low.high(x) * this.gain.next() + bias) - shift;
      y = this.block.high(y) + x * dry;
      y = this.scoop.run(this.tone.run(y)) * this.out.next();
      buffer[i] = x + (y - x) * this.wet.next();
    }
  }
}
