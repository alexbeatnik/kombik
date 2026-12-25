// Записи: послухати, обрізати, знайти файл, перетягнути в програму запису. Поруч — як записати трек.

import { trimmer } from './trimmer.js';
import { clock, exact, h, icon } from './ui.js';
import { paintWave } from './wave.js';

const PLACE = { darwin: 'Finder', win32: 'Провіднику' }[window.desktop.platform] ?? 'папці';
const day = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export function recordingsScreen(engine, go) {
  const { recordings } = window.desktop;
  const list = h('div', { class: 'recordings' });
  const player = new Audio();
  let playing = null; // назва запису, що грає
  let rows = [];
  let editor = null; // відкрите обрізання: { name, element, from, to, close }

  let until = Infinity; // на якій секунді зупинитися
  let part = false; // грає лише шматок, який лишать після обрізання
  let frame = 0;

  const stop = () => {
    player.pause();
    cancelAnimationFrame(frame);
    playing = null;
    part = false;
    paint();
  };
  const watch = () => {
    frame = requestAnimationFrame(watch);
    if (part) editor?.head(player.currentTime);
    if (player.currentTime >= until) stop();
  };
  async function play(name, from = 0, to = Infinity, only = false) {
    const same = playing === name && part === only;
    if (playing) stop();
    if (same) return;
    [playing, part, until] = [name, only, to];
    player.src = `recordings/${encodeURIComponent(name)}`;
    player.currentTime = from;
    if (only) watch();
    paint();
    try {
      await player.setSinkId(engine.output.id); // туди ж, куди й гітара
      await player.play();
    } catch (err) {
      if (err.name !== 'AbortError') stop();
    }
  }
  player.addEventListener('ended', stop);
  player.addEventListener('timeupdate', () => {
    const row = rows.find((r) => r.name === playing);
    row?.bar.style.setProperty('--at', String(player.currentTime / (player.duration || 1)));
  });

  function paint() {
    for (const r of rows) {
      const on = r.name === playing && !part;
      r.button.replaceChildren(icon(on ? 'stop' : 'play'));
      r.button.setAttribute('aria-label', `${on ? 'Зупинити' : 'Слухати'} «${r.name.slice(0, -4)}»`);
      r.element.classList.toggle('is-playing', on);
      if (!on) r.bar.style.setProperty('--at', '0');
    }
    editor?.paint(part);
  }

  /** Відкрити під рядком малюнок запису з двома ручками. */
  async function openEditor(name, short, place) {
    const again = editor?.name === name;
    editor?.close();
    if (again) return;
    const box = h('div', { class: 'cutter' }, h('p', { class: 'muted' }, 'Відкриваю запис…'));
    const state = (editor = { name, head() {}, paint() {}, close: () => (part && stop(), box.remove(), (editor = null)) });
    place.after(box);
    const wave = await recordings.peaks(name, 900).catch(() => null);
    if (editor !== state) return; // уже закрили
    if (!wave?.seconds) return box.replaceChildren(h('p', {}, 'Цей файл записано не в «Комбіку», тож обрізати його тут не вийде.'));
    const { seconds, peaks } = wave;
    let [from, to] = [0, seconds];
    const canvas = h('canvas', { width: 1400, height: 150, 'aria-hidden': 'true' });
    const head = h('span', { class: 'cutter-head', hidden: true });
    const say = h('p', { class: 'muted', 'aria-live': 'polite' });
    const listen = h('button', { type: 'button', onclick: () => play(name, from, to, true) });
    const save = h('button', { type: 'button', class: 'primary', onclick: keep }, 'Зберегти обрізане');
    const show = () => {
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.globalAlpha = 0.2;
      paintWave(canvas, { peaks, seconds, span: seconds });
      g.globalAlpha = 1;
      g.clearRect((from / seconds) * canvas.width, 0, ((to - from) / seconds) * canvas.width, canvas.height);
      paintWave(canvas, { peaks, seconds, span: seconds, at: from, a: from, b: to });
      say.textContent = `Тягни краї до середини. Лишиться ${exact(to - from)} із ${exact(seconds)}. Збережеться окремий файл, а цілий запис нікуди не дінеться.`;
      save.disabled = to - from > seconds - 0.005;
    };
    const change = (a, b) => ([from, to] = [a, b], show());
    const edges = trimmer({ title: short, onmove: (a, b) => (part && stop(), change(a, b)), ondone: change });
    async function keep() {
      if (playing) stop();
      save.disabled = true;
      try {
        const made = await recordings.trim(name, from, to);
        state.close();
        await load();
        rows.find((r) => r.name === made.name)?.button.focus();
      } catch (err) {
        say.textContent = `Не вдалося зберегти: ${err.message.replace(/^Error invoking.*?Error: /, '')}`;
        save.disabled = false;
      }
    }
    state.head = (at) => head.style.setProperty('--at', String(at / seconds));
    state.paint = (on) => {
      head.hidden = !on;
      listen.replaceChildren(icon(on ? 'stop' : 'play'), on ? 'Зупинити' : 'Послухати, що лишиться');
    };
    box.replaceChildren(h('div', { class: 'cutter-wave' }, canvas, head, edges.element), say, h('div', { class: 'row' }, listen, save, h('button', { type: 'button', onclick: () => state.close() }, 'Скасувати')));
    edges.set({ from, to, seconds, offset: 0, span: seconds });
    show();
    state.paint(false);
    edges.element.querySelector('.grip').focus();
  }

  function row({ name, seconds, time }) {
    const button = h('button', { type: 'button', class: 'round', onclick: () => play(name) });
    const bar = h('span', { class: 'progress' });
    const short = name.slice(0, -4).replace(/ \d{4}-\d\d-\d\d \d\d-\d\d-\d\d/, '');
    const element = h(
      'div',
      { class: 'recording', draggable: 'true', title: 'Можна перетягнути в іншу програму', ondragstart: (e) => (e.preventDefault(), recordings.drag(name)) },
      button,
      h('div', { class: 'recording-name' }, h('strong', {}, short), h('span', { class: 'muted' }, `${clock(seconds)} · ${day.format(time)}`), bar),
      h('button', { type: 'button', 'aria-label': `Обрізати «${short}»`, title: 'Обрізати початок або кінець', onclick: () => openEditor(name, short, element) }, icon('cut'), 'Обрізати'),
      h('button', { type: 'button', onclick: () => recordings.reveal(name) }, icon('folder'), `Показати у ${PLACE}`),
      h('button', { type: 'button', class: 'round quiet', 'aria-label': `Викинути «${short}» у кошик`, title: 'У кошик', onclick: async () => (playing === name && stop(), await recordings.trash(name), load()) }, icon('trash')),
    );
    return { name, element, button, bar };
  }

  async function load() {
    const found = await recordings.list();
    editor?.close();
    rows = found.map(row);
    list.replaceChildren(
      ...(rows.length
        ? [...rows.map((r) => r.element), h('p', { class: 'muted' }, 'Рядок можна перетягнути мишею в іншу програму, теку чи лист.')]
        : [h('div', { class: 'empty' }, h('strong', {}, 'Тут ще порожньо'), h('p', { class: 'muted' }, 'Натисни «Записати» внизу й зіграй щось. Запис з’явиться тут.'))]),
    );
    paint();
  }
  load();
  engine.addEventListener('saved', load);

  const step = (title, text) => h('li', {}, h('strong', {}, title), h('p', { class: 'muted' }, text));
  const element = h(
    'div',
    { class: 'page two' },
    h('section', {}, h('div', { class: 'page-head' }, h('h1', {}, 'Записи'), h('button', { type: 'button', onclick: () => recordings.reveal(null) }, icon('folder'), 'Відкрити папку')), list),
    h(
      'aside',
      { class: 'guide' },
      h('h2', {}, 'Як записати трек'),
      h(
        'ol',
        { class: 'steps' },
        step('Постав ритм', 'На екрані «Трек» вибери ритм і темп. Для першого разу бери повільніше.'),
        step('Знайди звук', 'На екрані «Звук». Записується вже оброблений: саме такий, як у навушниках.'),
        step('Запиши першу лінію', '«Трек» → «Записати лінію». Палички відлічать один такт, і грай, наприклад, акорди.'),
        step('Додай ще одну', 'Кілька тактів акордів можна зациклити, а поверх записати соло. Зайве на краях обріж, невдалу лінію викинь і зіграй знову.'),
        step('Зведи в один файл', 'Барабани й усі лінії стануть одним WAV. Він з’явиться тут, на екрані «Записи».'),
      ),
      h('button', { type: 'button', class: 'primary', onclick: () => go('track') }, 'До трека'),
      h('p', { class: 'muted' }, 'Є інша програма запису? Перетягни файл у неї мишею або пиши одразу туди через віртуальний кабель.'),
      h('button', { type: 'button', onclick: () => go('connect') }, 'Про віртуальний кабель'),
    ),
  );
  return {
    element,
    destroy() {
      stop();
      engine.removeEventListener('saved', load);
    },
  };
}
