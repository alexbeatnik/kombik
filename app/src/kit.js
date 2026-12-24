// Звуки барабанів. Файлів немає: кожен барабан рахується з коливань і шуму, а потім звучить у невеликій кімнаті.

import { Biquad } from './dsp/filters.js';
import { Reverb } from './dsp/space.js';

const TAU = 2 * Math.PI;

function noise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}

/** Звук завдовжки seconds: at(t, i) -> значення. */
function shape(rate, seconds, at) {
  const out = new Float32Array(Math.round(seconds * rate));
  const fade = Math.round(0.01 * rate);
  for (let i = 0; i < out.length; i++) out[i] = at(i / rate) * Math.min(1, (out.length - i) / fade);
  return out;
}
const fall = (t, time) => Math.exp(-t / time);

/** Тон, що швидко сповзає вниз: бочка й томи. */
function drop({ from, to, slide, decay, click, dirt = 1.4, seconds }) {
  return (rate, seed) => {
    const hiss = noise(seed);
    const beater = new Biquad('lowpass', 4200, 0.7, 0, rate);
    let phase = 0;
    return shape(rate, seconds, (t) => {
      phase += (TAU * (to + (from - to) * fall(t, slide))) / rate;
      const body = Math.tanh(Math.sin(phase) * dirt * fall(t, decay)) / Math.tanh(dirt);
      return body * Math.min(1, t / 0.0008) + beater.run(hiss()) * click * fall(t, 0.0035);
    });
  };
}

/** Малий: шкура (дві ноти) і пружина знизу (шум). */
function snare({ notes, skin, wires, time, bright, seconds = 0.5 }) {
  return (rate, seed) => {
    const hiss = noise(seed);
    const low = new Biquad('highpass', 900, 0.7, 0, rate);
    const top = new Biquad('peak', bright, 0.8, 7, rate);
    const roof = new Biquad('lowpass', 11000, 0.7, 0, rate);
    return shape(rate, seconds, (t) => {
      const bend = 1 + 0.35 * fall(t, 0.008);
      const tone = (Math.sin(TAU * notes[0] * bend * t) * fall(t, 0.075) + 0.6 * Math.sin(TAU * notes[1] * bend * t) * fall(t, 0.045)) * skin;
      return tone + roof.run(top.run(low.run(hiss()))) * wires * (0.65 * fall(t, time) + 0.35 * fall(t, 0.018));
    });
  };
}

const METAL = [205.3, 304.4, 369.6, 522.7, 800, 1131, 1483, 1879];
/** Тарілки: багато нот, що не складаються в акорд, і шипіння. */
function cymbal({ ring, hiss: amount, low, roof = 11000, decay, start = 0, seconds, pitch = 1 }) {
  return (rate, seed) => {
    const hiss = noise(seed);
    const cut = [new Biquad('highpass', low, 0.7, 0, rate), new Biquad('highpass', low, 0.7, 0, rate), new Biquad('lowpass', roof, 0.7, 0, rate)];
    return shape(rate, seconds, (t) => {
      let metal = 0;
      for (const f of METAL) metal += Math.sin(TAU * f * pitch * 3.1 * t + 1.6 * Math.sin(TAU * f * pitch * 1.83 * t));
      const x = (metal / METAL.length) * ring + hiss() * amount;
      return cut.reduce((v, f) => f.run(v), x) * (0.75 * fall(t, decay) + 0.25 * fall(t, 0.012)) * (start ? Math.min(1, t / start) : 1);
    });
  };
}

function clap(rate, seed) {
  const hiss = noise(seed);
  const band = [new Biquad('highpass', 750, 0.8, 0, rate), new Biquad('lowpass', 3600, 0.8, 0, rate), new Biquad('peak', 1250, 1.4, 8, rate)];
  return shape(rate, 0.4, (t) => {
    const hands = [0, 0.011, 0.023].reduce((s, at) => s + (t >= at ? fall(t - at, 0.004) : 0), 0) + (t >= 0.032 ? 0.75 * fall(t - 0.032, 0.075) : 0);
    return band.reduce((x, f) => f.run(x), hiss()) * hands;
  });
}
const rim = (f) => (rate, seed) => {
  const hiss = noise(seed);
  return shape(rate, 0.12, (t) => Math.sin(TAU * f * t) * fall(t, 0.012) + 0.6 * Math.sin(TAU * f * 2.71 * t) * fall(t, 0.006) + 0.4 * hiss() * fall(t, 0.0015));
};

/** Паличка об паличку: відлік перед записом. */
const STICK = { make: rim(2350), level: 0.42, room: 0.15 };
const LIVE = {
  kick: { make: drop({ from: 170, to: 54, slide: 0.022, decay: 0.15, click: 0.75, seconds: 0.6 }), level: 1, room: 0.12 },
  snare: { make: snare({ notes: [187, 331], skin: 0.75, wires: 0.62, time: 0.12, bright: 4200 }), level: 0.74, room: 0.5 },
  rim: { make: rim(1720), level: 0.42, room: 0.4 },
  clap: { make: clap, level: 0.55, room: 0.5 },
  high: { make: drop({ from: 250, to: 158, slide: 0.05, decay: 0.2, click: 0.3, dirt: 1.1, seconds: 0.7 }), level: 0.72, room: 0.45, side: -0.35 },
  low: { make: drop({ from: 150, to: 88, slide: 0.06, decay: 0.27, click: 0.3, dirt: 1.1, seconds: 0.9 }), level: 0.85, room: 0.4, side: 0.4 },
  hat: { make: cymbal({ ring: 0.8, hiss: 0.6, low: 5600, decay: 0.032, seconds: 0.2 }), level: 0.24, room: 0.12, side: 0.25 },
  open: { make: cymbal({ ring: 0.8, hiss: 0.6, low: 5000, decay: 0.26, seconds: 1 }), level: 0.27, room: 0.12, side: 0.25 },
  ride: { make: cymbal({ ring: 1, hiss: 0.12, low: 3000, roof: 9000, decay: 0.42, seconds: 1.4, pitch: 0.83 }), level: 0.22, room: 0.15, side: -0.3 },
  crash: { make: cymbal({ ring: 0.7, hiss: 0.8, low: 2400, decay: 0.75, start: 0.003, seconds: 2.4, pitch: 0.71 }), level: 0.42, room: 0.2, side: -0.25 },
  shaker: { make: cymbal({ ring: 0, hiss: 1, low: 4600, roof: 9500, decay: 0.045, start: 0.018, seconds: 0.25 }), level: 0.2, room: 0.15, side: 0.3 },
  stick: STICK,
};
const VOICES = {
  live: LIVE,
  soft: {
    ...LIVE,
    kick: { make: drop({ from: 110, to: 50, slide: 0.03, decay: 0.17, click: 0.22, dirt: 0.9, seconds: 0.6 }), level: 0.85, room: 0.18 },
    snare: { make: snare({ notes: [203, 352], skin: 0.5, wires: 0.6, time: 0.16, bright: 3000 }), level: 0.46, room: 0.6 },
    hat: { ...LIVE.hat, level: 0.19 },
    crash: { ...LIVE.crash, level: 0.3 },
  },
  electro: {
    ...LIVE,
    kick: { make: drop({ from: 128, to: 46, slide: 0.03, decay: 0.34, click: 0.35, dirt: 1.8, seconds: 1.1 }), level: 1, room: 0 },
    snare: { make: snare({ notes: [178, 334], skin: 0.9, wires: 0.7, time: 0.09, bright: 6500 }), level: 0.66, room: 0.08 },
    clap: { make: clap, level: 0.6, room: 0.2 },
    hat: { make: cymbal({ ring: 1, hiss: 0.15, low: 7000, decay: 0.025, seconds: 0.15 }), level: 0.24, room: 0, side: 0.15 },
    open: { make: cymbal({ ring: 1, hiss: 0.15, low: 6400, decay: 0.2, seconds: 0.8 }), level: 0.26, room: 0, side: 0.15 },
  },
};

/** Поставити барабан у кімнату й на своє місце між лівим і правим вухом. */
function place(dry, { level, room, side = 0 }, rate) {
  const n = Math.ceil((dry.length + (room ? 0.3 * rate : 0)) / 128) * 128;
  const [left, right] = [new Float32Array(n), new Float32Array(n)];
  left.set(dry);
  right.set(dry);
  if (room) {
    const reverb = new Reverb(rate);
    reverb.set({ on: true, size: 12, mix: room * 55 });
    reverb.jump();
    for (let i = 0; i < n; i += 128) reverb.process(left.subarray(i, i + 128), right.subarray(i, i + 128), 128);
  }
  let top = 0;
  for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(left[i]), Math.abs(right[i]));
  const [gl, gr] = [1 - Math.max(0, side), 1 + Math.min(0, side)].map((g) => (g * level) / top);
  for (let i = 0; i < n; i++) {
    const end = Math.min(1, (n - i) / 256);
    left[i] *= gl * end;
    right[i] *= gr * end;
  }
  return { left, right };
}

const cache = new Map();

/** Готові звуки набору: { kick: { left, right }, … }. Найгучніший удар сягає одиниці. */
export function renderKit(id, rate) {
  const key = `${id}:${rate}`;
  if (!cache.has(key)) cache.set(key, Object.fromEntries(Object.entries(VOICES[id]).map(([name, v], i) => [name, place(v.make(rate, 7919 * (i + 1)), v, rate)])));
  return cache.get(key);
}
