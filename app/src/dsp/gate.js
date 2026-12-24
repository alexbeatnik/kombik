// Шумодав: тихо прикриває гітару, коли струни мовчать, щоб підсилювач не піднімав шипіння й гудіння.

export class Gate {
  constructor(rate) {
    this.fall = Math.exp(-1 / (0.02 * rate));
    this.openStep = 1 - Math.exp(-1 / (0.001 * rate));
    this.closeStep = 1 - Math.exp(-1 / (0.09 * rate));
    this.hold = Math.round(0.12 * rate);
    this.floorRise = Math.exp(1 / (4 * rate)); // шум тиші росте повільно, падає одразу
    this.warm = Math.round(0.1 * rate); // поки вхід оживає, тишу не міряємо
    this.level = 0;
    this.floor = 0.004;
    this.gain = 0;
    this.left = 0;
    this.depth = 1; // до якої гучності прикривати тишу: 1 — не чіпати, 0 — зовсім
  }

  /** on, amount 0…100 */
  set({ on, amount }) {
    this.depth = on ? (1 - amount / 100) ** 2 * 0.5 : 1;
  }

  get open() {
    return this.left > 0;
  }

  process(buffer, n) {
    for (let i = 0; i < n; i++) {
      const x = buffer[i];
      this.level = Math.max(Math.abs(x), this.level * this.fall);
      const open = this.left > 0;
      // Нижче за 0,00001 — це не тиша, а пристрій, який ще нічого не передає.
      // Поки нота звучить, її згасання не вважаємо шумом, інакше тихий хвіст обрізало б.
      if (this.level > 0.00001) {
        if (this.warm > 0) this.warm--;
        else if (!open && this.level < this.floor) this.floor = Math.max(0.00005, this.level);
        else this.floor = Math.min(0.004, this.floor * this.floorRise);
      }
      const threshold = open ? Math.max(0.0005, this.floor * 2) : Math.max(0.0008, this.floor * 4);
      if (this.level > threshold) this.left = this.hold;
      else if (this.left > 0) this.left--;
      const goal = this.left > 0 ? 1 : this.depth;
      this.gain += (goal - this.gain) * (goal > this.gain ? this.openStep : this.closeStep);
      buffer[i] = x * this.gain;
    }
  }
}
