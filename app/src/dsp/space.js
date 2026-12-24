// Луна (повтори) і зала (відлуння приміщення).

import { DelayLine, mix, OnePole, Smooth } from './filters.js';

export const DELAY_TYPES = ['straight', 'pingpong'];

export class Delay {
  constructor(rate) {
    this.rate = rate;
    this.lines = [new DelayLine(rate * 1.25), new DelayLine(rate * 1.25)];
    this.dark = [new OnePole(3200, rate), new OnePole(3200, rate)];
    this.thin = [new OnePole(140, rate), new OnePole(140, rate)];
    this.send = new Smooth(0, rate);
    this.level = new Smooth(0, rate);
    this.again = new Smooth(0.3, rate);
    this.time = new Smooth(0.35 * rate, rate, 90);
    this.cross = false;
    this.quiet = true;
  }

  /** time у мс, repeats і mix 0…100 */
  set({ on, type, time, repeats, mix: amount }) {
    this.send.goal = on ? 1 : 0; // вимкнули — нових повторів немає, старі дозвучать
    this.level.goal = (amount / 100) * 0.95;
    this.again.goal = (repeats / 100) * 0.92;
    this.time.goal = Math.min(1200, Math.max(20, time)) * (this.rate / 1000);
    this.cross = type === 'pingpong';
  }

  jump() {
    for (const s of [this.send, this.level, this.again, this.time]) s.jump();
  }

  process(left, right, n) {
    if (this.quiet && this.send.goal === 0) return;
    const [a, b] = this.lines;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const send = this.send.next();
      const time = this.time.next();
      const again = this.again.next();
      const level = this.level.next();
      const outA = this.thin[0].high(this.dark[0].low(a.read(time)));
      const outB = this.thin[1].high(this.dark[1].low(b.read(time)));
      if (this.cross) {
        // Повтори стрибають: ліво, право, ліво…
        a.write((left[i] + right[i]) * 0.5 * send + outB * again);
        b.write(outA * again);
      } else {
        a.write(left[i] * send + outA * again);
        b.write(right[i] * send + outB * again);
      }
      left[i] += outA * level;
      right[i] += outB * level;
      peak = Math.max(peak, Math.abs(outA), Math.abs(outB), send);
    }
    if (peak < 1e-5) this.silent = (this.silent ?? 0) + n;
    else this.silent = 0;
    this.quiet = this.send.goal === 0 && this.silent > this.rate * 1.3;
  }
}

const LENGTHS = [31.1, 37.3, 41.9, 46.7, 53.3, 59.9, 67.1, 73.7]; // мс, без спільних дільників: інакше дзвенить
const DIFFUSE = [4.7, 3.6, 12.7, 9.3];

export class Reverb {
  constructor(rate) {
    this.rate = rate;
    this.lines = LENGTHS.map((ms) => new DelayLine((ms * 1.8 * rate) / 1000 + 40));
    this.damp = LENGTHS.map(() => new OnePole(5000, rate));
    this.feed = new Float64Array(8);
    this.at = LENGTHS.map((ms) => (ms * rate) / 1000);
    this.goalAt = [...this.at];
    this.diffuse = DIFFUSE.map((ms) => ({ line: new DelayLine((ms * rate) / 1000 + 4), at: Math.round((ms * rate) / 1000) }));
    this.pre = new DelayLine(rate * 0.06);
    this.preAt = 0.01 * rate;
    this.cut = new OnePole(180, rate);
    this.send = new Smooth(0, rate);
    this.level = new Smooth(0, rate);
    this.out = new Float64Array(8);
    this.phase = 0;
    this.quiet = true;
  }

  /** size — від кімнати до собору, mix — скільки, 0…100 */
  set({ on, size, mix: amount }) {
    this.send.goal = on ? 1 : 0;
    const s = size / 100;
    const seconds = 0.35 * 20 ** s; // 0,35…7 с
    const scale = mix(0.55, 1.75, size);
    this.preAt = mix(0.004, 0.035, size) * this.rate;
    LENGTHS.forEach((ms, i) => {
      this.goalAt[i] = (ms * scale * this.rate) / 1000;
      this.feed[i] = 10 ** ((-3 * ms * scale) / 1000 / seconds);
      this.damp[i].set(mix(6200, 3800, size), this.rate);
    });
    // Довгий хвіст накопичує більше звуку, тому вирівнюємо.
    this.level.goal = ((amount / 100) * 1.15) / Math.sqrt(0.6 + seconds * 0.55);
  }

  jump() {
    this.send.jump();
    this.level.jump();
    this.at = [...this.goalAt];
  }

  process(left, right, n) {
    if (this.quiet && this.send.goal === 0) return;
    const { lines, damp, feed, out, at } = this;
    for (let k = 0; k < 8; k++) at[k] += (this.goalAt[k] - at[k]) * 0.05;
    this.phase += (2 * Math.PI * 0.6 * n) / this.rate;
    let peak = 0;
    const sway = Math.sin(this.phase) * 0.00012 * this.rate;
    const before = this.sway ?? sway;
    for (let i = 0; i < n; i++) {
      const send = this.send.next();
      this.pre.write((left[i] + right[i]) * 0.5 * send);
      let x = this.cut.high(this.pre.read(this.preAt));
      for (let k = 0; k < 4; k++) {
        const { line, at: size } = this.diffuse[k];
        const old = line.read(size - 1);
        const v = x - 0.62 * old;
        line.write(v);
        x = old + 0.62 * v;
      }
      // Вісім ліній перемішуються через дзеркало Хаусхолдера: енергія не зникає й не росте сама.
      const wave = before + ((sway - before) * i) / n;
      let sum = 0;
      for (let k = 0; k < 8; k++) {
        const v = damp[k].low(lines[k].read(at[k] + (k === 2 ? wave : k === 5 ? -wave : 0))) * feed[k];
        out[k] = v;
        sum += v;
      }
      sum *= 0.25;
      for (let k = 0; k < 8; k++) lines[k].write(out[k] - sum + x * 0.35);
      const level = this.level.next();
      const l = out[0] - out[2] + out[4] - out[6] + 0.5 * (out[1] + out[3]);
      const r = out[1] - out[3] + out[5] - out[7] + 0.5 * (out[0] + out[2]);
      left[i] += l * level;
      right[i] += r * level;
      peak = Math.max(peak, Math.abs(l), Math.abs(r), send);
    }
    this.sway = sway;
    if (peak < 1e-5) this.silent = (this.silent ?? 0) + n;
    else this.silent = 0;
    this.quiet = this.send.goal === 0 && this.silent > this.rate * 0.3;
  }
}
