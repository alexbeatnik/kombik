// Тюнер: шкала зі стрілкою, порада, куди крутити, і шість струн. Гітару він слухає без ефектів і мовчки.

import { PitchFinder } from './dsp/finder.js';
import { store } from './store.js';
import { advice, IN_TUNE, noteName, Tuner, TUNINGS, tuningOf } from './tuner.js';
import { choice, h, icon } from './ui.js';

const REACH = 56; // на стільки градусів стрілка відхиляється за пів півтону
const SPAN = 50; // сотих півтону від середини до краю шкали
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, ...children) => {
  const el = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  el.append(...children);
  return el;
};

/** Шкала, як у стрілкового приладу: посередині зелене «рівно». */
function dial() {
  const at = (cents, r) => {
    const a = ((cents / SPAN) * REACH * Math.PI) / 180;
    return [320 + Math.sin(a) * r, 306 - Math.cos(a) * r].map((v) => v.toFixed(1));
  };
  const tick = (c) => {
    const [[x1, y1], [x2, y2]] = [at(c, 262), at(c, c % 25 ? 246 : 234)];
    return svg('line', { x1, y1, x2, y2, class: c % 25 ? 'tick' : 'tick big' });
  };
  const word = (cents, text) => {
    const [x, y] = at(cents, 208);
    return svg('text', { x, y, 'text-anchor': 'middle' }, text);
  };
  const needle = svg('g', { class: 'needle' }, svg('line', { x1: 320, y1: 306, x2: 320, y2: 62 }));
  const element = svg(
    'svg', { viewBox: '0 22 640 236', class: 'tuner-dial', 'aria-hidden': 'true' },
    svg('path', { class: 'zone', d: `M${at(-IN_TUNE, 262)} A262 262 0 0 1 ${at(IN_TUNE, 262)} L${at(IN_TUNE, 90)} A90 90 0 0 0 ${at(-IN_TUNE, 90)}Z` }),
    ...Array.from({ length: 21 }, (_, i) => tick((i - 10) * 5)),
    word(-40, 'нижче'), word(40, 'вище'),
    needle,
  );
  return {
    element,
    point: (cents) => (needle.style.transform = `rotate(${(Math.max(-SPAN, Math.min(SPAN, cents)) / SPAN) * REACH}deg)`),
  };
}

export function tunerScreen(engine) {
  const tuner = new Tuner(tuningOf(store.settings.tuning).midis);
  let finder = null;

  const face = dial();
  const letter = h('strong', { class: 'tuner-letter' });
  const name = h('span', { class: 'tuner-name' });
  const say = h('p', { class: 'tuner-say', 'aria-live': 'polite' });
  const exactly = h('p', { class: 'tuner-exactly' });
  const start = h('button', { type: 'button', class: 'primary', onclick: () => engine.turnOn() }, 'Почати настроювання');
  const auto = h('button', { type: 'button', class: 'tuner-auto', onclick: () => pick(null) }, 'Знову впізнавати струну');
  const strings = Array.from({ length: 6 }, (_, i) => {
    const note = h('strong', {});
    const spoken = h('span', { class: 'string-name' });
    const element = h('button', { type: 'button', class: 'string', 'data-string': String(6 - i), onclick: () => pick(tuner.locked === i ? null : i) }, h('span', { class: 'string-number' }, String(6 - i)), h('span', { class: 'wire' }), note, spoken, h('span', { class: 'string-done' }, icon('check')));
    return { element, note, spoken };
  });
  const count = h('p', { class: 'tuner-count' });
  const again = h('button', { type: 'button', onclick: () => (tuner.done.clear(), paint()) }, 'Перевірити ще раз');

  const tuning = choice('Стрій', TUNINGS, (id) => {
    store.set({ tuning: id });
    tuner.set(tuningOf(id).midis);
    paint();
  });
  const tuningNote = h('p', { class: 'muted' });
  const aloud = h('input', { type: 'checkbox', onchange: () => (store.set({ tunerSound: aloud.checked }), engine.touch()) });
  const quietNote = h('p', { class: 'muted' });

  function pick(string) {
    tuner.lock(string);
    paint();
  }

  const put = (el, text) => el.textContent !== text && (el.textContent = text); // читалка не має повторювати те саме
  function paint() {
    const { shown, locked, midis, done } = tuner;
    const listening = ['on', 'asking'].includes(engine.state);
    const string = shown?.string ?? locked;
    const note = string === null ? null : noteName(midis[string]);
    put(letter, note?.letter ?? '–');
    put(name, note ? `${note.name}, ${6 - string} струна` : '');
    face.point(shown?.cents ?? 0);
    panel.classList.toggle('is-good', Boolean(shown?.good));
    panel.classList.toggle('is-idle', !shown);
    put(say,
      engine.state === 'starting' ? 'Вмикаю гітару…'
      : !listening ? 'Увімкни гітару, і тюнер почує струну.'
      : shown ? advice(shown)
      : locked !== null ? `Зіграй ${6 - locked} струну.`
      : done.size === 6 ? 'Усі шість струн настроєно. Можна грати!'
      : 'Зіграй одну струну, не притискаючи її.');
    const off = shown && Math.round(Math.abs(shown.cents));
    put(exactly, !shown ? '' : off ? `${shown.cents < 0 ? 'Нижче' : 'Вище'} на ${off} ${off % 10 === 1 && off % 100 !== 11 ? 'соту' : 'сотих'} півтону` : 'Точно в ноту');
    start.hidden = listening || engine.state === 'starting';
    auto.hidden = locked === null;
    strings.forEach(({ element, note: big, spoken }, i) => {
      const own = noteName(midis[i]);
      put(big, own.letter);
      put(spoken, own.name);
      element.classList.toggle('is-heard', shown?.string === i);
      element.classList.toggle('is-done', done.has(i));
      element.setAttribute('aria-pressed', String(locked === i));
      element.setAttribute('aria-label', `${6 - i} струна, ${own.name}${done.has(i) ? ', настроєно' : ''}`);
    });
    put(count, `Настроєно ${done.size} із 6`);
    again.hidden = !done.size;
  }

  function refresh() {
    const { settings } = store;
    tuning.set(tuningOf(settings.tuning).id);
    put(tuningNote, tuningOf(settings.tuning).note);
    aloud.checked = settings.tunerSound;
    put(quietNote,
      engine.recording ? 'Іде запис, тому гітару чути як завжди.'
      : settings.tunerSound ? 'Гітара звучить у навушниках з усіма ефектами. Тюнер однаково слухає її без них.'
      : 'Поки відкрито тюнер, у навушниках тиша. Навушники можна й не вдягати.');
    mic.hidden = !engine.input || engine.cable;
    if (!['on', 'asking'].includes(engine.state)) (finder = null), tuner.forget();
    paint();
  }

  function onEar({ detail }) {
    finder ??= new PitchFinder(engine.ctx.sampleRate);
    tuner.hear(finder.hear(detail), engine.ctx.currentTime);
    paint();
  }

  const mic = h('p', { class: 'muted' }, 'Гітару чує мікрофон: тримай її ближче до комп’ютера, і хай у кімнаті буде тихо.');
  const panel = h('section', { class: 'tuner-panel', 'aria-label': 'Висота струни' },
    h('div', { class: 'tuner-face' }, face.element, h('p', { class: 'tuner-note' }, letter, name)),
    h('div', { class: 'tuner-words' }, h('div', {}, say, exactly), start, auto),
    h('div', { class: 'strings', role: 'group', 'aria-label': 'Струни: від найтовщої до найтоншої' }, strings.map((s) => s.element)),
    h('div', { class: 'tuner-foot' }, count, again),
  );
  const element = h('div', { class: 'page two' },
    h('div', { class: 'tuner' }, h('div', { class: 'page-head' }, h('h1', {}, 'Тюнер')), panel),
    h('aside', { class: 'tuner-side' },
      h('section', {}, h('h2', {}, 'Як настроїти'), h('ol', { class: 'steps' },
        h('li', {}, 'Зіграй одну струну, не притискаючи її. Тюнер сам покаже, яка вона.'),
        h('li', {}, 'Крути її кілочок потроху й грай знову. Стрілка має стати в зелене.'),
        h('li', {}, 'Перетягнуто? Послаб нижче, ніж треба, і підтягни знову: так струна краще тримає стрій.'),
        h('li', {}, 'Наприкінці пройдися всіма струнами ще раз. Коли тягнеш одну, інші трохи пливуть.'))),
      h('section', {}, h('h2', {}, 'Струна зовсім розстроєна'), h('p', { class: 'muted' }, 'Тоді тюнер може сплутати її із сусідньою. Натисни на ту струну, яку крутиш, і він слухатиме лише її.')),
      h('section', {}, h('h2', {}, 'Стрій'), tuning.element, tuningNote),
      h('section', {}, h('label', { class: 'check' }, aloud, 'Чути гітару під час настроювання'), quietNote, mic)),
  );

  engine.addEventListener('change', refresh);
  engine.addEventListener('ear', onEar);
  engine.tune(true); // покаже й теперішній стан
  return {
    element,
    destroy() {
      engine.removeEventListener('change', refresh);
      engine.removeEventListener('ear', onEar);
      engine.tune(false);
    },
  };
}
