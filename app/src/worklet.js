// Звуковий потік апки: гітара заходить, проходить ланцюжок і виходить у навушники, у копію й у запис.
// Поруч грають барабани й раніше записані лінії.

import { BLOCK, Chain } from './dsp/chain.js';
import { Drums } from './dsp/drums.js';
import { dbToGain, Smooth } from './dsp/filters.js';
import { ChannelPicker, HowlDetector, Limiter } from './dsp/guard.js';

const PIECE = 4096; // кадрів в одному шматку запису
const EAR = 2048; // семплів в одному шматку для тюнера
const METER = 12; // блоків між показами рівня: близько 30 разів на секунду

class Processor extends AudioWorkletProcessor {
  constructor({ processorOptions: { params, hush } }) {
    super();
    this.chain = new Chain(sampleRate);
    this.chain.set(params, 'now');
    this.picker = new ChannelPicker();
    this.howl = new HowlDetector(sampleRate);
    this.headphones = new Limiter(sampleRate, 0.95);
    this.tape = new Limiter(sampleRate, 0.95); // для запису гітари разом із барабанами
    this.drums = new Drums(sampleRate);
    this.live = new Smooth(0, sampleRate, 30); // чи чути гітару
    this.open = new Smooth(hush ? 0 : 1, sampleRate, 30); // тюнер слухає гітару в тиші
    this.trim = new Smooth(1, sampleRate, 30); // рівень входу
    this.ear = null; // шматок голої гітари для тюнера
    this.eared = 0;
    this.volume = new Smooth(1, sampleRate, 20);
    this.mono = new Float32Array(BLOCK);
    this.left = new Float32Array(BLOCK);
    this.right = new Float32Array(BLOCK);
    this.backLeft = new Float32Array(BLOCK); // барабани й лінії
    this.backRight = new Float32Array(BLOCK);
    this.piece = null;
    this.filled = 0;
    this.taking = null; // { what: 'all' | 'guitar', from: з якого семпла }
    this.blocks = 0;
    this.peaks = [0, 0];
    this.outPeak = 0;
    this.port.onmessage = ({ data }) => this.#hear(data);
  }

  #hear({ type, value }) {
    if (type === 'turn' || type === 'swap') this.chain.set(value, type);
    else if (type === 'live') {
      this.live.goal = value ? 1 : 0;
      this.howl.reset();
    } else if (type === 'hush') {
      this.open.goal = value ? 0 : 1;
      this.howl.reset();
    } else if (type === 'tune') {
      this.ear = value ? new Float32Array(EAR) : null;
      this.eared = 0;
    } else if (type === 'trim') this.trim.goal = dbToGain(value);
    else if (type === 'volume') this.volume.goal = value;
    else if (type === 'channel') this.picker.choice = value;
    else if (type === 'patience') this.howl.patience = value;
    else if (type === 'kit') this.drums.setKit(value);
    else if (type === 'plan') this.drums.set(value);
    else if (type === 'roll') this.drums.start(value);
    else if (type === 'finish') this.drums.finish(value);
    else if (type === 'halt') this.drums.hush();
    else if (type === 'record') {
      if (value) {
        this.piece = new Float32Array(PIECE * 2);
        this.filled = 0;
        this.taking = value;
      } else if (this.taking) {
        this.taking = null;
        this.#flush();
        this.port.postMessage({ type: 'recorded' });
      }
    }
  }

  #flush() {
    const data = this.filled === PIECE ? this.piece : this.piece.slice(0, this.filled * 2);
    if (this.filled) this.port.postMessage({ type: 'piece', data: data.buffer }, [data.buffer]);
    this.piece = this.taking ? new Float32Array(PIECE * 2) : null;
    this.filled = 0;
  }

  #take(left, right, n) {
    for (let i = Math.max(0, (this.taking.from ?? 0) - currentFrame); i < n; i++) {
      this.piece[2 * this.filled] = left[i];
      this.piece[2 * this.filled + 1] = right[i];
      if (++this.filled === PIECE) this.#flush();
    }
  }

  /** Тюнеру — гітара просто з кабелю: ефекти змінюють висоту. */
  #listen(guitar, n) {
    for (let i = 0; i < n; i++) {
      this.ear[this.eared] = guitar[i];
      if (++this.eared < EAR) continue;
      this.port.postMessage({ type: 'ear', data: this.ear.slice() });
      this.eared = 0;
    }
  }

  process([guitar, demo, lines], [main, copy]) {
    const n = BLOCK;
    const { mono, left, right, backLeft, backRight } = this;
    if (guitar.length) {
      const picked = this.picker.pick(guitar, n);
      for (let c = 0; c < guitar.length; c++) {
        let peak = this.peaks[c];
        for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(guitar[c][i]));
        this.peaks[c] = peak;
      }
      if (this.ear) this.#listen(picked, n);
      if (this.live.goal && this.open.goal && this.howl.process(picked, n)) {
        this.live.goal = 0; // спершу тиша, потім пояснення
        this.port.postMessage({ type: 'howl' });
      }
      for (let i = 0; i < n; i++) mono[i] = picked[i] * this.trim.next() * this.live.next() * this.open.next();
    } else mono.fill(0);

    this.chain.process(mono, left, right, n, demo[0] ?? null);

    // У копію для іншої програми йде сама гітара.
    copy[0].set(left);
    copy[1].set(right);

    if (lines.length) {
      backLeft.set(lines[0]);
      backRight.set(lines[1] ?? lines[0]);
    } else {
      backLeft.fill(0);
      backRight.fill(0);
    }
    const { step } = this.drums;
    this.drums.process(backLeft, backRight, n, currentFrame);
    if (this.drums.step !== step) this.port.postMessage({ type: 'step', ...this.drums.step });

    // Лінія трека — сама гітара; звичайний запис — усе, що чути. Гучність у навушниках не важить.
    const alone = this.taking?.what === 'guitar';
    if (alone) this.#take(left, right, n);
    for (let i = 0; i < n; i++) {
      left[i] += backLeft[i];
      right[i] += backRight[i];
      const [l, r] = alone ? [copy[0][i], copy[1][i]] : [left[i], right[i]];
      this.outPeak = Math.max(this.outPeak, Math.abs(l), Math.abs(r));
    }
    main[0].set(left);
    main[1].set(right);
    if (this.taking && !alone) {
      this.tape.process(left, right, n);
      this.#take(left, right, n);
    }
    left.set(main[0]);
    right.set(main[1]);
    for (let i = 0; i < n; i++) {
      const v = this.volume.next();
      left[i] *= v;
      right[i] *= v;
    }
    this.headphones.process(left, right, n);
    main[0].set(left);
    main[1].set(right);

    if (++this.blocks === METER) {
      this.port.postMessage({ type: 'meter', inputs: guitar.length ? this.peaks.slice(0, guitar.length) : [], channel: this.picker.channel, out: this.outPeak });
      this.blocks = 0;
      this.peaks = [0, 0];
      this.outPeak = 0;
    }
    return true;
  }
}

registerProcessor('kombik', Processor);
