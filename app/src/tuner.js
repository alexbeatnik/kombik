// Тюнер: яку струну чути, наскільки вона фальшива і які вже настроєно. Без екрана, щоб перевіряти тестами.

/** midis — від шостої, найтовщої струни до першої. */
export const TUNINGS = [
  { id: 'standard', title: 'Звичайний', note: 'Так настроєно гітару в більшості пісень і підручників.', midis: [40, 45, 50, 55, 59, 64] },
  { id: 'half', title: 'На півтону нижче', note: 'Струни м’якші, їх легше підтягувати пальцем. Так часто грали Джимі Гендрікс і Стіві Рей Вон.', midis: [39, 44, 49, 54, 58, 63] },
  { id: 'drop', title: 'Drop D', note: 'Як звичайний, лише найтовща струна на тон нижча. Важкі акорди тоді беруться одним пальцем.', midis: [38, 45, 50, 55, 59, 64] },
];
export const tuningOf = (id) => TUNINGS.find((t) => t.id === id) ?? TUNINGS[0];

const LETTERS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const NAMES = ['До', 'Ре-бемоль', 'Ре', 'Мі-бемоль', 'Мі', 'Фа', 'Соль-бемоль', 'Соль', 'Ля-бемоль', 'Ля', 'Сі-бемоль', 'Сі'];
export const noteName = (midi) => ({ letter: LETTERS[midi % 12], name: NAMES[midi % 12] });

export const freqOf = (midi) => 440 * 2 ** ((midi - 69) / 12);
const midiOf = (freq) => 69 + 12 * Math.log2(freq / 440);

export const IN_TUNE = 4; // сотих півтону: менше на слух не розрізнити
const DRIFTED = 8; // настроєна струна попливла
const HOLD = 0.4; // секунд поспіль, щоб повірити
const LAST = 5; // стільки вимірів усереднюємо
const LINGER = 2.5; // секунд показуємо востаннє почуте

export class Tuner {
  constructor(midis) {
    this.set(midis);
  }

  set(midis) {
    this.midis = midis;
    this.done = new Set(); // які струни вже настроєно
    this.lock(null);
  }

  /** Настроювати лише цю струну; null — упізнавати за висотою. */
  lock(string) {
    this.locked = string;
    this.forget();
  }

  forget() {
    this.recent = [];
    this.since = null; // { string, good, time } — відколи струна рівна або фальшива
    this.shown = null;
    this.heard = -Infinity;
  }

  /**
   * freq — що почули (0 — нічого), time — секунди. Повертає, що показати: { string, cents, good } або null.
   * string — номер у midis, cents — на скільки сотих півтону вище за потрібне, із мінусом — нижче.
   */
  hear(freq, time) {
    if (!freq) {
      this.since = null;
      if (time - this.heard > 0.2) this.recent = [];
      if (time - this.heard > LINGER) this.shown = null;
      return this.shown;
    }
    const midi = midiOf(freq);
    if (this.recent.length && Math.abs(midi - this.recent.at(-1)) > 0.6) (this.recent = []), (this.since = null); // інша струна
    this.recent.push(midi);
    if (this.recent.length > LAST) this.recent.shift();
    this.heard = time;
    if (this.recent.length < LAST) return this.shown; // щойно вдарена струна трохи вища, ніж за мить

    const steady = [...this.recent].sort((a, b) => a - b)[LAST >> 1];
    const string = this.locked ?? this.midis.reduce((best, m, i) => (Math.abs(m - steady) < Math.abs(this.midis[best] - steady) ? i : best), 0);
    const cents = (steady - this.midis[string]) * 100;
    const good = Math.abs(cents) <= IN_TUNE;
    if (this.since?.string !== string || this.since.good !== good) this.since = { string, good, time };
    if (time - this.since.time >= HOLD) {
      if (good) this.done.add(string);
      else if (Math.abs(cents) > DRIFTED) this.done.delete(string);
    }
    return (this.shown = { string, cents, good });
  }
}

/** Що робити зі струною, простими словами. */
export function advice({ cents, good }) {
  if (good) return 'Рівно. Ця струна настроєна.';
  const far = Math.abs(cents);
  const how = far > 60 ? 'Набагато ' : far > 15 ? '' : 'Трішки ';
  const [where, act] = cents < 0 ? ['нижче', 'підтягни'] : ['вище', 'послаб'];
  return `${how}${how ? where : where[0].toUpperCase() + where.slice(1)}, ніж треба: ${act} струну.`;
}
