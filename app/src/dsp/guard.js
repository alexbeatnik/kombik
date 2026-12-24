// Охорона вух і колонок: обмежувач гучності та сторож свисту.

import { gainToDb } from './filters.js';

/** Жоден семпл не виходить за стелю, і без жодної затримки. */
export class Limiter {
  constructor(rate, ceiling = 0.89) {
    this.ceiling = ceiling;
    this.fall = Math.exp(-1 / (0.12 * rate));
    this.peak = 0;
  }

  process(left, right, n) {
    for (let i = 0; i < n; i++) {
      this.peak = Math.max(Math.abs(left[i]), Math.abs(right[i]), this.peak * this.fall);
      if (this.peak <= this.ceiling) continue;
      const gain = this.ceiling / this.peak;
      left[i] *= gain;
      right[i] *= gain;
    }
  }
}

/**
 * Свист буває, коли мікрофон чує сам себе з динаміків. Струна завжди згасає, а свист стоїть рівно
 * або росте: саме за цим його й упізнаємо. Слухаємо гітару до ефектів, бо після них і струна може тягтися рівно.
 *   гучно й рівно        — свист, хоч би якої висоти;
 *   тихіше, рівно й високо — теж свист (низький рівний звук — це гудіння мережі, його не чіпаємо).
 */
export class HowlDetector {
  constructor(rate) {
    this.block = Math.round(rate * 0.05);
    this.rate = rate;
    this.needed = 26; // 1,3 секунди
    this.reset();
  }

  /** Скільки секунд рівного звуку вже вважати свистом. З кабелем чекаємо довше: зовнішня педаль теж тримає ноту рівно. */
  set patience(seconds) {
    this.needed = Math.round(seconds * 20);
    this.reset();
  }

  reset() {
    this.sum = 0;
    this.count = 0;
    this.crossings = 0;
    this.last = 0;
    this.blocks = [];
  }

  /** true, щойно впізнано свист. */
  process(input, n) {
    let howl = false;
    for (let i = 0; i < n; i++) {
      const x = input[i];
      this.sum += x * x;
      if (x >= 0 !== this.last >= 0) this.crossings++;
      this.last = x;
      if (++this.count < this.block) continue;
      this.blocks.push({ level: gainToDb(Math.sqrt(this.sum / this.count)), pitch: (this.crossings * this.rate) / 2 / this.count });
      this.sum = 0;
      this.count = 0;
      this.crossings = 0;
      if (this.blocks.length > this.needed) this.blocks.shift();
      if (this.blocks.length === this.needed && this.#steady()) {
        howl = true;
        this.reset();
      }
    }
    return howl;
  }

  #steady() {
    let low = Infinity;
    let high = -Infinity;
    let deep = Infinity;
    let top = 0;
    for (const { level, pitch } of this.blocks) {
      low = Math.min(low, level);
      high = Math.max(high, level);
      deep = Math.min(deep, pitch);
      top = Math.max(top, pitch);
    }
    if (high - low >= 1) return false;
    return low > -26 || (low > -48 && deep > 250 && top < deep * 1.06);
  }
}

/** Гітара може бути в будь-якому з двох входів інтерфейсу: беремо той, де справді є звук. */
export class ChannelPicker {
  constructor() {
    this.choice = 'auto'; // 'auto' | 0 | 1
    this.energy = [0, 0];
    this.channel = 0;
  }

  /** channels — масив каналів одного блоку. Повертає вибраний. */
  pick(channels, n) {
    if (channels.length < 2) return channels[(this.channel = 0)];
    for (let c = 0; c < 2; c++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += channels[c][i] * channels[c][i];
      this.energy[c] = Math.max(this.energy[c] * 0.997, sum / n);
    }
    if (this.choice !== 'auto') this.channel = Number(this.choice);
    else if (this.energy[1 - this.channel] > this.energy[this.channel] * 6 && this.energy[1 - this.channel] > 1e-7) this.channel = 1 - this.channel;
    return channels[this.channel];
  }
}
