// Рухомі ефекти: хорус, фленджер, фейзер, тремоло. Тут звук уперше стає стерео.

import { between, DelayLine, Smooth } from './filters.js';

const TAU = 2 * Math.PI;
export const MOD_TYPES = ['chorus', 'flanger', 'phaser', 'tremolo'];
const RATES = { chorus: [0.15, 4], flanger: [0.05, 2], phaser: [0.08, 5], tremolo: [1.5, 11] };

class Phaser {
  constructor() {
    this.x = new Float64Array(6);
    this.y = new Float64Array(6);
    this.last = 0;
  }

  run(input, a, feedback) {
    const { x, y } = this;
    let v = input + this.last * feedback;
    for (let i = 0; i < 6; i++) {
      const out = a * (v - y[i]) + x[i];
      x[i] = v;
      y[i] = out;
      v = out;
    }
    this.last = v;
    return v;
  }
}

export class Modulation {
  constructor(rate) {
    this.rate = rate;
    this.wet = new Smooth(0, rate, 20);
    this.depth = new Smooth(0.5, rate, 40);
    this.step = new Smooth(0, rate, 40);
    this.line = new DelayLine(Math.ceil(rate * 0.03));
    this.phasers = [new Phaser(), new Phaser()];
    this.phase = 0;
    this.back = 0;
    this.type = 'chorus';
  }

  /** type, rate — швидкість, depth — глибина, 0…100 */
  set({ on, type, rate, depth }) {
    this.type = MOD_TYPES.includes(type) ? type : 'chorus';
    this.wet.goal = on ? 1 : 0;
    this.depth.goal = depth / 100;
    this.step.goal = (TAU * between(...RATES[this.type], rate)) / this.rate;
  }

  jump() {
    this.wet.jump();
    this.depth.jump();
    this.step.jump();
  }

  /** left — вхід і вихід, right — лише вихід. */
  process(left, right, n) {
    if (this.wet.goal === 0 && this.wet.value < 1e-4) {
      for (let i = 0; i < n; i++) right[i] = left[i];
      return;
    }
    const { type, rate, line } = this;
    const ms = rate / 1000;
    for (let i = 0; i < n; i++) {
      const x = left[i];
      const wet = this.wet.next();
      const depth = this.depth.next();
      this.phase += this.step.next();
      if (this.phase > TAU) this.phase -= TAU;
      const a = Math.sin(this.phase);
      const b = Math.sin(this.phase + 1.9); // друге вухо коливається трохи інакше: звідти ширина
      let l;
      let r;
      if (type === 'chorus') {
        line.write(x);
        l = 0.8 * x + 0.6 * line.read((9 + 3.2 * depth * a) * ms);
        r = 0.8 * x + 0.6 * line.read((11.5 + 3.2 * depth * b) * ms);
      } else if (type === 'flanger') {
        line.write(x + this.back * 0.62 * depth);
        const y = line.read((1.1 + 2.6 * (0.5 + 0.5 * a * depth)) * ms);
        this.back = y;
        l = 0.75 * x + 0.65 * y;
        r = 0.75 * x + 0.65 * line.read((1.1 + 2.6 * (0.5 + 0.5 * b * depth)) * ms);
      } else if (type === 'phaser') {
        const sweep = (s) => {
          const t = Math.tan((Math.PI * 260 * 9 ** (0.5 + 0.5 * s * (0.35 + 0.65 * depth))) / rate);
          return (t - 1) / (t + 1);
        };
        l = 0.7 * (x + this.phasers[0].run(x, sweep(a), 0.35 * depth));
        r = 0.7 * (x + this.phasers[1].run(x, sweep(a * 0.92 + 0.08 * b), 0.35 * depth));
      } else {
        const g = 1 - depth * 0.9 * (0.5 + 0.5 * a);
        l = x * g * (1 + 0.35 * depth);
        r = l;
      }
      left[i] = x + (l - x) * wet;
      right[i] = x + (r - x) * wet;
    }
  }
}
