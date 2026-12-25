// Луна (повтори) і зала (відлуння приміщення), зокрема космічна: з хором на октаву вище.

import { DelayLine, mix, OnePole, Smooth } from './filters.js';
import { Shifter } from './pitch.js';
import { Spring } from './spring.js';

export const DELAY_TYPES = ['straight', 'pingpong', 'tape', 'reverse'];
export const REVERB_TYPES = ['hall', 'spring', 'cosmos'];
const LONGEST = 1200; // мс, найдовша пауза луни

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
    this.type = 'straight';
    this.past = new DelayLine((rate * LONGEST * 2) / 1000 + 8); // звідси грають задом наперед
    this.voices = [{ at: 0, n: 1 }, { at: 0, n: 0 }];
    this.wow = 0;
    this.quiet = true;
  }

  /** time у мс, repeats і mix 0…100 */
  set({ on, type, time, repeats, mix: amount }) {
    this.send.goal = on ? 1 : 0; // вимкнули — нових повторів немає, старі дозвучать
    this.level.goal = (amount / 100) * 0.95;
    this.again.goal = (repeats / 100) * 0.92;
    this.time.goal = Math.min(LONGEST, Math.max(20, time)) * (this.rate / 1000);
    const next = DELAY_TYPES.includes(type) ? type : 'straight';
    if (next === this.type) return;
    this.type = next;
    this.dark.forEach((f) => f.set(next === 'tape' ? 2300 : 3200, this.rate)); // стрічка щоразу глухіша
    this.#clear(); // хвіст іншої луни тут прозвучав би невлад
  }

  jump() {
    for (const s of [this.send, this.level, this.again, this.time]) s.jump();
  }

  #clear() {
    for (const line of [...this.lines, this.past]) line.reset();
    this.voices = [{ at: 0, n: 1 }, { at: 0, n: 0 }];
  }

  process(left, right, n) {
    if (this.quiet && this.send.goal === 0) return;
    const peak = this.type === 'reverse' ? this.#backwards(left, right, n) : this.#forwards(left, right, n);
    if (peak < 1e-5) this.silent = (this.silent ?? 0) + n;
    else this.silent = 0;
    this.quiet = this.send.goal === 0 && this.silent > this.rate * 1.3;
  }

  /** Два шматки звуку навперемін грають задом наперед: поки один стихає, другий наростає. */
  #backwards(left, right, n) {
    const { past, voices: [a, b] } = this;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const send = this.send.next();
      const time = this.time.next();
      const again = this.again.next();
      const level = this.level.next() * 1.5;
      if (a.at >= a.n) (a.at = 0), (a.n = Math.round(time));
      // Другий починає посередині першого. Паузу щойно змінили — підлаштовує довжину, щоб знову потрапляти.
      if (b.at >= b.n && a.at >= a.n / 2) (b.at = 0), (b.n = Math.max(a.n >> 2, Math.round(1.5 * a.n - a.at)));
      const part = (v) => (v.at < v.n ? past.read(2 * v.at) * Math.sin((Math.PI * v.at) / v.n) ** 2 : 0);
      const [x, y] = [part(a), part(b)];
      a.at++;
      b.at++;
      past.write((left[i] + right[i]) * 0.5 * send + this.dark[0].low(x + y) * again * 0.8);
      left[i] += (x + 0.45 * y) * level;
      right[i] += (0.45 * x + y) * level;
      peak = Math.max(peak, Math.abs(x), Math.abs(y), send);
    }
    return peak;
  }

  #forwards(left, right, n) {
    const { type } = this;
    const [a, b] = this.lines;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const send = this.send.next();
      let time = this.time.next();
      const again = this.again.next();
      const level = this.level.next();
      if (type === 'tape') {
        // Стрічка тягнеться нерівно: висота повторів трохи пливе.
        this.wow += (2 * Math.PI * 0.9) / this.rate;
        time += this.rate * (0.0007 * Math.sin(this.wow) + 0.00005 * Math.sin(this.wow * 7.3));
      }
      const outA = this.thin[0].high(this.dark[0].low(a.read(time)));
      const outB = this.thin[1].high(this.dark[1].low(b.read(time)));
      if (type === 'tape') {
        // …і насичується: гучне заокруглюється, а не ріже.
        a.write(Math.tanh(1.6 * (left[i] * send + outA * again)) / 1.6);
        b.write(Math.tanh(1.6 * (right[i] * send + outB * again)) / 1.6);
      } else if (type === 'pingpong') {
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
    return peak;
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
    this.type = 'hall';
    this.springs = [new Spring(rate, 33), new Spring(rate, 38.7)];
    this.choir = new Shifter(rate, 2);
    this.soft = [new OnePole(4800, rate), new OnePole(5200, rate)];
    this.deep = [new OnePole(260, rate), new OnePole(260, rate)];
    this.glow = new Smooth(0, rate, 60);
  }

  /** size — від кімнати до собору, mix — скільки, 0…100 */
  set({ on, type, size, mix: amount }) {
    const next = REVERB_TYPES.includes(type) ? type : 'hall';
    if (next !== this.type) (this.type = next), this.#clear();
    this.send.goal = on ? 1 : 0;
    const s = size / 100;
    const seconds = this.type === 'cosmos' ? 1.6 * 4.5 ** s : this.type === 'spring' ? 0.8 * 4 ** s : 0.35 * 20 ** s; // зала — 0,35…7 с
    const scale = mix(0.55, 1.75, size);
    this.preAt = mix(0.004, 0.035, size) * this.rate;
    LENGTHS.forEach((ms, i) => {
      this.goalAt[i] = (ms * scale * this.rate) / 1000;
      this.feed[i] = 10 ** ((-3 * ms * scale) / 1000 / seconds);
      this.damp[i].set(mix(6200, 3800, size), this.rate);
    });
    // Довгий хвіст накопичує більше звуку, тому вирівнюємо.
    const even = 1 / Math.sqrt(0.6 + seconds * 0.55);
    this.level.goal = (amount / 100) * even * (this.type === 'spring' ? 1.9 : 1.15);
    this.glow.goal = this.type === 'cosmos' ? 6 * even * even : 0;
    this.springs.forEach((spring) => spring.set(seconds, mix(0.8, 1.5, size)));
  }

  #clear() {
    for (const line of [...this.lines, this.pre, ...this.diffuse.map((d) => d.line)]) line.reset();
    for (const spring of this.springs) spring.reset();
    this.choir.reset();
    this.glow.jump(0);
  }

  jump() {
    this.send.jump();
    this.level.jump();
    this.glow.jump();
    this.at = [...this.goalAt];
  }

  process(left, right, n) {
    if (this.quiet && this.send.goal === 0) return;
    const peak = this.type === 'spring' ? this.#bounce(left, right, n) : this.#ring(left, right, n);
    if (peak < 1e-5) this.silent = (this.silent ?? 0) + n;
    else this.silent = 0;
    this.quiet = this.send.goal === 0 && this.silent > this.rate * 0.3;
  }

  /** Пружина: у кожного вуха своя. */
  #bounce(left, right, n) {
    const [a, b] = this.springs;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const send = this.send.next();
      const level = this.level.next();
      const x = (left[i] + right[i]) * 0.5 * send;
      const l = a.run(x);
      const r = b.run(x);
      left[i] += (l + 0.3 * r) * level;
      right[i] += (r + 0.3 * l) * level;
      peak = Math.max(peak, Math.abs(l), Math.abs(r), send);
    }
    return peak;
  }

  #ring(left, right, n) {
    const { lines, damp, feed, out, at } = this;
    const cosmos = this.type === 'cosmos';
    for (let k = 0; k < 8; k++) at[k] += (this.goalAt[k] - at[k]) * 0.05;
    this.phase += (2 * Math.PI * 0.6 * n) / this.rate;
    let peak = 0;
    const sway = Math.sin(this.phase) * 0.00012 * this.rate;
    const before = this.sway ?? sway;
    for (let i = 0; i < n; i++) {
      const send = this.send.next();
      this.pre.write((left[i] + right[i]) * 0.5 * send);
      let x = this.cut.high(this.pre.read(this.preAt));
      if (cosmos) {
        // Відлуння повертається в залу на октаву вищим, і так знову й знову: звідси хор серед зірок.
        // Найнижчого зсувач підняти не може, тож воно ходило б по колу й розганялося: зрізаємо.
        const sky = this.deep[1].high(this.deep[0].high(this.choir.run(this.soft[0].low(0.35 * (out[0] + out[3] - out[5] - out[6])))));
        x += Math.tanh(this.soft[1].low(sky) * this.glow.next());
      }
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
    return peak;
  }
}
