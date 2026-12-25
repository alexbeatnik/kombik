// Трек: драм-машина згори, під нею лінії гітари, що грають разом.

import { DRUMS, KITS, RHYTHMS, rhythmOf } from './rhythms.js';
import { store } from './store.js';
import { trimmer } from './trimmer.js';
import { barOf, cycleOf, ENDS, EVERY, firstBar, isEndless, isForever, LEAD, lineStart, lineStops, planOf, tapTempo, TEMPO, TIMES, toggleHit, trackBars, wholeBars } from './tracks.js';
import { choice, clock, exact, h, icon, picker } from './ui.js';
import { paintWave } from './wave.js';

const FEWEST = 8; // скільки тактів видно в короткому треку
const NUDGE = 10; // мс за одне натискання
const STICKY = 8; // пікселів: ближче до риски край прилипає сам
/** 1 такт, 2 такти, 5 тактів, 21 такт */
const count = (n, one, few, many) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many}`;
const inBars = (n) => count(n, 'такт', 'такти', 'тактів');
const inTimes = (n) => (n ? count(n, 'раз', 'рази', 'разів') : 'без кінця');

export function trackScreen(engine, go, studio) {
  // ——— Шапка трека ———
  const name = h('input', { type: 'text', class: 'track-name', maxlength: '60', 'aria-label': 'Назва трека', onchange: rename });
  const others = picker('Відкрити трек', (id) => studio.open(id));
  const listenText = h('span', {});
  const listenIcon = h('span', { class: 'slot' });
  const listen = h('button', { type: 'button', onclick: () => (studio.mode === 'track' ? studio.stop() : studio.play()) }, listenIcon, listenText);
  const mix = h('button', { type: 'button', class: 'primary', onclick: mixdown });
  const add = h('button', { type: 'button', onclick: () => studio.add() }, icon('plus'), 'Новий трек');
  const files = h('button', { type: 'button', class: 'round quiet', 'aria-label': 'Показати файли ліній', title: 'Показати файли ліній', onclick: () => window.desktop.recordings.reveal(null, studio.track.folder) }, icon('folder'));
  const remove = h('button', { type: 'button', class: 'round quiet', 'aria-label': 'Викинути трек', title: 'Викинути трек', onclick: () => ask(true) }, icon('trash'));
  const sure = h('div', { class: 'row', hidden: true }, h('span', {}, 'Викинути трек разом із лініями в кошик?'), h('button', { type: 'button', class: 'primary', onclick: () => (ask(false), studio.remove()) }, 'Так, викинути'), h('button', { type: 'button', onclick: () => ask(false) }, 'Лишити'));
  const actions = h('div', { class: 'row' }, listen, mix, add, files, remove);
  const message = h('p', { class: 'track-message', 'aria-live': 'polite' });
  let mixed = null;

  function rename() {
    const title = name.value.trim();
    if (title) store.editTrack({ title });
    engine.touch();
  }
  function ask(open) {
    sure.hidden = !open;
    actions.hidden = open;
  }
  async function mixdown() {
    mixed = null;
    mixed = await studio.mix();
    refresh();
  }

  // ——— Драм-машина ———
  const lamp = h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Барабани в треку', onchange: () => studio.editDrums({ on: lamp.checked }) });
  const rhythm = picker('Ритм', chooseRhythm);
  rhythm.set(RHYTHMS.map((r) => ({ id: r.id, label: r.title })), 'rock');
  const tryText = h('span', {});
  const tryIcon = h('span', { class: 'slot' });
  const try_ = h('button', { type: 'button', class: 'machine-play', onclick: () => studio.toggleDrums() }, tryIcon, tryText);
  const tempo = h('input', { type: 'number', min: String(TEMPO.min), max: String(TEMPO.max), 'aria-label': 'Темп', onchange: () => setTempo(Number(tempo.value)) });
  const slower = h('button', { type: 'button', 'aria-label': 'Повільніше', onclick: () => setTempo(studio.track.bpm - 2) }, '−');
  const faster = h('button', { type: 'button', 'aria-label': 'Швидше', onclick: () => setTempo(studio.track.bpm + 2) }, '+');
  let taps = [];
  const tap = h('button', { type: 'button', title: 'Клацай рівно в такт пісні', onclick: tapped }, 'Настукати');
  const tempoNote = h('p', { class: 'machine-note' });
  const kit = choice('Звук барабанів', KITS, (id) => studio.editDrums({ kit: id }));
  const every = choice('Перебивка', EVERY.map((n) => ({ id: String(n), title: { 0: 'Немає', 4: 'Раз на 4 такти', 8: 'Раз на 8 тактів' }[n], note: 'Коротка збивка барабанів перед новою частиною' })), (n) => studio.editDrums({ every: Number(n) }));
  const drumLevel = h('input', { type: 'range', min: '0', max: '100', 'aria-label': 'Гучність барабанів', oninput: () => studio.editDrums({ level: Number(drumLevel.value) }) });
  const rhythmNote = h('p', { class: 'machine-note' });
  const reset = h('button', { type: 'button', onclick: () => studio.editDrums({ rows: null }) }, icon('undo'), 'Повернути як було');
  const grid = h('div', { class: 'steps-grid' });
  const more = h('button', { type: 'button', onclick: () => ((all = !all), (drawn = ''), refresh()) });
  let all = false; // показано всі барабани, а не лише ті, що грають
  let drawn = '';
  let cells = new Map(); // «барабан:крок» -> кнопка

  function chooseRhythm(id) {
    const r = rhythmOf(id);
    if (!studio.track.lines.length) store.editTrack({ bpm: r.bpm });
    studio.editDrums({ rhythm: id, kit: r.kit, rows: null });
  }
  function setTempo(bpm) {
    studio.setTempo(Math.round(Math.min(TEMPO.max, Math.max(TEMPO.min, bpm || studio.track.bpm))));
  }
  function tapped() {
    const now = performance.now();
    if (now - (taps.at(-1) ?? 0) > 2000) taps = [];
    taps.push(now);
    const bpm = tapTempo(taps);
    if (bpm) setTempo(bpm);
  }

  function drawGrid() {
    const { drums } = studio.track;
    const { rows, steps, beats } = planOf(studio.track);
    const shown = DRUMS.filter((d) => all || rows[d.id]);
    const key = JSON.stringify([drums.rhythm, shown.map((d) => d.id)]);
    if (key !== drawn) {
      drawn = key;
      cells = new Map();
      const per = steps / beats;
      grid.style.setProperty('--steps', String(steps));
      grid.replaceChildren(
        ...shown.flatMap((d) => [
          h('span', { class: 'drum-name', title: d.note }, d.title),
          ...Array.from({ length: steps }, (_, i) => {
            const cell = h('button', {
              type: 'button', class: 'hit', 'data-beat': String(Math.floor(i / per) % 4), 'data-first': String(i % per === 0),
              'aria-label': `${d.title}, доля ${Math.floor(i / per) + 1}${i % per ? `, ${(i % per) + 1}-ша частка` : ''}`,
              onclick: () => studio.editDrums({ rows: toggleHit(planOf(studio.track).rows, d.id, i, steps) }),
            });
            cells.set(`${d.id}:${i}`, cell);
            return cell;
          }),
        ]),
      );
    }
    for (const [key_, cell] of cells) {
      const [id, i] = key_.split(':');
      const hit = rows[id]?.[i] ?? '.';
      cell.dataset.hit = hit === '.' ? '' : hit === 'o' ? 'soft' : hit === 'X' ? 'loud' : 'on';
      cell.setAttribute('aria-pressed', String(hit !== '.'));
    }
  }
  function onStep({ detail: { step, count } }) {
    for (const [key, cell] of cells) cell.classList.toggle('is-now', !count && key.endsWith(`:${step}`));
  }

  // ——— Лінії ———
  const from = picker('З якого такту', (bar) => ((studio.bar = Number(bar)), refresh()));
  const ending = picker('Де закінчити', (bars) => studio.setBars(Number(bars)));
  const endingField = h('span', { class: 'row' }, h('span', { class: 'muted' }, 'Закінчити'), ending.element);
  const lanes = h('div', { class: 'lanes' });
  const empty = h('div', { class: 'empty' }, h('strong', {}, 'Ліній ще немає'), h('p', { class: 'muted' }, 'Вибери ритм, знайди звук на екрані «Звук» і натисни внизу «Записати лінію». Палички відлічать один такт, і починай грати. Потім запиши поверх другу лінію, наприклад соло.'));
  const head = h('div', { class: 'playhead', hidden: true });
  const timeline = h('div', { class: 'timeline', onkeydown: (e) => e.key === 'Escape' && cutting && startCut(null) }, lanes, head);
  let laneKey = '';
  let cutting = null; // id лінії, яку зараз обрізають
  const cutHint = h('p', { class: 'muted cut-hint' });
  let views = [];

  function lane(line) {
    const mute = h('button', { type: 'button', class: 'round quiet', onclick: () => studio.editLine(line.id, { mute: !line.mute }) });
    const level = h('input', { type: 'range', min: '0', max: '100', 'aria-label': `Гучність лінії «${line.title}»`, oninput: () => studio.editLine(line.id, { level: Number(level.value) }) });
    const shift = h('output', {});
    const nudge = (sign, text, label) => h('button', { type: 'button', class: 'nudge', 'aria-label': `${label}: «${line.title}»`, title: label, onclick: () => studio.editLine(line.id, { shift: line.shift + sign * NUDGE }) }, text);
    const loop = h('button', { type: 'button', class: 'loop', title: 'Грати по колу такт у такт із барабанами', onclick: () => studio.toggleLoop(line.id) }, icon('loop'), 'Зациклити');
    const turns = picker(`Скільки тактів крутити: «${line.title}»`, (n) => studio.editLine(line.id, { loop: Number(n) }));
    const times = picker(`Скільки разів зіграти: «${line.title}»`, (n) => studio.editLine(line.id, { times: Number(n) }));
    times.set(TIMES.map((n) => ({ id: String(n), label: inTimes(n) })), String(line.times));
    const cut = h('button', { type: 'button', class: 'cut', 'aria-label': `Обрізати лінію «${line.title}»`, title: 'Обрізати початок або кінець', onclick: () => startCut(line.id) }, icon('cut'), h('span', {}, 'Обрізати'));
    const done = h('button', { type: 'button', class: 'primary', onclick: () => startCut(null) }, 'Готово');
    const whole = h('button', { type: 'button', onclick: () => studio.cut(line.id, 0, line.seconds) }, 'Повернути цілу');
    const plainRow = h('div', { class: 'lane-loop' }, loop, turns.element, cut);
    const timesRow = h('label', { class: 'lane-loop', title: 'Після останнього разу лінія замовкне, а решта трека гратиме далі' }, 'Зіграти', times.element);
    const cutRow = h('div', { class: 'lane-loop' }, done, whole);
    const canvas = h('canvas', { width: 1400, height: 120, 'aria-hidden': 'true' });
    /** Край липне до найближчої долі: обрізати рівно в такт просто. */
    const snap = (second, perPixel) => {
      const beat = barOf(studio.track) / rhythmOf(studio.track.drums.rhythm).beats;
      const at = lineStart(line) + second;
      const near = Math.round(at / beat) * beat;
      return Math.abs(near - at) < STICKY * perPixel ? near - lineStart(line) : second;
    };
    const edges = trimmer({
      title: line.title, snap,
      onmove: (from, to) => (draw(canvas, { ...line, from, to }, studio.sounds.get(line.id), seen, true), sayCut(from, to, line)),
      ondone: (from, to) => studio.cut(line.id, from, to),
    });
    let seen = 1;
    const note = h('span', { class: 'lane-note' });
    const element = h(
      'div', { class: 'lane' },
      h('div', { class: 'lane-side' },
        h('div', { class: 'lane-top' }, h('strong', { title: line.title }, line.title), mute, h('button', { type: 'button', class: 'round quiet', 'aria-label': `Викинути лінію «${line.title}»`, title: 'У кошик', onclick: () => studio.removeLine(line.id) }, icon('trash'))),
        h('div', { class: 'lane-knobs' }, level, h('span', { class: 'shift', title: 'Якщо лінія запізнюється за барабанами, посунь її раніше. Наступні стануть так само.' }, nudge(-1, '‹', 'Раніше'), shift, nudge(1, '›', 'Пізніше'))),
        plainRow, timesRow, cutRow,
      ),
      h('div', { class: 'lane-wave' }, canvas, edges.element, note),
    );
    return {
      element,
      focusCut: (open) => (open ? edges.element.querySelector('.grip') : cut).focus(),
      refresh(shown) {
        const open = cutting === line.id;
        seen = shown;
        element.classList.toggle('is-cutting', open);
        plainRow.hidden = open;
        cutRow.hidden = edges.element.hidden = !open;
        whole.disabled = !line.from && !line.to;
        cut.disabled = studio.mode === 'line' || !studio.sounds.get(line.id)?.buffer;
        cut.classList.toggle('is-small', line.loop > 0);
        if (open) (edges.set({ from: line.from, to: line.to || line.seconds, seconds: line.seconds, offset: lineStart(line), span: shown }), sayCut(line.from, line.to || line.seconds, line));
        element.classList.toggle('is-mute', line.mute);
        mute.replaceChildren(icon(line.mute ? 'mute' : 'sound'));
        mute.setAttribute('aria-label', `${line.mute ? 'Увімкнути' : 'Вимкнути'} лінію «${line.title}»`);
        mute.setAttribute('aria-pressed', String(line.mute));
        level.value = String(line.level);
        loop.setAttribute('aria-pressed', String(line.loop > 0));
        loop.setAttribute('aria-label', `Зациклити лінію «${line.title}»`);
        turns.element.hidden = !line.loop;
        timesRow.hidden = !line.loop || open;
        times.element.value = String(line.times);
        const most = Math.max(wholeBars(studio.track, line) + 1, line.loop);
        turns.set(Array.from({ length: most }, (_, i) => ({ id: String(i + 1), label: inBars(i + 1) })), String(line.loop || 1));
        shift.textContent = `${line.shift > 0 ? '+' : ''}${String(line.shift).replace('-', '−')} мс`;
        const sound = studio.sounds.get(line.id);
        note.textContent = sound?.missing ? 'Файл лінії зник із теки трека' : sound ? '' : 'Завантажую…';
        draw(canvas, line, sound, shown, open);
      },
    };
  }
  /** whole — показати весь запис, а відрізане лише блідо. */
  function draw(canvas, line, sound, shown, whole) {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (!sound?.peaks) return;
    const { peaks, buffer: { duration: seconds } } = sound;
    const [from, to] = [line.from, line.to || seconds];
    /** Шматок файлу від a до b секунд, що починається на секунді at; відрізане пропускаємо. */
    const paint = (at, a, b) => {
      const [first, last] = [Math.max(a, from), Math.min(b, to)];
      if (last > first) paintWave(canvas, { peaks, seconds, span: shown, at: at + first - a, a: first, b: last });
    };
    if (whole) {
      g.globalAlpha = 0.2;
      paintWave(canvas, { peaks, seconds, span: shown, at: lineStart(line) });
      g.globalAlpha = 1;
      g.clearRect(((lineStart(line) + from) / shown) * canvas.width, 0, ((to - from) / shown) * canvas.width, canvas.height);
    }
    if (whole || !line.loop) return paint(lineStart(line), 0, seconds);
    // Перше коло яскраве, повтори блідіші.
    const turn = line.loop * barOf(studio.track);
    const start = LEAD + firstBar(studio.track, line) * barOf(studio.track);
    const first = lineStart(line) + start;
    // Малюємо лише те, що прозвучить: до останнього разу й не далі за кінець трека.
    const { track } = studio;
    const ends = studio.mode === 'line' || isEndless(track) ? shown : trackBars(track) * barOf(track);
    const stop = Math.min(ends, shown, lineStops(track, line)) - 0.02; // запас на похибку додавання
    for (let at = first; at < stop; at += turn) {
      g.globalAlpha = at === first ? 1 : 0.45;
      paint(at, start, start + Math.min(turn, ends - at));
      if (at > first) (g.globalAlpha = 1), g.fillRect((at / shown) * canvas.width - 1, 0, 2, canvas.height);
    }
    g.globalAlpha = 1;
  }

  function startCut(id) {
    const line = id ?? cutting;
    cutting = id;
    refresh();
    views[studio.track.lines.findIndex((l) => l.id === line)]?.focusCut(Boolean(id));
  }
  function sayCut(from, to, line) {
    cutHint.textContent = `Тягни краї хвилі. Біля доль такту вони прилипають самі. Лишиться ${exact(to - from)} із ${exact(line.seconds)}. Файл цілий, тож відрізане завжди можна повернути.`;
  }

  const live = h('div', { class: 'lane is-live' }, h('div', { class: 'lane-side' }, h('strong', {}, 'Нова лінія')), h('div', { class: 'lane-wave' }, h('span', { class: 'live-bar' })));

  // ——— Разом ———
  /** Щонайменше тактів на екрані: поки ріжуть, лінію показуємо якомога більшою. */
  const least = () => (cutting ? 1 : FEWEST);
  /** Скільки тактів видно. */
  function shownBars() {
    const { track } = studio;
    // Поки ріжуть, має бути видно й відрізане.
    const open = track.lines.find((l) => l.id === cutting);
    const whole = open ? Math.ceil((lineStart(open) + open.seconds) / barOf(track)) : 0;
    if (studio.mode === 'line') return Math.max(FEWEST, trackBars(track) + 1, Math.ceil((studio.position ?? 0) / barOf(track)) + 1);
    if (!isEndless(track)) return Math.max(least(), whole, trackBars(track) + (track.bars ? 0 : 1));
    const { start, bars } = cycleOf(track, least());
    return Math.max(whole, start + bars);
  }
  /** Де на екрані теперішня мить: нескінченний трек бігає по колу. */
  function headAt(at) {
    if (studio.mode !== 'track' || !isEndless(studio.track)) return at;
    const bar = barOf(studio.track);
    const { start, bars } = cycleOf(studio.track, least());
    return at < start * bar ? at : start * bar + ((at - start * bar) % (bars * bar));
  }

  function refresh() {
    const { track, mode } = studio;
    const { drums, lines } = track;
    const r = rhythmOf(drums.rhythm);
    if (document.activeElement !== name) name.value = track.title;
    others.element.hidden = store.tracks.length < 2;
    others.set(store.tracks.map((t) => ({ id: t.id, label: t.title })), track.id);
    listenText.textContent = mode === 'track' ? 'Зупинити трек' : 'Слухати трек';
    listenIcon.replaceChildren(icon(mode === 'track' ? 'stop' : 'play'));
    const recording = mode === 'line' || Boolean(engine.recording);
    listen.disabled = !lines.length || recording;
    mix.disabled = !lines.some((l) => !l.mute) || recording || studio.mixing;
    mix.textContent = studio.mixing ? 'Зводжу…' : 'Звести в один файл';
    for (const b of [add, remove, others.element, from.element, ending.element]) b.disabled = recording;
    message.replaceChildren(...(studio.error ? [studio.error] : mixed ? [`Готово: «${track.title}», ${clock(mixed.seconds)}. `, h('button', { type: 'button', class: 'link', onclick: () => go('recordings') }, 'Послухати й забрати файл')] : []));

    lamp.checked = drums.on;
    machine.classList.toggle('is-off', !drums.on);
    rhythm.element.value = drums.rhythm;
    tryText.textContent = mode === 'drums' ? 'Зупинити барабани' : 'Послухати барабани';
    tryIcon.replaceChildren(icon(mode === 'drums' ? 'stop' : 'play'));
    try_.disabled = recording || mode === 'track';
    if (document.activeElement !== tempo) tempo.value = String(track.bpm);
    for (const b of [tempo, slower, faster, tap]) b.disabled = lines.length > 0;
    tempoNote.textContent = lines.length ? 'Лінії вже зіграно в цьому темпі, тож він сталий.' : 'Ударів за хвилину. Для першого разу бери повільніше.';
    kit.set(drums.kit);
    every.set(String(drums.every));
    every.element.closest('.machine-field').hidden = r.plain;
    drumLevel.value = String(drums.level);
    rhythmNote.textContent = r.note;
    reset.hidden = !drums.rows;
    more.textContent = all ? 'Лише ті, що грають' : 'Усі барабани';
    drawGrid();
    if (!mode) grid.querySelectorAll('.is-now').forEach((c) => c.classList.remove('is-now'));

    if (mode === 'line' || !lines.some((l) => l.id === cutting)) cutting = null;
    cutHint.hidden = !cutting;
    empty.hidden = lines.length > 0 || mode === 'line';
    timeline.hidden = !empty.hidden;
    lineTools.hidden = !lines.length;
    from.set(Array.from({ length: trackBars(track) + 1 }, (_, i) => ({ id: String(i), label: i ? `З такту ${i + 1}` : 'З початку' })), String(studio.bar));
    endingField.hidden = !lines.some((l) => isForever(l) && !l.mute);
    ending.set(ENDS.map((n) => ({ id: String(n), label: n ? `Після ${n}-го такту` : lines.some((l) => !isForever(l) && !l.mute) ? 'З найдовшою лінією' : 'Коли зупиню' })), String(track.bars));
    const key = `${track.id}:${lines.map((l) => l.id)}:${mode === 'line'}`;
    if (key !== laneKey) {
      laneKey = key;
      views = lines.map(lane);
      lanes.replaceChildren(...views.map((v) => v.element), ...(mode === 'line' ? [live] : []));
    }
    layout();
    studio.show();
  }

  let shown = 0;
  function layout() {
    shown = shownBars();
    timeline.style.setProperty('--bars', String(shown));
    views.forEach((v) => v.refresh(shown * barOf(studio.track)));
  }

  let frame = 0;
  function animate() {
    frame = requestAnimationFrame(animate);
    const at = studio.position;
    head.hidden = at === null || studio.mode === 'drums';
    if (head.hidden) return;
    if (shownBars() !== shown) layout();
    const all_ = shown * barOf(studio.track);
    head.style.setProperty('--at', String(Math.min(1, Math.max(0, headAt(at) / all_))));
    if (studio.mode === 'line') {
      live.style.setProperty('--from', String(studio.from / all_));
      live.style.setProperty('--to', String(Math.max(studio.from, at) / all_));
    }
  }

  const field = (title, ...body) => h('div', { class: 'machine-field' }, h('span', { class: 'machine-label' }, title), body);
  const machine = h(
    'section',
    { class: 'machine', 'aria-label': 'Драм-машина' },
    h('div', { class: 'machine-side' },
      h('label', { class: 'pedal-head' }, h('span', { class: 'lamp' }), h('h2', {}, 'Барабани'), lamp, h('span', { class: 'foot', 'aria-hidden': 'true' })),
      field('Ритм', rhythm.element, rhythmNote),
      field('Темп', h('div', { class: 'tempo' }, slower, tempo, faster, tap), tempoNote),
    ),
    h('div', { class: 'machine-main' },
      h('div', { class: 'machine-bar' }, try_, more, reset),
      grid,
      h('div', { class: 'machine-foot' }, field('Звук барабанів', kit.element), field('Перебивка', every.element), field('Гучність', drumLevel)),
    ),
  );
  const lineTools = h('div', { class: 'row' }, endingField, h('span', { class: 'muted' }, 'Слухати й писати'), from.element);
  const element = h(
    'div', { class: 'page track' },
    h('div', { class: 'page-head' }, h('div', { class: 'track-title' }, name, others.element), actions, sure),
    message, machine,
    h('div', { class: 'lines-head' }, h('h2', {}, 'Лінії гітари'), lineTools),
    cutHint, empty, timeline,
  );

  refresh();
  animate();
  const theme = matchMedia('(prefers-color-scheme: dark)');
  theme.addEventListener('change', refresh); // малюнки ліній мають колір теми
  engine.addEventListener('change', refresh);
  engine.addEventListener('step', onStep);
  return {
    element,
    destroy() {
      cancelAnimationFrame(frame);
      theme.removeEventListener('change', refresh);
      engine.removeEventListener('change', refresh);
      engine.removeEventListener('step', onStep);
    },
  };
}
