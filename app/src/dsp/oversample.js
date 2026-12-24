// Перевантаження народжує обертони, вищі за межу запису, і вони повертаються фальшивим брязкотом.
// Тому спотворюємо звук на вчетверо вищій частоті, а зайве зрізаємо. Фільтри — напівсмугові з двох
// гілок всепропускних ланок: крутий зріз і майже без затримки.

/** Коефіцієнти еліптичного напівсмугового фільтра (Valenzuela, Constantinides, 1983). transition — ширина переходу, частка частоти. */
export function halfband(count, transition) {
  const k = Math.tan((1 - transition * 2) * (Math.PI / 4)) ** 2;
  const root = (1 - k * k) ** 0.25;
  const e = (0.5 * (1 - root)) / (1 + root);
  const q = e * (1 + e ** 4 * (2 + e ** 4 * (15 + 150 * e ** 4)));
  const order = count * 2 + 1;
  return Array.from({ length: count }, (_, index) => {
    const c = index + 1;
    let top = 0;
    let bottom = 0.5;
    for (let i = 0; i < 12; i++) {
      top += (-1) ** i * q ** (i * (i + 1)) * Math.sin(((2 * i + 1) * c * Math.PI) / order);
      if (i) bottom += (-1) ** i * q ** (i * i) * Math.cos((2 * i * c * Math.PI) / order);
    }
    const w = ((q ** 0.25 * top) / bottom) ** 2;
    const x = Math.sqrt((1 - w * k) * (1 - w / k)) / (1 + w);
    return (1 - x) / (1 + x);
  });
}

/** Ланки однієї гілки, одна за одною. */
class Branch {
  constructor(coefs) {
    this.c = Float64Array.from(coefs);
    this.x = new Float64Array(coefs.length);
    this.y = new Float64Array(coefs.length);
  }

  run(v) {
    const { c, x, y } = this;
    for (let i = 0; i < c.length; i++) {
      const out = (v - y[i]) * c[i] + x[i];
      x[i] = v;
      y[i] = out;
      v = out;
    }
    return v;
  }

  reset() {
    this.x.fill(0);
    this.y.fill(0);
  }
}

class Twice {
  constructor(coefs) {
    const even = coefs.filter((_, i) => i % 2 === 0);
    const odd = coefs.filter((_, i) => i % 2 === 1);
    this.upA = new Branch(even);
    this.upB = new Branch(odd);
    this.downA = new Branch(even);
    this.downB = new Branch(odd);
  }

  up(input, output, n) {
    for (let i = 0; i < n; i++) {
      output[2 * i] = this.upA.run(input[i]);
      output[2 * i + 1] = this.upB.run(input[i]);
    }
  }

  down(input, output, n) {
    for (let i = 0; i < n; i++) output[i] = 0.5 * (this.downA.run(input[2 * i + 1]) + this.downB.run(input[2 * i]));
  }

  reset() {
    this.upA.reset();
    this.upB.reset();
    this.downA.reset();
    this.downB.reset();
  }
}

export const TIMES = 4;

export class Oversampler {
  constructor(size = 128) {
    this.near = new Twice(halfband(8, 0.04)); // перша пара крута: межа близько до чутного
    this.far = new Twice(halfband(4, 0.2));
    this.half = new Float64Array(size * 2);
    this.full = new Float64Array(size * TIMES);
  }

  /** work отримує буфер учетверо довший і змінює його на місці. */
  process(buffer, n, work) {
    this.near.up(buffer, this.half, n);
    this.far.up(this.half, this.full, n * 2);
    work(this.full, n * TIMES);
    this.far.down(this.full, this.half, n * 2);
    this.near.down(this.half, buffer, n);
  }

  reset() {
    this.near.reset();
    this.far.reset();
  }
}
