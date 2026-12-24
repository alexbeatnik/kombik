// Записи: послухати, знайти файл, перетягнути в програму запису. Поруч — як записати трек.

import { clock, h, icon } from './ui.js';

const PLACE = { darwin: 'Finder', win32: 'Провіднику' }[window.desktop.platform] ?? 'папці';
const day = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export function recordingsScreen(engine, go) {
  const { recordings } = window.desktop;
  const list = h('div', { class: 'recordings' });
  const player = new Audio();
  let playing = null; // назва запису, що грає
  let rows = [];

  const stop = () => {
    player.pause();
    playing = null;
    paint();
  };
  async function play(name) {
    if (playing === name) return stop();
    playing = name;
    player.src = `recordings/${encodeURIComponent(name)}`;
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
      const on = r.name === playing;
      r.button.replaceChildren(icon(on ? 'stop' : 'play'));
      r.button.setAttribute('aria-label', `${on ? 'Зупинити' : 'Слухати'} «${r.name.slice(0, -4)}»`);
      r.element.classList.toggle('is-playing', on);
      if (!on) r.bar.style.setProperty('--at', '0');
    }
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
      h('button', { type: 'button', onclick: () => recordings.reveal(name) }, icon('folder'), `Показати у ${PLACE}`),
      h('button', { type: 'button', class: 'round quiet', 'aria-label': `Викинути «${short}» у кошик`, title: 'У кошик', onclick: async () => (playing === name && stop(), await recordings.trash(name), load()) }, icon('trash')),
    );
    return { name, element, button, bar };
  }

  async function load() {
    const found = await recordings.list();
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
        step('Додай ще одну', 'Кілька тактів акордів можна зациклити, а поверх записати соло. Невдалу лінію викинь і зіграй знову.'),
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
      player.pause();
      engine.removeEventListener('saved', load);
    },
  };
}
