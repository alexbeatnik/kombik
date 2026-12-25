// Запис у WAV: 24 біти, стерео. Файл пишеться одразу під час гри й весь час лишається цілим:
// якщо апка чи комп'ютер вимкнеться, записане до цього відкриється.

import { open, unlink } from 'node:fs/promises';

export const HEADER = 44;
const CHANNELS = 2;
const BYTES = 3;
const FRAME = CHANNELS * BYTES;
const REFRESH = 2 * 1024 * 1024; // як часто оновлювати довжину в заголовку, байтів
/** WAV не буває довшим за 4 ГБ: це понад чотири години. */
export const MOST = 0xffffffff - HEADER;

export function header(rate, bytes) {
  const b = Buffer.alloc(HEADER);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + bytes, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(CHANNELS, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * FRAME, 28);
  b.writeUInt16LE(FRAME, 32);
  b.writeUInt16LE(BYTES * 8, 34);
  b.write('data', 36);
  b.writeUInt32LE(bytes, 40);
  return b;
}

/** Float32 −1…1 -> 24-бітні цілі. */
export function pack(samples) {
  const out = Buffer.allocUnsafe(samples.length * BYTES);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.round(Math.max(-1, Math.min(1, samples[i])) * 8388607);
    out[3 * i] = v & 255;
    out[3 * i + 1] = (v >> 8) & 255;
    out[3 * i + 2] = (v >> 16) & 255;
  }
  return out;
}

export class WavFile {
  static async create(file, rate) {
    const wav = new WavFile();
    wav.file = file;
    wav.rate = rate;
    wav.bytes = 0;
    wav.marked = 0;
    wav.handle = await open(file, 'wx'); // чужого файлу не перезапишемо
    await wav.handle.write(header(rate, 0), 0, HEADER, 0);
    wav.queue = Promise.resolve();
    return wav;
  }

  get seconds() {
    return this.bytes / FRAME / this.rate;
  }

  /** samples — Float32Array, ліво й право по черзі. Шматки лягають у файл у порядку викликів. */
  add(samples) {
    return this.#append(() => pack(samples));
  }

  /** Уже готові байти: 24-бітні цілі. */
  raw(data) {
    return this.#append(() => data);
  }

  #append(make) {
    this.queue = this.queue.then(async () => {
      const data = make();
      if (this.bytes + data.length > MOST) throw new Error('Запис надто довгий для WAV');
      await this.handle.write(data, 0, data.length, HEADER + this.bytes);
      this.bytes += data.length;
      if (this.bytes - this.marked < REFRESH) return;
      this.marked = this.bytes;
      await this.handle.write(header(this.rate, this.bytes), 0, HEADER, 0);
    });
    return this.queue;
  }

  async finish() {
    try {
      await this.queue;
    } finally {
      await this.handle.write(header(this.rate, this.bytes), 0, HEADER, 0).catch(() => {});
      await this.handle.close();
    }
  }
}

async function using(file, work) {
  const handle = await open(file, 'r');
  try {
    return await work(handle);
  } finally {
    await handle.close();
  }
}

/** { rate, bytes, speed, ours } або null, якщо це не WAV. ours — саме такий, який пише «Комбік». */
async function readHeader(handle) {
  const b = Buffer.alloc(HEADER);
  const { bytesRead } = await handle.read(b, 0, HEADER, 0);
  if (bytesRead < HEADER || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 36, 40) !== 'data') return null;
  const ours = b.readUInt16LE(20) === 1 && b.readUInt16LE(22) === CHANNELS && b.readUInt16LE(34) === BYTES * 8;
  return { rate: b.readUInt32LE(24), speed: b.readUInt32LE(28), bytes: b.readUInt32LE(40), ours };
}

/** Скільки секунд у файлі WAV, або null, якщо це не він. */
export const duration = (file) =>
  using(file, async (handle) => {
    const head = await readHeader(handle);
    return head && head.bytes / head.speed;
  });

/** Для малюнка: { seconds, peaks } — найгучніше в кожному з count шматків, 0…1. null — файл записано не тут. */
export const peaksOf = (file, count) =>
  using(file, async (handle) => {
    const head = await readHeader(handle);
    if (!head?.ours) return null;
    const frames = Math.floor(head.bytes / FRAME);
    const size = frames / count;
    const look = Math.min(32768, Math.ceil(size)); // у довжелезному записі вистачить початку кожного шматка
    const b = Buffer.alloc(look * FRAME);
    const peaks = [];
    for (let k = 0; k < count; k++) {
      const { bytesRead } = await handle.read(b, 0, b.length, HEADER + Math.floor(k * size) * FRAME);
      let top = 0;
      for (let i = 0; i + BYTES <= bytesRead; i += BYTES) top = Math.max(top, Math.abs(((b[i + 2] << 24) >> 16) | b[i + 1])); // для малюнка досить старших 16 біт
      peaks.push(Math.min(1, top / 32767));
    }
    return { seconds: frames / head.rate, peaks };
  });

const RISE = 0.005; // секунд, за які обрізаний звук наростає й стихає, щоб не клацнуло
const FALL = 0.02;

/**
 * Переписати шматок від from до to секунд у новий файл, семпл у семпл. create(rate) — відкрити цей файл.
 * Повертає готовий WavFile.
 */
export const copyPart = (file, from, to, create) =>
  using(file, async (handle) => {
    const head = await readHeader(handle);
    if (!head?.ours) throw new Error('Цей файл записано не в «Комбіку»');
    const frames = Math.floor(head.bytes / FRAME);
    const [a, b] = [from, to].map((s) => Math.min(frames, Math.max(0, Math.round(s * head.rate))));
    if (!(b > a)) throw new Error('Не лишилося жодного звуку');
    const rise = a ? RISE * head.rate : 0;
    const fall = b < frames ? FALL * head.rate : 0;
    const wav = await create(head.rate);
    try {
      const size = 65536;
      for (let at = a; at < b; at += size) {
        const data = Buffer.alloc(Math.min(size, b - at) * FRAME);
        const { bytesRead } = await handle.read(data, 0, data.length, HEADER + at * FRAME);
        if (bytesRead < data.length) throw new Error('Файл обірвано');
        for (let i = 0; i < data.length / FRAME; i++) {
          const gain = Math.min(1, rise ? (at + i - a) / rise : 1, fall ? (b - at - i) / fall : 1);
          if (gain < 1) for (let c = 0; c < CHANNELS; c++) data.writeIntLE(Math.round(data.readIntLE(i * FRAME + c * BYTES, BYTES) * gain), i * FRAME + c * BYTES, BYTES);
        }
        await wav.raw(data);
      }
      await wav.finish();
    } catch (err) {
      await wav.finish().catch(() => {});
      await unlink(wav.file).catch(() => {}); // недописаного не лишаємо
      throw err;
    }
    return wav;
  });
