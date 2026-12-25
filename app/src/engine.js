// Звук апки: вхід гітари, вихід у навушники, копія для програми запису й сам запис.

import { compute } from './compute.js';
import { nearbyOutput, isInterface, isVirtual, risk, trimFor } from './route.js';
import { store } from './store.js';

const MESSAGES = {
  NotAllowedError: 'Система не дала доступу до входу звуку. Дозволь його для «Комбіка» й спробуй ще раз.',
  NotFoundError: 'Не видно жодного входу: ні інтерфейсу, ні мікрофона. Підключи його й спробуй ще раз.',
  NotReadableError: 'Вхід зайнятий іншою програмою. Закрий її й спробуй ще раз.',
};
const clean = (label) => (label ?? '').replace(/^(default|communications)\s*-\s*/i, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '').replace(/\s+/g, ' ').trim();
/** Ручка гучності 0…100: 70 — як записується, 100 — на 9 дБ гучніше. */
const volumeGain = (v) => (v / 70) ** 3;

/**
 * Події: change — щось змінилося в стані; meter { peak, out } — рівні, близько 30 разів на секунду;
 * saved { name, seconds } — запис збережено; step { bar, step, count } — ударили барабани;
 * failed { done } — лінію трека не вдалося дописати; ear Float32Array — шматок голої гітари для тюнера.
 */
export class Engine extends EventTarget {
  constructor() {
    super();
    this.state = 'off'; // off | starting | asking | on | error
    this.message = ''; // чому не ввімкнулося або вимкнулося
    this.denied = false;
    this.inputs = [];
    this.outputs = [];
    this.input = null; // { id, label, group } — що зараз увімкнено
    this.output = { id: '', label: '' };
    this.copyLabel = '';
    this.demo = null;
    this.demoTurn = 0;
    this.recording = null; // { sound, frames, line } — line: пишемо лінію трека, а не звичайний запис
    this.levelling = false;
    this.tuning = false; // відкрито тюнер
    this.quiet = false; // що востаннє сказано звуковому потоку
    this.attempt = 0;
    this.refresh();
    navigator.mediaDevices.addEventListener('devicechange', () => this.#devicesChanged());
    window.desktop.recordings.onFailed((info) => this.#recordFailed(info));
  }

  /** Повідомити всім, що щось змінилося. */
  touch() {
    this.#emit('change');
  }

  #emit(type, detail) {
    if (type === 'change' && this.node && this.quiet !== this.hushed) {
      this.quiet = this.hushed;
      this.send('hush', this.quiet);
    }
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  #set(patch) {
    Object.assign(this, patch);
    this.#emit('change');
  }

  send(type, value) {
    this.node?.port.postMessage({ type, value });
  }

  /** Створити звуковий потік. Без входу: прикладам він не потрібен. */
  ready() {
    this.loading ??= (async () => {
      const ctx = new AudioContext({ latencyHint: 0 }); // найменший буфер: свою гітару треба чути одразу
      await ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
      this.ctx = ctx;
      this.quiet = this.hushed; // відкрито тюнер — тиша з першого ж семпла
      this.node = new AudioWorkletNode(ctx, 'kombik', {
        numberOfInputs: 3,
        numberOfOutputs: 2,
        outputChannelCount: [2, 2],
        channelCountMode: 'max',
        processorOptions: { params: store.params, hush: this.quiet },
      });
      this.node.port.onmessage = ({ data }) => this.#hear(data);
      this.node.connect(ctx.destination, 0);
      this.send('volume', volumeGain(store.settings.volume));
      this.send('channel', store.settings.channel);
      this.send('tune', this.tuning);
      await this.refresh();
      await this.#sendCopy();
    })();
    this.loading.catch(() => (this.loading = null));
    return this.loading.then(() => this.ctx.state !== 'running' && this.ctx.resume());
  }

  #hear(data) {
    if (data.type === 'meter') {
      const peak = data.inputs[data.channel] ?? 0;
      if (this.levelling) this.levelPeak = Math.max(this.levelPeak, peak);
      this.channel = data.channel;
      this.channels = data.inputs.length;
      this.#emit('meter', { peak, out: data.out });
    } else if (data.type === 'piece') {
      if (!this.recording) return;
      const samples = new Float32Array(data.data);
      this.recording.frames += samples.length / 2;
      window.desktop.recordings.piece(samples);
    } else if (data.type === 'ear') this.#emit('ear', data.data);
    else if (data.type === 'recorded') this.recorded?.();
    else if (data.type === 'step') this.#emit('step', data);
    else if (data.type === 'howl') {
      store.set({ allowed: null });
      this.turnOff('Почувся свист: мікрофон чує сам себе з динаміків. Гітару вимкнено. Вдягни навушники або відсунь мікрофон від динаміків і ввімкни ще раз.');
    }
  }

  // ——— Пристрої ———

  async refresh() {
    const all = await navigator.mediaDevices.enumerateDevices();
    const real = (kind) => all.filter((d) => d.kind === kind && d.deviceId && !['default', 'communications'].includes(d.deviceId)).map((d) => ({ id: d.deviceId, label: clean(d.label), group: d.groupId }));
    const find = (list, chosen) => chosen && (list.find((d) => d.id === chosen.id) ?? list.find((d) => d.label && d.label === chosen.label));
    this.inputs = real('audioinput');
    this.outputs = real('audiooutput');
    const system = all.find((d) => d.kind === 'audiooutput' && d.deviceId === 'default');
    const chosen = find(this.outputs, store.settings.output);
    this.output = chosen ?? { id: '', label: clean(system?.label) || this.outputs[0]?.label || '' };
    if (this.ctx && (this.ctx.sinkId ?? '') !== this.output.id) {
      try {
        await this.ctx.setSinkId(this.output.id);
      } catch {
        this.output = { id: '', label: clean(system?.label) };
      }
    }
    this.copy = find(this.outputs, store.settings.copy) ?? null;
    this.#emit('change');
  }

  get virtualOutputs() {
    return this.outputs.filter((o) => isVirtual(o.label));
  }

  get nearby() {
    return nearbyOutput(this.input, this.outputs, this.output.id);
  }

  get cable() {
    return isInterface(this.input?.label);
  }

  get #pair() {
    return `${this.input?.label} → ${this.output.label}`;
  }

  async #devicesChanged() {
    const before = this.output.label;
    const copyBefore = this.copy?.id;
    await this.refresh();
    if (this.copy?.id !== copyBefore) await this.#sendCopy();
    if (this.output.label === before) return;
    if (this.state === 'asking') this.#admit(); // може, саме навушників і бракувало
    // Навушники висмикнули, і звук пішов би в динаміки поруч із мікрофоном.
    else if (this.state === 'on' && risk(this.input.label, this.output.label) === 'ask') this.turnOff(`Звук тепер іде в «${this.output.label}». Щоб не засвистіло, гітару вимкнено. Увімкни ще раз, якщо це навушники.`);
  }

  async chooseOutput(id) {
    const picked = this.outputs.find((o) => o.id === id);
    store.set({ output: picked ? { id: picked.id, label: picked.label } : null });
    await this.refresh();
    if (this.state === 'on' || this.state === 'asking') this.#admit();
  }

  async chooseInput(id) {
    const picked = this.inputs.find((d) => d.id === id);
    store.set({ input: picked ? { id: picked.id, label: picked.label } : null });
    if (this.state === 'off' || this.state === 'error') this.#emit('change');
    else await this.turnOn();
  }

  chooseChannel(channel) {
    store.set({ channel });
    this.send('channel', channel);
    this.#emit('change');
  }

  /** Копія того самого звуку в ще один вихід: туди, де його візьме програма запису. */
  async chooseCopy(id) {
    const picked = this.outputs.find((o) => o.id === id);
    store.set({ copy: picked ? { id: picked.id, label: picked.label } : null });
    this.copy = picked ?? null;
    if (this.ctx) await this.#sendCopy();
    else if (this.copy) await this.ready(); // копія вмикається разом зі звуком
    this.#emit('change');
  }

  async #sendCopy() {
    this.copyCtx?.close();
    this.copyCtx = null;
    this.copyError = '';
    if (!this.ctx || !this.copy) return;
    try {
      this.tap ??= new MediaStreamAudioDestinationNode(this.ctx, { channelCount: 2 });
      this.node.connect(this.tap, 1);
      const ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: this.ctx.sampleRate, sinkId: this.copy.id });
      this.copyCtx = ctx;
      ctx.createMediaStreamSource(this.tap.stream).connect(ctx.destination);
      await ctx.resume();
    } catch (err) {
      this.copyError = `Не вдалося надіслати копію в «${this.copy.label}»: ${err.message}`;
    }
  }

  // ——— Гітара ———

  /** Увімкнути гітару. Якщо пара «вхід — вихід» небезпечна, спершу питаємо. */
  async turnOn() {
    const attempt = ++this.attempt;
    this.#release();
    this.#set({ state: 'starting', message: '', denied: false });
    try {
      await this.ready();
      if (!(await window.desktop.askMicrophone())) throw new DOMException('denied', 'NotAllowedError');
      await this.refresh();
      const { input } = store.settings;
      const wanted = (input && (this.inputs.find((d) => d.id === input.id) ?? this.inputs.find((d) => d.label === input.label))) ?? this.inputs.find((d) => isInterface(d.label));
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(wanted ? { deviceId: { exact: wanted.id } } : {}),
          channelCount: { ideal: 2 },
          echoCancellation: false, // ці три «покращення» для дзвінків псують звук гітари
          noiseSuppression: false,
          autoGainControl: false,
          latency: { ideal: 0 },
        },
      });
      await this.refresh(); // назви пристроїв з'являються лише після дозволу
      if (attempt !== this.attempt) return stream.getTracks().forEach((t) => t.stop());
      this.#plug(stream);
      this.#admit();
    } catch (err) {
      if (attempt !== this.attempt) return;
      this.#set({ state: 'error', denied: err.name === 'NotAllowedError', message: MESSAGES[err.name] ?? `Не вдалося ввімкнути гітару: ${err.message}` });
    }
  }

  #plug(stream) {
    const [track] = stream.getAudioTracks();
    const { deviceId, latency } = track.getSettings();
    this.stream = stream;
    this.inputLatency = latency ?? 0.01;
    this.input = this.inputs.find((d) => d.id === deviceId) ?? { id: deviceId, label: clean(track.label) || 'Мікрофон' };
    this.source = this.ctx.createMediaStreamSource(stream);
    this.source.connect(this.node, 0, 0);
    this.send('trim', this.trim);
    this.send('patience', this.cable ? 4 : 1.3);
    track.addEventListener('ended', () => {
      if (this.stream !== stream) return;
      const { label } = this.input;
      this.#release();
      this.#set({ state: 'error', message: `«${label}» відключився. Перевір кабель і ввімкни гітару ще раз.` });
    });
  }

  /** Чи можна вже пускати гітару в навушники. sure — людина сказала, що навушники вдягнено. */
  #admit(sure = false) {
    const safe = risk(this.input.label, this.output.label) === 'safe';
    if (sure) store.set({ allowed: this.#pair });
    const open = safe || store.settings.allowed === this.#pair;
    this.send('live', open);
    this.#set({ state: open ? 'on' : 'asking', message: '' });
  }

  confirmHeadphones() {
    if (this.state === 'asking') this.#admit(true);
  }

  turnOff(message = '') {
    this.attempt++;
    this.#release();
    this.#set({ state: 'off', message });
  }

  #release() {
    this.send('live', false);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.source?.disconnect();
    this.stream = null;
    this.source = null;
    this.input = null;
  }

  // ——— Тюнер ———

  /** Тюнер відкрито чи закрито. */
  tune(on) {
    this.tuning = on;
    this.send('tune', on);
    this.#emit('change');
  }

  /** Гітару чує лише тюнер. Тоді й мікрофон не засвистить. Запис важливіший за тишу. */
  get hushed() {
    return this.tuning && !store.settings.tunerSound && !this.recording;
  }

  // ——— Рівень входу ———

  get trim() {
    return store.settings.trims[this.input?.label] ?? 0;
  }

  setTrim(db) {
    if (!this.input) return;
    store.set({ trims: { ...store.settings.trims, [this.input.label]: Math.round(db) } });
    this.send('trim', this.trim);
    this.#emit('change');
  }

  /** Послухати кілька секунд сильної гри й виставити рівень. Повертає 'ok' | 'silent' | 'clip'. */
  async findLevel(seconds = 5) {
    this.levelPeak = 0;
    this.#set({ levelling: true });
    await new Promise((r) => setTimeout(r, seconds * 1000));
    this.#set({ levelling: false });
    if (!this.input || this.levelPeak < 0.003) return 'silent';
    if (this.levelPeak >= 0.985) return 'clip';
    this.setTrim(trimFor(this.levelPeak));
    return 'ok';
  }

  // ——— Звук ———

  /** Крутять ручку. */
  turn(block, patch) {
    store.turn(block, patch);
    this.send('turn', store.params);
    this.#emit('change');
  }

  /** Інший звук цілком. */
  choose(id) {
    store.choose(id);
    this.send('swap', store.params);
    if (this.demo) this.#startDemo().catch(() => {});
    this.#emit('change');
  }

  setVolume(volume) {
    store.set({ volume });
    this.send('volume', volumeGain(volume));
  }

  async toggleDemo() {
    if (this.demo) return this.stopDemo();
    this.demoComing = this.ready().then(() => this.#startDemo());
    try {
      await this.demoComing;
    } catch (err) {
      this.#set({ message: `Не вдалося ввімкнути приклад: ${err.message}` });
    } finally {
      this.demoComing = null;
    }
  }

  async #startDemo() {
    const turn = ++this.demoTurn;
    const { sampleRate } = this.ctx;
    const wave = await compute('riff', { name: store.sound.riff, rate: sampleRate });
    if (turn !== this.demoTurn) return; // поки рахували, вибрали інший звук або натиснули «Зупинити»
    this.stopDemo();
    const buffer = this.ctx.createBuffer(1, wave.length + Math.round(0.8 * sampleRate), sampleRate); // пауза перед повтором
    buffer.copyToChannel(wave, 0);
    this.demo = new AudioBufferSourceNode(this.ctx, { buffer, loop: true });
    this.demo.connect(this.node, 0, 1);
    this.demo.start();
    this.#emit('change');
  }

  stopDemo() {
    this.demoTurn++;
    this.demo?.stop();
    this.demo?.disconnect();
    this.demo = null;
    this.#emit('change');
  }

  /** Скільки минає від удару по струні до навушників, секунди. Приблизно: точно знає лише сам пристрій. */
  get delay() {
    return this.state === 'on' ? this.inputLatency + this.ctx.baseLatency + this.ctx.outputLatency : null;
  }

  // ——— Запис ———

  get recordedSeconds() {
    return this.recording ? this.recording.frames / this.ctx.sampleRate : 0;
  }

  /** Чи є що записувати: гітара або приклад. */
  get sounding() {
    return this.state === 'on' || Boolean(this.demo);
  }

  /**
   * Почати запис. Без line — усе, що чути, в папку записів. line: { folder, begin } — сама гітара в теку трека;
   * begin запускає барабани й повертає номер семпла, з якого писати.
   */
  async record(line = null) {
    if (this.recording || this.busy) return false;
    await this.demoComing?.catch(() => {}); // приклад щойно ввімкнули, і він ось-ось зазвучить
    if (!this.sounding) await this.turnOn();
    if (!this.sounding) return false; // спершу треба відповісти на запитання чи виправити вхід
    this.busy = true;
    try {
      const sound = store.sound.title;
      await window.desktop.recordings.start(sound, this.ctx.sampleRate, line?.folder);
      this.recording = { sound, frames: 0, line: Boolean(line) };
      this.recordError = '';
      this.send('record', line ? { what: 'guitar', from: await line.begin() } : { what: 'all' });
    } catch (err) {
      if (this.recording) await window.desktop.recordings.stop().catch(() => {});
      this.recording = null;
      this.recordError = `Не вдалося почати запис: ${err.message}`;
    } finally {
      this.busy = false;
      this.#emit('change');
    }
    return Boolean(this.recording);
  }

  /** Повертає { name, seconds } або null, якщо записувати було нічого. */
  async stopRecording() {
    if (!this.recording || this.busy) return null;
    this.busy = true;
    const { line } = this.recording;
    try {
      const last = new Promise((r) => (this.recorded = r));
      this.send('record', false);
      await last; // останній шматок уже пішов у файл
      this.recording = null;
      const done = await window.desktop.recordings.stop();
      if (done && !line) this.#emit('saved', done);
      return done;
    } catch (err) {
      this.recordError = `Запис зупинився з помилкою: ${err.message}`;
      return null;
    } finally {
      this.recording = null;
      this.busy = false;
      this.#emit('change');
    }
  }

  /** Покласти готовий звук у папку записів одним файлом. */
  async export(title, { left, right }) {
    this.busy = true;
    try {
      await window.desktop.recordings.start(title, this.ctx.sampleRate);
      const size = 65536;
      for (let from = 0; from < left.length; from += size) {
        const n = Math.min(size, left.length - from);
        const piece = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) (piece[2 * i] = left[from + i]), (piece[2 * i + 1] = right[from + i]);
        window.desktop.recordings.piece(piece);
      }
      const done = await window.desktop.recordings.stop();
      if (done) this.#emit('saved', done);
      return done;
    } finally {
      this.busy = false;
    }
  }

  #recordFailed({ full, done }) {
    const line = this.recording?.line;
    this.send('record', false);
    this.recording = null;
    this.recordError = `${full ? 'На диску скінчилося місце' : 'Файл не вдалося дописати'}, тому запис зупинено.${done ? ' Те, що встигло записатися, збережено.' : ''}`;
    if (line) this.#emit('failed', { done });
    else if (done) this.#emit('saved', done);
    this.#emit('change');
  }
}
