// Трек: барабани й лінії гітари, що грають разом. Тут лише дані й час, без звуку.

import { cleanName } from './names.js';
import { barSeconds, DRUMS, KITS, rhythmOf } from './rhythms.js';

/** Лінію починаємо писати на мить раніше за «раз»: інакше поспішний перший удар лишився б без початку. */
export const LEAD = 0.2;
export const TEMPO = { min: 40, max: 220 };
export const EVERY = [0, 4, 8]; // перебивка: ніколи або раз на стільки тактів
export const ENDS = [0, 4, 8, 12, 16, 24, 32, 48, 64]; // де закінчити трек; 0 — вирішить сам
const MOST = 64; // тактів в одному колі
export const TIMES = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 20, 24, 32]; // скільки разів зіграти коло; 0 — без кінця
/** Коло стихає на мить раніше за риску: під самий його кінець уже підмішано початок наступного (див. loop.js). */
const EARLY = 0.03;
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

/** Що лишили від лінії, секунди її файлу: from — звідки, to — доки; 0 — до кінця. */
export const SHORTEST = 0.1;
function cutOf(l) {
  const seconds = number(l.seconds, 0, 36000, 0);
  const [from, to] = [number(l.from, 0, seconds, 0), number(l.to, 0, seconds, 0)];
  return (to || seconds) - from < SHORTEST ? { from: 0, to: 0 } : { from, to };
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
        ...cutOf(l),
        id: String(l.id), file: l.file, title: String(l.title || 'Гітара'),
        at: number(l.at, 0, 36000, 0), // з якої секунди музики
        seconds: number(l.seconds, 0, 36000, 0),
        shift: Math.round(number(l.shift, -400, 400, 0)), // мс: більше — пізніше
        level: number(l.level, 0, 100, 70),
        mute: Boolean(l.mute),
        loop: Math.round(number(l.loop, 0, MOST, 0)), // скільки тактів крутити по колу; 0 — зіграти один раз
        times: TIMES.includes(l.times) ? l.times : 0,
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

/** Коли в музиці лінія стихає, з огляду на обрізане. */
export const lineEnd = (line) => lineStart(line) + (line.to || line.seconds);
/** З якого свого такту крутиться зациклена лінія: якщо початок відрізано, перші такти вже ні до чого. */
export const firstBar = (track, line) => Math.max(0, Math.floor(((line.from || 0) - LEAD) / barOf(track) + 0.12));

/** Скільки цілих тактів у зіграному: зупинити запис точно на рисці нікому не вдається. */
export const wholeBars = (track, line) => Math.min(MOST, Math.max(1, Math.round((lineEnd(line) - line.at) / barOf(track)) - firstBar(track, line)));

/** Обрізати лінію: повертає зміни. Коло підлаштовується, якщо людина не вибрала його довжину сама. */
export function cutLine(track, line, from, to) {
  const cut = cutOf({ seconds: line.seconds, from, to: to >= line.seconds - 0.005 ? 0 : to });
  if (!line.loop) return cut;
  const [before, now] = [line, { ...line, ...cut }].map((l) => wholeBars(track, l));
  return { ...cut, loop: line.loop > before ? line.loop : line.loop === before ? now : Math.min(line.loop, now) };
}

const heard = (track) => track.lines.filter((l) => !l.mute);
/** Зациклена, і скільки разів грати, не сказано. */
export const isForever = (line) => line.loop > 0 && !line.times;
const loops = (track) => heard(track).filter(isForever);
/** З якого такту трека крутиться коло. */
const loopFrom = (track, l) => Math.round(l.at / barOf(track)) + firstBar(track, l);
/** Коли лінія дограє сама, секунди музики. Зациклена без кінця — ніколи. */
export function lineStops(track, l) {
  if (!l.loop) return lineEnd(l);
  return l.times ? lineStart(l) + LEAD + (firstBar(track, l) + l.loop * l.times) * barOf(track) - EARLY : Infinity;
}
/** Коли дограє все, що має свій кінець, секунди. */
export const trackSeconds = (track) => heard(track).reduce((m, l) => (isForever(l) ? m : Math.max(m, lineStops(track, l))), 0);
/** Чути лише зациклене без кінця, і кінця не призначено: грає, доки не зупинять. */
export const isEndless = (track) => !track.bars && loops(track).length > 0 && !trackSeconds(track);

/** Скільки цілих тактів займає трек. Крихту після риски за новий такт не вважаємо. */
export function trackBars(track) {
  if (track.bars && loops(track).length) return track.bars;
  // Коло без кінця має прозвучати хоч раз, а з лічбою — усі рази.
  return Math.max(1, ...heard(track).map((l) => (l.loop ? loopFrom(track, l) + l.loop * (l.times || 1) : Math.ceil(lineEnd(l) / barOf(track) - 0.12))));
}

/** Для нескінченного трека: { start, bars } — з якого такту крутяться всі кола і через скільки все збігається. */
export function cycleOf(track, least = 1) {
  const all = loops(track);
  const common = (a, b) => (b ? common(b, a % b) : a);
  let bars = all.reduce((m, l) => (m * l.loop) / common(m, l.loop), 1);
  if (bars > MOST) bars = Math.max(...all.map((l) => l.loop));
  return { start: Math.max(0, ...all.map((l) => loopFrom(track, l))), bars: bars * Math.ceil(least / bars) };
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
