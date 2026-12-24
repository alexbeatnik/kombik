// Динамік у коробці. Без нього електрогітара звучить тонко й колюче: динамік зрізає верхи й додає «тіла».

import { Biquad, DelayLine, Smooth } from './filters.js';

/** filters — [тип, частота, добротність, дБ]; echoes — [мс, частка]: відбиття всередині коробки; level — вирівняти гучність. */
const CABS = {
  open: {
    level: 1.1,
    filters: [['highpass', 78, 0.8], ['peak', 115, 1.1, 3], ['peak', 420, 0.9, -4], ['peak', 2300, 1.1, 5], ['peak', 3700, 2.2, 3], ['lowpass', 5200, 0.8], ['lowpass', 6200, 0.7]],
    echoes: [[0.42, 0.16], [1.3, -0.1]],
  },
  twin: {
    level: 1.05,
    filters: [['highpass', 72, 0.75], ['peak', 130, 1, 2.5], ['peak', 520, 0.8, -3], ['peak', 2900, 0.9, 4.5], ['peak', 4500, 2, 3], ['lowpass', 6200, 0.8], ['lowpass', 7600, 0.7]],
    echoes: [[0.31, 0.14], [0.9, -0.1]],
  },
  stack: {
    level: 1,
    filters: [['highpass', 74, 1.1], ['peak', 122, 1.2, 4], ['peak', 380, 1, -3], ['peak', 2500, 1.1, 5], ['peak', 3400, 4, -3], ['peak', 4100, 2.6, 3], ['lowpass', 4900, 0.85], ['lowpass', 5600, 0.7]],
    echoes: [[0.55, 0.18], [1.6, -0.12]],
  },
  radio: {
    level: 0.9,
    filters: [['highpass', 420, 0.9], ['highpass', 380, 0.7], ['peak', 1300, 1.4, 8], ['lowpass', 2900, 1], ['lowpass', 3400, 0.8]],
    echoes: [[0.2, 0.3], [0.45, -0.25]],
  },
  none: { level: 0.8, filters: [], echoes: [] },
};
export const CAB_TYPES = Object.keys(CABS);

export class Cabinet {
  constructor(rate) {
    this.rate = rate;
    this.line = new DelayLine(Math.ceil(rate * 0.003));
    this.filters = [];
    this.echoes = [];
    this.level = new Smooth(1, rate);
  }

  set({ type }) {
    if (type === this.type) return;
    this.type = type;
    const cab = CABS[type] ?? CABS.open;
    this.filters = cab.filters.map(([kind, freq, q, gain = 0]) => new Biquad(kind, freq, q, gain, this.rate));
    this.echoes = cab.echoes.map(([ms, part]) => ({ at: (ms / 1000) * this.rate, part }));
    this.level.goal = cab.level;
  }

  jump() {
    this.level.jump();
  }

  process(buffer, n) {
    const { filters, echoes, line } = this;
    for (let i = 0; i < n; i++) {
      let x = buffer[i];
      for (let f = 0; f < filters.length; f++) x = filters[f].run(x);
      line.write(x);
      for (let e = 0; e < echoes.length; e++) x += line.read(echoes[e].at) * echoes[e].part;
      buffer[i] = x * this.level.next();
    }
  }
}
