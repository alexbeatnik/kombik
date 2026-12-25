// Папка із записами: Музика/Комбік, а лінії треків — у Музика/Комбік/Треки. Файлів не ховаємо, чужих не чіпаємо.

import { mkdir, readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { cleanName } from '../app/src/names.js';
import { copyPart, duration, peaksOf, WavFile } from './wav.js';

const two = (n) => String(n).padStart(2, '0');

/** «Блюзовий хрип 2026-12-24 19-05-33.wav»: назва звуку й час, без знаків, яких не любить Windows. */
export function fileName(sound, date) {
  const name = cleanName(sound, 'Гітара');
  return `${name} ${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}-${two(date.getMinutes())}-${two(date.getSeconds())}.wav`;
}

const STAMP = / \d{4}-\d\d-\d\d \d\d-\d\d-\d\d( \(\d+\))?$/; // час у назві, який дописує fileName
const plain = (name) => typeof name === 'string' && name !== '' && path.basename(name) === name && !name.includes('\\') && !name.startsWith('.');

export class Recordings {
  constructor(folder) {
    this.folder = folder;
    this.current = null;
  }

  /** Тека трека; з назвою, що веде кудись іще, — null. */
  home(track) {
    if (track === null || track === undefined) return this.folder;
    return plain(track) ? path.join(this.folder, 'Треки', track) : null;
  }

  /** Шлях до запису або до лінії трека; з назвою, що веде кудись іще, — null. */
  locate(name, track = null) {
    const home = this.home(track);
    return home && plain(name) && name.endsWith('.wav') ? path.join(home, name) : null;
  }

  async start(sound, rate, track = null) {
    if (this.current) throw new Error('Запис уже йде');
    const home = this.home(track);
    if (!home) throw new Error('Недобра назва трека');
    this.current = await this.#create(sound, home, rate);
    return path.basename(this.current.file);
  }

  /** Новий файл із назвою, якої в теці ще немає. */
  async #create(sound, home, rate) {
    await mkdir(home, { recursive: true });
    const base = fileName(sound, new Date()).slice(0, -4);
    for (let i = 1; ; i++) {
      try {
        return await WavFile.create(path.join(home, `${base}${i > 1 ? ` (${i})` : ''}.wav`), rate);
      } catch (err) {
        if (err.code !== 'EEXIST' || i > 20) throw err;
      }
    }
  }

  async add(samples) {
    await this.current?.add(samples);
  }

  /** Дописати файл. Якщо в ньому жодного звуку, файла не лишаємо й повертаємо null. */
  async stop() {
    const wav = this.current;
    if (!wav) return null;
    this.current = null;
    await wav.finish();
    if (!wav.bytes) {
      await unlink(wav.file);
      return null;
    }
    return { name: path.basename(wav.file), seconds: wav.seconds };
  }

  /** Малюнок запису: { seconds, peaks } або null, якщо файл записано не тут. */
  async peaks(name, count) {
    const file = this.locate(name);
    return file && Number.isInteger(count) && count > 0 && count <= 4000 ? peaksOf(file, count) : null;
  }

  /** Обрізана копія поруч; сам запис лишається цілим. */
  async trim(name, from, to) {
    const file = this.locate(name);
    if (!file || !Number.isFinite(from) || !Number.isFinite(to)) throw new Error('Немає такого запису');
    const wav = await copyPart(file, from, to, (rate) => this.#create(`${name.slice(0, -4).replace(STAMP, '').replace(/ обрізано$/, '')} обрізано`, this.folder, rate));
    return { name: path.basename(wav.file), seconds: wav.seconds };
  }

  /** Найновіші згори: [{ name, seconds, time }]. */
  async list() {
    const names = await readdir(this.folder).catch(() => []);
    const rows = await Promise.all(
      names.filter((name) => this.locate(name)).map(async (name) => {
        const file = path.join(this.folder, name);
        if (file === this.current?.file) return null;
        const [info, seconds] = await Promise.all([stat(file), duration(file)]).catch(() => [null, null]);
        return info && seconds !== null ? { name, seconds, time: info.mtimeMs } : null;
      }),
    );
    return rows.filter(Boolean).sort((a, b) => b.time - a.time);
  }
}
