// Драм-машина: розставляє удари за малюнком точно до семпла. Працює і в звуковому потоці, і під час зведення трека.

import { Smooth } from './filters.js';

const FORCE = { X: 1, x: 0.68, o: 0.3 };
const LOUD = 0.42; // щоб барабани лягли під гітару, а не перекрили її
const MOST = 24; // ударів одночасно

export class Drums {
  constructor(rate) {
    this.rate = rate;
    this.kit = null;
    this.plan = null;
    this.level = new Smooth(1, rate, 20);
    this.running = false;
    this.voices = [];
    this.frame = 0;
    this.step = null; // остання зіграна клітинка: { bar, step, count }
  }

  setKit(kit) {
    this.kit = kit;
  }

  /**
   * plan: { steps, beats, bpm, swing, rows, fill, every, gain }. fill — рядки перебивки, every — раз на скільки тактів
   * вона буває (0 — ніколи). Темп можна міняти під час гри: наступні удари просто підуть частіше чи рідше.
   */
  set(plan) {
    const stepFrames = (plan.beats * 60 * this.rate) / plan.bpm / plan.steps;
    if (this.running && stepFrames !== this.stepFrames) {
      // Інша кількість клітинок у такті — починаємо такт спочатку, інакше лишаємось на тому самому місці.
      const at = this.#at(this.frame);
      this.anchor = { frame: this.frame, at: plan.steps === this.plan.steps ? at : Math.ceil(at / this.plan.steps) * plan.steps };
      if (plan.steps !== this.plan.steps) this.first = this.anchor.at;
    }
    this.plan = plan;
    this.stepFrames = stepFrames;
    this.level.goal = plan.gain;
  }

  /**
   * frame — коли звучить «раз» такту bar. count — перед ним такт відліку паличками.
   * last — такт, на початку якого барабани ставлять крапку (бочка з крешем) і стихають.
   */
  start({ frame, bar = 0, count = false, last = Infinity }) {
    const { steps } = this.plan;
    this.anchor = { frame, at: bar * steps };
    this.music = bar * steps;
    this.first = this.music - (count ? steps : 0);
    this.last = last;
    this.running = true;
    this.level.jump();
  }

  stop() {
    this.running = false;
  }

  /** Інший кінець посеред гри: такт, на початку якого поставити крапку. */
  finish(last) {
    this.last = last;
  }

  /** Замовкнути зовсім, без хвостів. */
  hush() {
    this.running = false;
    for (const v of this.voices) v.fade = v.fade || 1;
  }

  #at(frame) {
    return this.anchor.at + (frame - this.anchor.frame) / this.stepFrames;
  }

  /** Додає барабани до left і right. frame — номер першого семпла блоку. */
  process(left, right, n, frame) {
    this.frame = frame + n;
    if (this.running && this.kit) this.#schedule(frame, n);
    if (!this.voices.length) return void this.level.jump();
    this.levels ??= new Float32Array(128);
    for (let i = 0; i < n; i++) this.levels[i] = this.level.next() * LOUD;
    const release = 1 / (0.006 * this.rate);
    for (const v of this.voices) {
      const { left: a, right: b } = v.sound;
      for (let i = v.wait; i < n && v.at < a.length; i++, v.at++) {
        const g = v.gain * v.fade * (v.count ? LOUD : this.levels[i]);
        left[i] += a[v.at] * g;
        right[i] += b[v.at] * g;
        if (v.fade < 1 || v.choke) v.fade = Math.max(0, v.fade - release);
      }
      v.wait = 0;
    }
    this.voices = this.voices.filter((v) => v.at < v.sound.left.length && v.fade > 0);
  }

  #schedule(frame, n) {
    const { steps, beats, swing, rows, fill, every } = this.plan;
    const from = this.#at(frame);
    const to = this.#at(frame + n);
    for (let k = Math.max(this.first, Math.floor(from) - 1); k <= to; k++) {
      const at = k + (k % 2 ? swing : 0);
      if (at < from || at >= to) continue;
      const wait = Math.min(n - 1, Math.round((at - from) * this.stepFrames));
      const bar = Math.floor(k / steps);
      const step = k - bar * steps;
      if (k < this.music) {
        // Відлік: палички на кожну долю, перша трохи гучніша.
        const perBeat = steps / beats;
        if (step % perBeat === 0) {
          this.#hit('stick', step ? 0.8 : 1, wait, true);
          this.step = { bar, step, count: beats - step / perBeat };
        }
        continue;
      }
      if (bar >= this.last) {
        if (fill) (this.#hit('kick', 1, wait), this.#hit('crash', 1, wait));
        this.stop();
        return;
      }
      const filling = fill && every && bar % every === every - 1 && step >= steps - (2 * steps) / beats;
      for (const [drum, row] of Object.entries(filling ? fill : rows)) this.#hit(drum, FORCE[row[step]] ?? 0, wait);
      // Після перебивки нова частина починається з тарілки.
      if (step === 0 && fill && every && bar && bar % every === 0) this.#hit('crash', 0.9, wait);
      this.step = { bar, step, count: 0 };
    }
  }

  #hit(drum, gain, wait, count = false) {
    const sound = this.kit[drum];
    if (!gain || !sound) return;
    // Стулений хет глушить розтулений: це ті самі тарілки.
    if (drum === 'hat' || drum === 'open') for (const v of this.voices) if (v.drum === 'open') v.choke = true;
    if (this.voices.length >= MOST) this.voices.shift();
    this.voices.push({ drum, sound, gain, wait, count, at: 0, fade: 1, choke: false });
  }
}
