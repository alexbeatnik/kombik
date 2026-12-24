// Трек: барабани й лінії гітари, що грають разом. Тут лише дані й час, без звуку.

import { cleanName } from './names.js';
import { barSeconds, DRUMS, KITS, rhythmOf } from './rhythms.js';

/** Лінію починаємо писати на мить раніше за «раз»: інакше поспішний перший удар лишився б без початку. */
export const LEAD = 0.2;
export const TEMPO = { min: 40, max: 220 };
export const EVERY = [0, 4, 8]; // перебивка: ніколи або раз на стільки тактів
export const ENDS = [0, 4, 8, 12, 16, 24, 32, 48, 64]; // де закінчити трек; 0 — вирішить сам
const MOST = 64; // тактів в одному колі
const FORCES = /^[Xxo.]+$/;

const number = (v, min, max, spare) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : spare);
/** Гучність лінії чи барабанів: 70 — як записано, 100 — удвічі гучніше. */
export const levelGain = (level) => (level / 70) ** 2;

const rowsOf = (rows, steps) => {
  const good = Object.entries(rows ?? {}).filter(([id, row]) => DRUMS.some((d) => d.id === id) && typeof row === 'string' && row.length === steps && FORCES.test(row));
  return good.length ? Object.fromEntries(good) : null;
};

function completeDrums(d = {}) {
  const rhythm = rhythmOf(d?.rhythm) ?? rhythmOf('rock');
  return {
    on: d?.on !== false,
    rhythm: rhythm.id,
    kit: KITS.some((k) => k.id === d?.kit) ? d.kit : rhythm.kit,
    level: number(d?.level, 0, 100, 70),
    every: EVERY.includes(d?.every) ? d.every : 4,
    rows: rowsOf(d?.rows, rhythm.steps), // null — малюнок ритму не чіпали
  };
}

/** Зі збереженого, хай навіть зіпсованого, зробити справний трек. Без назви чи теки — null. */
export function completeTrack(t) {
  const folder = cleanName(t?.folder ?? '', '');
  if (!t?.id || !folder) return null;
  const drums = completeDrums(t.drums);
  return {
    id: String(t.id),
    title: String(t.title || folder).slice(0, 60),
    folder,
    bpm: Math.round(number(t.bpm, TEMPO.min, TEMPO.max, rhythmOf(drums.rhythm).bpm)),
    bars: ENDS.includes(t.bars) ? t.bars : 0,
    drums,
    lines: (Array.isArray(t.lines) ? t.lines : [])
      .filter((l) => l?.id && typeof l.file === 'string' && l.file)
      .map((l) => ({
        id: String(l.id), file: l.file, title: String(l.title || 'Гітара'),
        at: number(l.at, 0, 36000, 0), // з якої секунди музики
        seconds: number(l.seconds, 0, 36000, 0),
        shift: Math.round(number(l.shift, -400, 400, 0)), // мс: більше — пізніше
        level: number(l.level, 0, 100, 70),
        mute: Boolean(l.mute),
        loop: Math.round(number(l.loop, 0, MOST, 0)), // скільки тактів крутити по колу; 0 — зіграти один раз
        pair: typeof l.pair === 'string' ? l.pair : '', // «вхід → вихід», через які записано
      })),
  };
}

export function newTrack(tracks) {
  let n = 1;
  while (tracks.some((t) => t.title === `Трек ${n}` || t.folder === `Трек ${n}`)) n++;
  return completeTrack({ id: `track-${Date.now().toString(36)}-${n}`, title: `Трек ${n}`, folder: `Трек ${n}` });
}

/** Що грати драм-машині: те, що розуміє dsp/drums.js. */
export function planOf({ bpm, drums }) {
  const { steps, beats, swing, rows, fill } = rhythmOf(drums.rhythm);
  return { steps, beats, swing, bpm, rows: drums.rows ?? rows, fill, every: drums.every, gain: drums.on ? levelGain(drums.level) : 0 };
}
export const barOf = (track) => barSeconds(rhythmOf(track.drums.rhythm).beats, track.bpm);

/** Коли в музиці звучить перший семпл файлу лінії, секунди. Може бути й перед початком. */
export const lineStart = (line) => line.at - LEAD + line.shift / 1000;

/** Скільки цілих тактів у зіграному: зупинити запис точно на рисці нікому не вдається. */
export const wholeBars = (track, line) => Math.min(MOST, Math.max(1, Math.round((lineStart(line) + line.seconds - line.at) / barOf(track))));

const heard = (track) => track.lines.filter((l) => !l.mute);
const loops = (track) => heard(track).filter((l) => l.loop);
/** Коли закінчується те, що грає один раз, секунди. */
export const trackSeconds = (track) => heard(track).reduce((m, l) => (l.loop ? m : Math.max(m, lineStart(l) + l.seconds)), 0);
/** Чути лише зациклене, і кінця не призначено: грає, доки не зупинять. */
export const isEndless = (track) => !track.bars && loops(track).length > 0 && !trackSeconds(track);

/** Скільки цілих тактів займає трек. Крихту після риски за новий такт не вважаємо. */
export function trackBars(track) {
  if (track.bars && loops(track).length) return track.bars;
  const once = Math.ceil(trackSeconds(track) / barOf(track) - 0.12);
  return Math.max(1, once, ...loops(track).map((l) => Math.round(l.at / barOf(track)) + l.loop)); // коло має прозвучати хоч раз
}

/** Для нескінченного трека: { start, bars } — з якого такту крутяться всі кола і через скільки все збігається. */
export function cycleOf(track, least = 1) {
  const all = loops(track);
  const common = (a, b) => (b ? common(b, a % b) : a);
  let bars = all.reduce((m, l) => (m * l.loop) / common(m, l.loop), 1);
  if (bars > MOST) bars = Math.max(...all.map((l) => l.loop));
  return { start: Math.max(0, ...all.map((l) => Math.round(l.at / barOf(track)))), bars: bars * Math.ceil(least / bars) };
}

/** Скільки тактів зводити у файл. Нескінченному даємо щонайменше шістнадцять. */
export function mixBars(track) {
  if (!isEndless(track)) return trackBars(track);
  const { start, bars } = cycleOf(track, 16);
  return start + bars;
}

/** Поставити або прибрати удар. */
export function toggleHit(rows, drum, step, steps) {
  const row = rows[drum] ?? '.'.repeat(steps);
  return { ...rows, [drum]: row.slice(0, step) + (row[step] === '.' ? 'x' : '.') + row.slice(step + 1) };
}
/** Темп за проміжками між клацаннями, мс. Менше двох клацань — null. */
export function tapTempo(times) {
  const gaps = times.slice(1).map((t, i) => t - times[i]).slice(-6);
  if (!gaps.length) return null;
  return Math.round(number(60000 / (gaps.reduce((s, g) => s + g, 0) / gaps.length), TEMPO.min, TEMPO.max, 100));
}
