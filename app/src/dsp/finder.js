// Висота однієї струни з точністю до сотої півтону. Чистий розрахунок: працює і в апці, і в тестах.

import { Biquad } from './filters.js';

const LOWEST = 52; // Гц: нижче лише гудіння мережі
const WINDOW = 0.09; // секунд, які порівнюємо самі з собою
const REACH = 0.11; // на скільки секунд назад зазираємо: кілька коливань поспіль точніші за одне
const CLEAR = 0.9; // наскільки коливання мають бути схожі: дві струни разом стільки не дають
const PRESENT = 0.03; // найменша частка власного тону струни поруч із найгучнішим обертоном
const QUIET = 0.002; // не гучніше за це буває шум на вході, доки ми його ще не чули
const ABOVE = 3; // у скільки разів струна має бути гучніша за шум
const FORGET = 1.004; // за один шматок: шум міг і погучнішати

export class PitchFinder {
  constructor(rate) {
    // Верхні обертони в справжньої струни трохи фальшиві й на висоту лише заважають.
    this.filters = [new Biquad('highpass', 45, 0.7, 0, rate), new Biquad('lowpass', 500, 0.54, 0, rate), new Biquad('lowpass', 500, 1.31, 0, rate)];
    this.step = Math.max(1, Math.round(rate / 12000));
    this.skip = 0;
    this.rate = rate / this.step;
    this.window = Math.round(WINDOW * this.rate);
    this.past = new Float32Array(this.window + Math.round(REACH * this.rate));
    this.longest = Math.round(this.rate / LOWEST);
    this.likeness = new Float32Array(this.longest + 1);
    this.floor = QUIET;
  }

  /** Черговий шматок голої гітари. Повертає частоту або 0, якщо чіткої ноти немає. */
  hear(x) {
    const fresh = [];
    for (let i = 0; i < x.length; i++) {
      const v = this.filters.reduce((s, f) => f.run(s), x[i]);
      if (this.skip-- > 0) continue;
      this.skip = this.step - 1;
      fresh.push(v);
    }
    const { past } = this;
    past.copyWithin(0, fresh.length);
    past.set(fresh.slice(-past.length), Math.max(0, past.length - fresh.length));

    const level = Math.sqrt(this.#sum(0) / this.window);
    this.floor = Math.min(this.floor * FORGET, level);
    return level > this.floor * ABOVE && level > 1e-4 ? this.#find() : 0;
  }

  /** Сума добутків останнього вікна й того самого вікна, зсунутого на lag у минуле. */
  #sum(lag) {
    const { past, window } = this;
    let sum = 0;
    for (let i = past.length - window; i < past.length; i++) sum += past[i] * past[i - lag];
    return sum;
  }

  /** Наскільки звук схожий сам на себе через lag семплів: 1 — точнісінько. Гучність не важить. */
  #alike(lag) {
    const { past, window } = this;
    let same = 0;
    let all = 0;
    for (let i = past.length - window; i < past.length; i++) {
      const [a, b] = [past[i], past[i - lag]];
      same += a * b;
      all += a * a + b * b;
    }
    return all ? (2 * same) / all : 0;
  }

  #find() {
    const { likeness, longest } = this;
    for (let lag = 1; lag <= longest; lag++) likeness[lag] = this.#alike(lag);
    // Кожен горб схожості — можливий період. Беремо перший із найвищих: далі йдуть уже два, три періоди.
    const tops = [];
    let lag = 1;
    while (lag <= longest && likeness[lag] > 0) lag++;
    for (let top = 0; lag < longest; lag++) {
      if (likeness[lag] > 0 && (!top || likeness[lag] > likeness[top])) top = lag;
      if (top && (likeness[lag] <= 0 || lag === longest - 1)) (tops.push(top), (top = 0));
    }
    const best = tops.reduce((m, t) => Math.max(m, likeness[t]), 0);
    if (best < CLEAR) return 0;
    const first = tops.find((t) => likeness[t] >= best * 0.92);
    if (first >= longest - 2) return 0; // горб обрізано краєм: це не нота, а щось нижче

    let period = this.#summit(first).at;
    for (let n = 2; (period * n + 3) < this.past.length - this.window; n++) {
      const { at, height } = this.#summit(Math.round(period * n));
      if (height < best - 0.05) break;
      period = at / n;
    }
    const freq = this.rate / period;
    return this.#present(freq) ? freq : 0;
  }

  /**
   * Чи є в звуці сама ця нота, а не лише її обертони. Дві струни разом (квінтовий акорд, відкриті Сі й Мі)
   * повторюються так, наче звучить одна, нижча, якої ніхто не торкався. Основного тону товстої струни мікрофон
   * може й не чути, зате в неї є і п'ятий, і сьомий обертон, а у двох струн разом їх обох не буває.
   */
  #present(freq) {
    const [one, two, three, four, five, seven] = [1, 2, 3, 4, 5, 7].map((k) => this.#strength(freq * k));
    return Math.max(one, Math.min(five, seven)) > PRESENT * Math.max(two, three, four);
  }

  /** Сила однієї частоти за останні дві десятих секунди. */
  #strength(freq) {
    const { past, rate } = this;
    const n = past.length;
    const w = (2 * Math.PI * freq) / rate;
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const v = past[i] * (1 - Math.cos((2 * Math.PI * (i + 0.5)) / n));
      re += v * Math.cos(w * i);
      im += v * Math.sin(w * i);
    }
    return Math.hypot(re, im);
  }

  /** Вершина горба біля lag, точніше за один семпл. */
  #summit(lag) {
    let [a, b, c] = [-1, 0, 1].map((d) => this.#alike(lag + d));
    for (let i = 0; i < 3 && (a > b || c > b); i++) {
      if (c > a) (lag++, ([a, b] = [b, c]), (c = this.#alike(lag + 1)));
      else (lag--, ([b, c] = [a, b]), (a = this.#alike(lag - 1)));
    }
    const curve = a - 2 * b + c;
    return { at: curve < 0 ? lag + (a - c) / (2 * curve) : lag, height: b };
  }
}
