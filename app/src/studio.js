// Трек: пускає барабани й лінії разом, записує нову лінію поверх інших і зводить усе в один файл.

import { compute } from './compute.js';
import { store } from './store.js';
import { EDGE, loopOffset, makeLoop, trimmed } from './loop.js';
import { LINE_FADE } from './mixdown.js';
import { barOf, cutLine, firstBar, isEndless, LEAD, levelGain, lineStart, lineStops, mixBars, planOf, trackBars, trackSeconds, wholeBars } from './tracks.js';

const TAIL = 2.2; // секунд після кінця: дозвучати тарілці
const FADE = 0.004;
const POINTS = 900; // стовпчиків у малюнку лінії

/** Найгучніше значення в кожному шматку лінії: для малюнка. */
function peaksOf(channels) {
  const size = channels[0].length / POINTS;
  return Float32Array.from({ length: POINTS }, (_, i) => {
    let top = 0;
    for (const x of channels) for (let k = Math.floor(i * size); k < (i + 1) * size && k < x.length; k++) top = Math.max(top, Math.abs(x[k]));
    return top;
  });
}

export class Studio {
  constructor(engine) {
    this.engine = engine;
    this.mode = null; // null | 'drums' — самі барабани | 'track' — слухаємо | 'line' — пишемо лінію
    this.bar = 0; // з якого такту грати й писати
    this.sounds = new Map(); // id лінії -> { buffer, peaks } або { missing: true }
    this.playing = new Map(); // id лінії -> { source, gain, edge }
    this.turn = 0;
    this.kit = '';
    engine.addEventListener('failed', ({ detail: { done } }) => {
      this.#halt();
      if (done) this.#keep(done);
    });
  }

  get track() {
    return store.track;
  }

  /** Де ми зараз у музиці, секунди; у відліку — менше за початок. null — нічого не грає. */
  get position() {
    if (!this.mode || !this.zero) return null;
    return this.from + this.engine.ctx.currentTime - this.zero;
  }

  /** Чи чути зараз барабани. */
  get drumming() {
    return Boolean(this.mode) && this.track.drums.on;
  }

  // ——— Барабани ———

  /** Надіслати драм-машині її набір і малюнок. */
  async #tune() {
    const { engine } = this;
    await engine.ready();
    const { drums } = this.track;
    const key = `${drums.kit}:${engine.ctx.sampleRate}`;
    if (this.kit !== key) {
      const kit = await compute('kit', { id: drums.kit, rate: engine.ctx.sampleRate });
      engine.send('kit', kit);
      this.kit = key;
    }
    engine.send('plan', planOf(this.track));
  }

  /** Самі барабани по колу; якщо грає трек — вимкнути або ввімкнути їх у ньому. */
  async toggleDrums() {
    if (this.mode === 'track' || this.mode === 'line') return this.editDrums({ on: !this.track.drums.on });
    if (this.mode === 'drums') return this.stop();
    if (!this.track.drums.on) store.editTrack({ drums: { ...this.track.drums, on: true } });
    await this.#roll('drums');
  }

  async editDrums(patch) {
    store.editTrack({ drums: { ...this.track.drums, ...patch } });
    this.engine.touch();
    if (this.mode) await this.#tune();
  }

  async setTempo(bpm) {
    if (this.track.lines.length) return; // лінії зіграно в цьому темпі, і розтягти їх не можна
    store.editTrack({ bpm });
    this.engine.touch();
    if (this.mode) await this.#tune();
  }

  // ——— Лінії ———

  async #load() {
    const { track, engine } = this;
    await engine.ready();
    await Promise.all(
      track.lines.filter((l) => !this.sounds.get(l.id)?.buffer).map(async (line) => {
        try {
          const answer = await fetch(`tracks/${encodeURIComponent(track.folder)}/${encodeURIComponent(line.file)}`);
          if (!answer.ok) throw new Error('немає файлу');
          const buffer = await engine.ctx.decodeAudioData(await answer.arrayBuffer());
          const channels = [0, 1].map((c) => buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)));
          // Запис обривається посеред звуку, тож краї згладжуємо, щоб не клацало.
          const n = Math.min(Math.round(FADE * buffer.sampleRate), buffer.length >> 1);
          for (const x of new Set(channels)) for (let i = 0; i < n; i++) (x[i] *= i / n), (x[x.length - 1 - i] *= i / n);
          this.sounds.set(line.id, { buffer, channels, peaks: peaksOf(channels) });
        } catch {
          this.sounds.set(line.id, { missing: true });
        }
      }),
    );
    engine.touch();
  }

  /** Малюнок лінії для екрана; завантажить файли, якщо ще не бачили. */
  show() {
    if (this.track.lines.some((l) => !this.sounds.has(l.id))) this.#load().catch(() => {});
  }

  editLine(id, patch) {
    const length = () => (isEndless(this.track) ? Infinity : trackBars(this.track));
    const before = length();
    store.editLine(id, patch);
    const line = this.track.lines.find((l) => l.id === id);
    // Трек став довшим чи коротшим — інші кола теж мають стихати в новому місці.
    if (this.mode === 'track' && length() !== before) this.track.lines.forEach((l) => this.#place(l));
    else if (['shift', 'loop', 'times', 'from', 'to'].some((key) => key in patch)) this.#place(line);
    const now = this.playing.get(id);
    now?.gain.gain.setTargetAtTime(line.mute ? 0 : levelGain(line.level), this.engine.ctx.currentTime, 0.02);
    // Затримка пристрою щоразу та сама: наступну лінію одразу поставимо так само.
    if ('shift' in patch && line.pair) store.set({ shifts: { ...store.settings.shifts, [line.pair]: line.shift } });
    if (this.mode === 'track') this.#setEnd();
    this.engine.touch();
  }

  /** Увімкнути чи вимкнути повтор. Коло — стільки цілих тактів, скільки зіграно. */
  toggleLoop(id) {
    const line = this.track.lines.find((l) => l.id === id);
    this.editLine(id, { loop: line.loop ? 0 : wholeBars(this.track, line), times: 0 });
  }

  /** Лишити від лінії шматок від from до to секунд. Файл цілий, тож межі можна розсунути назад. */
  cut(id, from, to) {
    this.editLine(id, cutLine(this.track, this.track.lines.find((l) => l.id === id), from, to));
  }

  /** Де закінчити трек, тактів; 0 — вирішить сам. */
  setBars(bars) {
    store.editTrack({ bars });
    if (this.mode === 'track') {
      this.#setEnd();
      this.track.lines.forEach((l) => this.#place(l));
    }
    this.engine.touch();
  }

  async removeLine(id) {
    const { track } = this;
    const line = track.lines.find((l) => l.id === id);
    this.#lift(id);
    this.sounds.delete(id);
    store.editTrack({ lines: track.lines.filter((l) => l.id !== id) });
    this.bar = Math.min(this.bar, trackBars(this.track));
    this.engine.touch();
    await window.desktop.recordings.trash(line.file, track.folder);
  }

  // ——— Грати ———

  /** Звук лінії, готовий грати: обрізаний, а за потреби й зациклений. origin — з якої секунди файлу він починається. */
  #cut(line) {
    const sound = this.sounds.get(line.id);
    if (!sound?.buffer) return null;
    if (!line.loop && !line.from && !line.to) return { buffer: sound.buffer, channels: sound.channels, origin: 0 };
    const { sampleRate: rate } = sound.buffer;
    const bar = barOf(this.track);
    const seconds = line.loop * bar;
    const origin = line.loop ? firstBar(this.track, line) * bar : Math.max(0, line.from - EDGE);
    const key = [line.from, line.to, origin, seconds].join();
    if (sound.cut?.key !== key) {
      let channels = trimmed(sound.channels, rate, { from: line.from, to: line.to || Infinity, origin });
      let loop = null;
      if (line.loop) {
        const { from, to, channels: looped } = makeLoop(channels, rate, seconds);
        channels = looped;
        loop = { from, to, seconds };
      }
      const buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: 2, sampleRate: rate });
      channels.forEach((x, c) => buffer.copyToChannel(x, c));
      sound.cut = { key, origin, channels, buffer, loop };
    }
    return sound.cut;
  }

  /** На якій секунді музики лінію треба обірвати; bars — скільки тактів у треку. */
  #endOf(line, bars) {
    const own = line.loop ? lineStops(this.track, line) : Infinity;
    return Math.min(own, line.loop || this.track.bars ? bars * barOf(this.track) : Infinity);
  }

  /** Поставити лінію на її місце в музиці, що вже грає або ось-ось почнеться. */
  #place(line) {
    if (!this.zero || this.mode === 'drums') return;
    this.#lift(line.id);
    const cut = this.#cut(line);
    if (!cut) return;
    const { ctx, node } = this.engine;
    const { buffer, loop, origin } = cut;
    const now = ctx.currentTime + 0.01;
    const at = this.zero + lineStart(line) + origin - this.from;
    const skip = Math.max(0, now - at);
    if (!loop && skip >= buffer.duration) return;
    // Кінець трека важить лише тоді, коли його слухають: поверх запису кола без кінця так і крутяться.
    const bars = this.mode === 'track' && !isEndless(this.track) ? trackBars(this.track) : Infinity;
    const end = this.zero + this.#endOf(line, bars) - this.from;
    if (end <= now) return;
    const source = new AudioBufferSourceNode(ctx, { buffer, ...(loop ? { loop: true, loopStart: loop.from / buffer.sampleRate, loopEnd: loop.to / buffer.sampleRate } : {}) });
    const gain = new GainNode(ctx, { gain: line.mute ? 0 : levelGain(line.level) });
    const edge = new GainNode(ctx, { gain: skip ? 0 : 1 });
    if (skip) edge.gain.setValueAtTime(0, now).linearRampToValueAtTime(1, now + 0.008);
    source.connect(gain).connect(edge).connect(node, 0, 2);
    source.start(Math.max(at, now), loop ? loopOffset(loop, buffer.sampleRate, skip) : skip);
    if (end < Infinity) {
      edge.gain.setValueAtTime(1, Math.max(now + 0.01, end - LINE_FADE)).linearRampToValueAtTime(0, Math.max(now + 0.02, end));
      source.stop(Math.max(now + 0.02, end));
    }
    this.playing.set(line.id, { source, gain, edge });
  }

  /** Прибрати лінію, що грає, без клацання. */
  #lift(id) {
    const now = this.playing.get(id);
    if (!now) return;
    this.playing.delete(id);
    const { currentTime } = this.engine.ctx;
    now.edge.gain.cancelScheduledValues(currentTime);
    now.edge.gain.setTargetAtTime(0, currentTime, 0.004);
    now.source.stop(currentTime + 0.03);
  }

  /** Коли треку час закінчитися; нескінченний зупинить лише людина. */
  #setEnd() {
    clearTimeout(this.timer);
    const { track } = this;
    const endless = isEndless(track);
    const bars = trackBars(track);
    this.engine.send('finish', endless ? Infinity : bars);
    if (endless) return;
    const limit = track.bars ? bars * barOf(track) : Infinity;
    const end = Math.max(Math.min(limit, trackSeconds(track)), bars * barOf(track) + (track.drums.on ? TAIL : 0));
    this.timer = setTimeout(() => this.stop(), Math.max(0, end - this.position) * 1000);
  }

  /** Повертає false, якщо поки готувалися, натиснули щось інше. */
  async #roll(mode, count = false) {
    this.#halt();
    const turn = ++this.turn;
    await Promise.all([this.#tune(), mode === 'drums' ? null : this.#load()]);
    if (turn !== this.turn) return false;
    const { ctx } = this.engine;
    const { track } = this;
    const bar = mode === 'drums' ? 0 : this.bar;
    const barTime = barOf(track);
    const wait = (mode === 'drums' ? 0.08 : LEAD + 0.06) + (count ? barTime : 0);
    this.frame = Math.round((ctx.currentTime + wait) * ctx.sampleRate);
    this.zero = this.frame / ctx.sampleRate;
    this.from = bar * barTime;
    this.mode = mode;
    this.engine.send('roll', { frame: this.frame, bar, count });
    if (mode === 'track') this.#setEnd();
    if (mode !== 'drums') track.lines.forEach((l) => this.#place(l));
    this.engine.touch();
    return true;
  }

  async play() {
    if (!this.track.lines.length) return this.#roll('drums');
    if (this.bar >= trackBars(this.track)) this.bar = 0;
    this.engine.stopDemo(); // приклад поверх трека лише заважав би
    await this.#roll('track');
  }

  #halt() {
    this.turn++;
    clearTimeout(this.timer);
    for (const id of [...this.playing.keys()]) this.#lift(id);
    this.engine.send('halt');
    this.mode = null;
    this.zero = 0;
  }

  async stop() {
    if (this.mode === 'line') return this.stopLine();
    this.#halt();
    this.engine.touch();
  }

  // ——— Записати лінію ———

  /** Скільки секунд минає від удару барабана в апці до відповіді гітариста у файлі. */
  get #lag() {
    const { engine } = this;
    return engine.state === 'on' ? engine.delay : 0; // приклад грає всередині апки, йому доганяти нічого
  }

  async recordLine() {
    const { engine, track } = this;
    if (engine.recording || engine.busy) return;
    this.#halt();
    this.error = '';
    this.taking = null;
    const begin = async () => {
      if (!(await this.#roll('line', true))) throw new Error('його зупинили');
      const pair = engine.state === 'on' ? `${engine.input.label} → ${engine.output.label}` : '';
      const { title } = store.sound;
      const same = track.lines.filter((l) => l.title === title || l.title.startsWith(`${title} `)).length;
      this.taking = { track: track.id, title: same ? `${title} ${same + 1}` : title, at: this.from, pair, shift: store.settings.shifts[pair] ?? 0 };
      return this.frame + Math.round((this.#lag - LEAD) * engine.ctx.sampleRate);
    };
    if (!(await engine.record({ folder: track.folder, begin }))) this.#halt();
    engine.touch();
  }

  async stopLine() {
    const done = await this.engine.stopRecording();
    this.#halt();
    if (done) await this.#keep(done);
    this.engine.touch();
  }

  /** Додати щойно записане до трека. */
  async #keep({ name, seconds }) {
    const { taking } = this;
    this.taking = null;
    if (!taking) return;
    const { track: id, ...rest } = taking;
    const track = store.tracks.find((t) => t.id === id);
    if (!track) return;
    if (seconds < LEAD + 0.3) {
      this.error = 'Запис зупинено ще до початку, тож лінії немає.';
      return window.desktop.recordings.trash(name, track.folder);
    }
    const line = { id: `line-${Date.now().toString(36)}`, file: name, seconds, from: 0, to: 0, level: 70, mute: false, loop: 0, times: 0, ...rest };
    track.lines.push(line);
    store.editTrack({});
    await this.#load();
    const { peaks } = this.sounds.get(line.id) ?? {};
    if (peaks && Math.max(...peaks) < 0.01) this.error = 'У новій лінії тиша. Перевір, чи ввімкнено гітару й чи викручено на ній гучність.';
  }

  // ——— Треки ———

  open(id) {
    this.#leave();
    store.openTrack(id);
    this.engine.touch();
  }

  add() {
    this.#leave();
    store.addTrack();
    this.engine.touch();
  }

  async remove() {
    const { id, folder, lines } = this.track;
    this.#leave();
    store.removeTrack(id);
    this.engine.touch();
    if (lines.length) await window.desktop.recordings.trashTrack(folder);
  }

  #leave() {
    this.#halt();
    this.sounds.clear(); // у кожного трека свої лінії, а пам'ять не безмежна
    this.bar = 0;
    this.error = '';
  }

  // ——— Звести ———

  /** Увесь трек одним файлом у «Записах». Повертає { name, seconds } або null. */
  async mix() {
    const { engine, track } = this;
    if (this.mixing || engine.busy || engine.recording) return null;
    this.#halt();
    this.mixing = true;
    this.error = '';
    engine.touch();
    try {
      await this.#load();
      const bars = mixBars(track);
      const lines = track.lines.filter((l) => !l.mute && this.sounds.get(l.id)?.buffer).map((l) => {
        const { channels: [left, right], loop, origin } = this.#cut(l);
        return { left, right, start: lineStart(l) + origin, gain: levelGain(l.level), end: this.#endOf(l, bars), loop: loop && { from: loop.from, to: loop.to, seconds: loop.seconds } };
      });
      const { sampleRate: rate } = engine.ctx;
      const sound = await compute('mix', { plan: planOf(track), kit: track.drums.kit, bars, barSeconds: barOf(track), lines, rate });
      return await engine.export(track.title, sound);
    } catch (err) {
      this.error = `Не вдалося звести трек: ${err.message}`;
      return null;
    } finally {
      this.mixing = false;
      engine.touch();
    }
  }
}
