// Пружинна зала, як у старих підсилювачах: високі частоти біжать пружиною повільніше за низькі, звідси «дзень».

import { Biquad, DelayLine, OnePole } from './filters.js';

const STAGES = 60;
const BEND = 0.62;

export class Spring {
  /** ms — скільки звук біжить туди й назад */
  constructor(rate, ms) {
    this.rate = rate;
    this.stretch = Math.max(1, Math.round(rate / 7800));
    this.state = new Float64Array(STAGES * this.stretch);
    this.at = 0;
    this.line = new DelayLine(rate * 0.09);
    this.ms = ms;
    this.cut = [new Biquad('lowpass', 3700, 0.6, 0, rate), new Biquad('lowpass', 3900, 0.9, 0, rate)];
    this.thin = new OnePole(170, rate);
    this.back = 0;
    this.set(1.5, 1);
  }

  /** seconds — скільки дзвенить, scale — довжина пружини */
  set(seconds, scale) {
    this.delay = (this.ms * scale * this.rate) / 1000;
    this.again = -(10 ** ((-3 * this.ms * scale) / 1000 / seconds));
  }

  reset() {
    this.state.fill(0);
    this.line.reset();
    this.back = 0;
  }

  run(x) {
    let v = this.thin.high(x) + this.back * this.again;
    const { state, stretch } = this;
    for (let i = this.at; i < state.length; i += stretch) {
      const old = state[i];
      const w = v - BEND * old;
      state[i] = w;
      v = BEND * w + old;
    }
    if (++this.at === stretch) this.at = 0;
    this.line.write(this.cut[1].run(this.cut[0].run(v)));
    this.back = this.line.read(this.delay);
    return this.back;
  }
}
