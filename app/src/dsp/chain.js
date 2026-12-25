// Увесь шлях гітари: шумодав → компресор → вау → октава → перевантаження → підсилювач → динамік →
// еквалайзер → дивина → рухомі ефекти → луна → зала → обмежувач. Чистий код: працює і в апці, і в тестах.

import { Amp } from './amp.js';
import { Cabinet } from './cabinet.js';
import { Compressor } from './compressor.js';
import { Drive } from './drive.js';
import { Eq } from './eq.js';
import { dbToGain, OnePole, Smooth } from './filters.js';
import { Gate } from './gate.js';
import { Limiter } from './guard.js';
import { Modulation } from './modulation.js';
import { Octave } from './octave.js';
import { Odd } from './odd.js';
import { Oversampler, TIMES } from './oversample.js';
import { Delay, Reverb } from './space.js';
import { Wah } from './wah.js';

export const BLOCK = 128;
/** Перемикачі, які не можна змінити плавно: на мить притишуємо звук, щоб не клацнуло. */
const SWITCHES = [['amp', 'model'], ['cab', 'type'], ['drive', 'type'], ['odd', 'type'], ['mod', 'type'], ['delay', 'type'], ['reverb', 'type']];

export class Chain {
  constructor(rate) {
    this.rate = rate;
    this.rumble = new OnePole(32, rate);
    this.gate = new Gate(rate);
    this.comp = new Compressor(rate);
    this.wah = new Wah(rate);
    this.octave = new Octave(rate);
    this.drive = new Drive(rate * TIMES);
    this.amp = new Amp(rate * TIMES);
    this.over = new Oversampler(BLOCK);
    this.cab = new Cabinet(rate);
    this.eq = new Eq(rate);
    this.odd = new Odd(rate);
    this.mod = new Modulation(rate);
    this.delay = new Delay(rate);
    this.reverb = new Reverb(rate);
    this.trim = new Smooth(1, rate, 25);
    this.limiter = new Limiter(rate);
    this.fade = 1;
    this.fadeStep = 1 / (0.012 * rate);
    this.waiting = null;
    this.params = null;
    this.heat = (buffer, n) => {
      this.drive.process(buffer, n);
      this.amp.process(buffer, n);
    };
  }

  /**
   * params — повний набір із params.js. how: 'turn' — крутять ручку, все міняється плавно;
   * 'swap' — інший звук: на мить стихаємо й міняємо все разом; 'now' — одразу, поки нічого не грає.
   */
  set(params, how = 'turn') {
    const swap = how === 'swap' || this.waiting || SWITCHES.some(([block, key]) => this.params?.[block][key] !== params[block][key]);
    if (swap && how !== 'now') {
      this.waiting = params;
      return;
    }
    this.waiting = null;
    this.#apply(params);
    if (how === 'now') this.#jump();
  }

  #apply(p) {
    this.params = p;
    for (const name of ['gate', 'comp', 'wah', 'octave', 'drive', 'amp', 'cab', 'eq', 'odd', 'mod', 'delay', 'reverb']) this[name].set(p[name]);
    this.trim.goal = dbToGain(p.trim ?? 0);
  }

  #jump() {
    for (const block of [this.comp, this.wah, this.octave, this.drive, this.amp, this.cab, this.eq, this.odd, this.mod, this.delay, this.reverb, this.trim]) block.jump();
  }

  /** input — моно на місці (зіпсується), left і right — вихід, n ≤ 128. demo — приклад замість гітари, повз шумодав. */
  process(input, left, right, n, demo = null) {
    for (let i = 0; i < n; i++) input[i] = this.rumble.high(input[i]);
    this.gate.process(input, n);
    if (demo) for (let i = 0; i < n; i++) input[i] += demo[i];
    // Дуже тихий доданок: без нього процесор гальмує на майже нульових числах у хвостах відлуння.
    for (let i = 0; i < n; i++) input[i] += 1e-15;
    this.comp.process(input, n);
    this.wah.process(input, n);
    this.octave.process(input, n);
    this.over.process(input, n, this.heat);
    this.cab.process(input, n);
    this.eq.process(input, n);
    this.odd.process(input, n);
    left.set(input);
    this.mod.process(left, right, n);
    for (let i = 0; i < n; i++) {
      const gain = this.trim.next();
      left[i] *= gain;
      right[i] *= gain;
    }
    this.delay.process(left, right, n);
    this.reverb.process(left, right, n);
    if (this.waiting || this.fade < 1) this.#dip(left, right, n);
    this.limiter.process(left, right, n);
  }

  /** Стихнути, поміняти звук у тиші й повернутися. */
  #dip(left, right, n) {
    const step = this.waiting ? -this.fadeStep : this.fadeStep;
    for (let i = 0; i < n; i++) {
      this.fade = Math.min(1, Math.max(0, this.fade + step));
      left[i] *= this.fade;
      right[i] *= this.fade;
    }
    if (!this.waiting || this.fade > 0) return;
    this.#apply(this.waiting);
    this.waiting = null;
    this.#jump();
  }
}
