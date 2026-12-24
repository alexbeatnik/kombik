// Ламповий підсилювач: кілька каскадів підряд, ручки тембру й кінцевий каскад.
// Кожен каскад трохи підсилює, м'яко обрізає й підрізає низи, як це роблять справжні лампи.

import { Biquad, dbToGain, mix, OnePole, Smooth } from './filters.js';

const TYPICAL = 0.22;

/**
 * gain — межі підсилення, дБ; tight — скільки низів прибрати до ламп (більше — чіткіший важкий риф);
 * bright — [частота, дБ] додаткового блиску; stages — зріз низів і верхів та несиметрія кожного каскаду;
 * bass, mid, treble — [частота, зсув у дБ]: характер, коли ручки посередині; power — як сильно давить кінцевий каскад.
 */
const MODELS = {
  clean: {
    gain: [-2, 22], tight: 40, bright: [2600, 3], power: 0.7,
    stages: [{ low: 20, high: 16000, bias: 0.12 }, { low: 30, high: 14000, bias: 0.05 }],
    bass: [110, 2], mid: [480, -4], treble: [3000, 2],
  },
  tweed: {
    gain: [4, 38], tight: 60, bright: [1800, 2], power: 1.1,
    stages: [{ low: 30, high: 12000, bias: 0.25 }, { low: 40, high: 9000, bias: 0.15 }],
    bass: [120, 1], mid: [650, 1], treble: [2600, 0],
  },
  british: {
    gain: [12, 52], tight: 110, bright: [1500, 5], power: 1.3,
    stages: [{ low: 60, high: 12000, bias: 0.2 }, { low: 80, high: 9000, bias: -0.15 }, { low: 60, high: 9000, bias: 0.1 }],
    bass: [120, 1], mid: [750, 3], treble: [2800, 1],
  },
  lead: {
    gain: [24, 64], tight: 140, bright: [1300, 4], power: 1.2,
    stages: [{ low: 90, high: 9000, bias: 0.2 }, { low: 110, high: 7000, bias: -0.2 }, { low: 80, high: 7000, bias: 0.1 }],
    bass: [130, 1], mid: [900, 3], treble: [2600, 0],
  },
  metal: {
    gain: [32, 74], tight: 210, bright: [1700, 5], power: 0.9,
    stages: [{ low: 120, high: 9000, bias: 0.15 }, { low: 140, high: 7500, bias: -0.1 }, { low: 90, high: 7000, bias: 0.05 }],
    bass: [105, 4], mid: [520, -4], treble: [3200, 3],
  },
};
export const AMP_MODELS = Object.keys(MODELS);

export class Amp {
  constructor(rate) {
    this.rate = rate;
    this.tight = new OnePole(60, rate);
    this.bright = new Biquad('high', 2000, 0.7, 0, rate);
    this.stages = [0, 1, 2].map(() => ({ low: new OnePole(50, rate), high: new OnePole(9000, rate), bias: 0, shift: 0 }));
    this.gain = new Smooth(1, rate, 20);
    this.out = new Smooth(1, rate, 20);
    this.bass = new Biquad('low', 110, 0.7, 0, rate);
    this.mid = new Biquad('peak', 600, 0.7, 0, rate);
    this.treble = new Biquad('high', 3000, 0.7, 0, rate);
    this.presence = new Biquad('peak', 4200, 0.8, 0, rate);
    this.count = 2;
    this.power = 1;
  }

  /** model, gain, bass, mid, treble, presence, level: 0…100, тембри на 50 — посередині */
  set({ model, gain, bass, mid, treble, presence, level }) {
    const m = MODELS[model] ?? MODELS.clean;
    const { rate } = this;
    this.count = m.stages.length;
    this.power = m.power;
    this.tight.set(m.tight, rate);
    this.bright.set('high', m.bright[0], 0.7, m.bright[1], rate);
    m.stages.forEach((s, i) => {
      const stage = this.stages[i];
      stage.low.set(s.low, rate);
      stage.high.set(s.high, rate);
      stage.bias = s.bias;
      stage.shift = Math.tanh(s.bias);
    });
    // Підсилення порівну між каскадами: так звук стискається поступово, а не об одну стіну.
    const each = dbToGain(mix(...m.gain, gain) / this.count);
    this.gain.goal = each;
    const knob = (value, range) => ((value - 50) / 50) * range;
    this.bass.set('low', m.bass[0], 0.7, m.bass[1] + knob(bass, 12), rate);
    this.mid.set('peak', m.mid[0], 0.6, m.mid[1] + knob(mid, 11), rate);
    this.treble.set('high', m.treble[0], 0.7, m.treble[1] + knob(treble, 12), rate);
    this.presence.set('peak', 4200, 0.8, knob(presence, 8), rate);
    // Більше перевантаження — гучніше й щільніше, тому вирівнюємо гучність під звичайний удар.
    let size = TYPICAL;
    for (let i = 0; i < this.count; i++) size = Math.tanh(size * each);
    const squash = 1 - 0.35 * Math.min(1, size);
    this.out.goal = (TYPICAL / size) * squash * dbToGain((level - 50) * 0.28);
  }

  jump() {
    this.gain.jump();
    this.out.jump();
  }

  process(buffer, n) {
    const { stages, count, power } = this;
    for (let i = 0; i < n; i++) {
      const gain = this.gain.next();
      let x = this.bright.run(this.tight.high(buffer[i]));
      for (let s = 0; s < count; s++) {
        const stage = stages[s];
        x = Math.tanh(x * gain + stage.bias) - stage.shift;
        x = stage.high.low(stage.low.high(x));
      }
      x = this.treble.run(this.mid.run(this.bass.run(x))) * this.out.next();
      // Кінцевий каскад: лише піки трохи підминає.
      x = Math.tanh(x * power) / power;
      buffer[i] = this.presence.run(x);
    }
  }
}
