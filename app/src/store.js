// Налаштування й власні звуки, зберігаються на цьому комп'ютері.

import { complete, same } from './params.js';
import { presetOf, PRESETS } from './presets.js';
import { completeTrack, newTrack } from './tracks.js';

const KEY = 'kombik.v1';
const SETTINGS = {
  input: null, // { id, label } або null — вибрати самостійно
  channel: 'auto', // 'auto' | '0' | '1'
  output: null, // null — куди вирішить система
  copy: null, // куди ще надсилати звук для програми запису
  trims: {}, // рівень входу для кожного пристрою, дБ
  volume: 70,
  shifts: {}, // на скільки мс людина підсувала лінії для кожної пари «вхід → вихід»
  tuning: 'standard', // стрій у тюнері
  tunerSound: false, // чути гітару, поки відкрито тюнер
  allowed: null, // пара «вхід → вихід», для якої сказали, що навушники вдягнено
};

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {}; // збережене зіпсоване: починаємо спочатку
  }
}

const saved = load();
const data = {
  settings: { ...SETTINGS, ...saved.settings },
  mine: (Array.isArray(saved.mine) ? saved.mine : []).filter((s) => s?.id && s.title).map((s) => ({ id: String(s.id), title: String(s.title), riff: presetOf(s.base)?.riff ?? 'riff', base: s.base, params: complete(s.params) })),
  current: saved.current ?? PRESETS[0].id,
  params: null,
  tracks: (Array.isArray(saved.tracks) ? saved.tracks : []).map(completeTrack).filter(Boolean),
  track: saved.track ?? null,
};
const save = () => localStorage.setItem(KEY, JSON.stringify(data));

/** Звук за назвою: готовий або власний. */
const soundOf = (id) => presetOf(id) ?? data.mine.find((s) => s.id === id);
if (!soundOf(data.current)) data.current = PRESETS[0].id;
data.params = saved.params ? complete(saved.params) : complete(soundOf(data.current).params);

export const store = {
  get settings() {
    return data.settings;
  },
  set(patch) {
    Object.assign(data.settings, patch);
    save();
  },
  get mine() {
    return data.mine;
  },
  get sound() {
    return soundOf(data.current);
  },
  get params() {
    return data.params;
  },
  /** Чи крутили ручки після вибору звуку. */
  get changed() {
    return !same(data.params, soundOf(data.current).params);
  },
  choose(id) {
    data.current = id;
    data.params = complete(soundOf(id).params);
    save();
  },
  turn(block, patch) {
    data.params = { ...data.params, [block]: { ...data.params[block], ...patch } };
    save();
  },
  isMine: (id) => data.mine.some((s) => s.id === id),
  /** Зберегти теперішні ручки як свій звук. */
  keep(title) {
    const from = soundOf(data.current);
    const sound = { id: `mine-${Date.now().toString(36)}`, title, base: from.base ?? from.id, riff: from.riff, params: complete(data.params) };
    data.mine.push(sound);
    data.current = sound.id;
    save();
    return sound;
  },
  /** Оновити власний звук теперішніми ручками. */
  update() {
    const sound = data.mine.find((s) => s.id === data.current);
    if (sound) sound.params = complete(data.params);
    save();
  },
  remove(id) {
    const i = data.mine.findIndex((s) => s.id === id);
    if (i < 0) return;
    data.mine.splice(i, 1);
    if (data.current === id) this.choose(PRESETS[0].id);
    save();
  },

  // ——— Треки ———
  get tracks() {
    return data.tracks;
  },
  /** Відкритий трек. Якщо жодного немає, робимо перший. */
  get track() {
    let track = data.tracks.find((t) => t.id === data.track) ?? data.tracks.at(-1);
    if (!track) data.tracks.push((track = newTrack(data.tracks)));
    data.track = track.id;
    return track;
  },
  addTrack() {
    const track = newTrack(data.tracks);
    data.tracks.push(track);
    data.track = track.id;
    save();
  },
  openTrack(id) {
    data.track = id;
    save();
  },
  editTrack(patch) {
    Object.assign(this.track, patch);
    save();
  },
  removeTrack(id) {
    data.tracks = data.tracks.filter((t) => t.id !== id);
    save();
  },
  editLine(id, patch) {
    Object.assign(this.track.lines.find((l) => l.id === id), patch);
    save();
  },
};
