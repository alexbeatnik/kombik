// Запис у WAV: 24 біти, стерео. Файл пишеться одразу під час гри й весь час лишається цілим:
// якщо апка чи комп'ютер вимкнеться, записане до цього відкриється.

import { open } from 'node:fs/promises';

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
    this.queue = this.queue.then(async () => {
      const data = pack(samples);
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

/** Скільки секунд у файлі WAV, або null, якщо це не він. */
export async function duration(file) {
  const handle = await open(file, 'r');
  try {
    const b = Buffer.alloc(HEADER);
    const { bytesRead } = await handle.read(b, 0, HEADER, 0);
    if (bytesRead < HEADER || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 36, 40) !== 'data') return null;
    return b.readUInt32LE(40) / b.readUInt32LE(28);
  } finally {
    await handle.close();
  }
}
