// Октава: до гітари додає її ж на октаву нижче (бас) і на октаву вище (орган, дванадцять струн).

import { OnePole, Smooth } from './filters.js';
import { Shifter } from './pitch.js';

export class Octave {
  constructor(rate) {
    this.wet = new Smooth(0, rate, 20);
    this.levels = { down: new Smooth(0, rate, 20), up: new Smooth(0, rate, 20), dry: new Smooth(1, rate, 20) };
    this.low = new Shifter(rate, 0.5);
    this.high = new Shifter(rate, 2);
    this.round = new OnePole(1400, rate); // низ без деренчання
    this.soft = new OnePole(4200, rate); // угорі не має свистіти
    this.idle = true;
  }

  /** down, up і dry (сама гітара), 0…100 */
  set({ on, down, up, dry }) {
    this.wet.goal = on ? 1 : 0;
    this.levels.down.goal = (down / 100) * 1.5;
    this.levels.up.goal = (up / 100) * 1.1;
    this.levels.dry.goal = dry / 100;
  }

  jump() {
    this.wet.jump();
    for (const s of Object.values(this.levels)) s.jump();
  }

  process(x, n) {
    if (this.wet.goal === 0 && this.wet.value < 1e-4) {
      if (!this.idle) (this.low.reset(), this.high.reset());
      this.idle = true;
      return;
    }
    this.idle = false;
    const { down, up, dry } = this.levels;
    for (let i = 0; i < n; i++) {
      const wet = this.wet.next();
      const low = this.round.low(this.low.run(x[i])) * down.next();
      const high = this.high.run(this.soft.low(x[i])) * up.next();
      x[i] += (x[i] * dry.next() + low + high - x[i]) * wet;
    }
  }
}
