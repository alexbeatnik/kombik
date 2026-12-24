// Підключення: звідки йде гітара, де її чути й як віддати звук програмі запису.

import { isVirtual, levelWord } from './route.js';
import { store } from './store.js';
import { choice, h, picker } from './ui.js';

const WIRELESS = 0.09; // більше буває лише в Bluetooth
const WORDS = {
  silent: 'Тиша. Зіграй щось.',
  low: 'Тихо. Додай рівень.',
  good: 'Добре.',
  hot: 'Гучно, але ще можна.',
  clip: 'Забагато! Прикрути GAIN на інтерфейсі.',
};

export function connectScreen(engine) {
  const mac = window.desktop.platform === 'darwin';

  // 1. Гітара
  const input = picker('Куди ввімкнено гітару', (id) => engine.chooseInput(id));
  const channel = choice('Гніздо', [{ id: 'auto', title: 'Знайти самостійно' }, { id: '0', title: 'Вхід 1' }, { id: '1', title: 'Вхід 2' }], (id) => engine.chooseChannel(id));
  const meter = h('span', { class: 'meter wide' });
  const word = h('p', { class: 'level-word' });
  const trim = h('input', { type: 'range', min: '-12', max: '36', step: '1', 'aria-label': 'Рівень входу', oninput: () => engine.setTrim(Number(trim.value)) });
  const trimValue = h('output', {});
  const find = h('button', { type: 'button', onclick: findLevel }, 'Підлаштувати рівень');
  const found = h('p', { class: 'muted', 'aria-live': 'polite' });
  let top = 0;
  let topAt = 0;

  async function findLevel() {
    if (engine.state !== 'on') await engine.turnOn();
    if (engine.state !== 'on') return;
    found.textContent = 'Слухаю п’ять секунд. Бий по всіх струнах так сильно, як граєш найгучніше.';
    const result = await engine.findLevel();
    found.textContent = {
      ok: 'Готово: рівень виставлено під твою гру.',
      silent: 'Нічого не чути. Перевір кабель, ручку гучності на гітарі й перемикач INST.',
      clip: 'Вхід перевантажено ще до апки. Прикрути GAIN на інтерфейсі, доки червона лампочка не згасне, і спробуй ще раз.',
    }[result];
  }

  function onMeter({ detail: { peak } }) {
    // Слово тримаємо за найгучнішим ударом останніх півтори секунди, інакше воно блимає.
    const now = performance.now();
    if (peak >= top || now - topAt > 1500) (top = peak), (topAt = now);
    meter.style.setProperty('--level', String(Math.min(1, Math.max(0, 1 + Math.log10(Math.max(peak, 1e-6)) / 2.5))));
    const state = levelWord(top);
    if (word.dataset.state === state) return;
    word.dataset.state = state;
    word.textContent = WORDS[state];
  }

  // 2. Навушники
  const output = picker('Де чути гітару', (id) => engine.chooseOutput(id));
  const nearby = h('button', { type: 'button', class: 'primary', onclick: () => engine.chooseOutput(engine.nearby.id) });
  const delay = h('p', { class: 'muted' });

  // 3. Програма запису
  const copy = picker('Копія для програми запису', (id) => engine.chooseCopy(id));
  const copyField = h('label', { class: 'field' }, h('span', {}, 'Копія для програми запису'), copy.element);
  const copyNote = h('p', { class: 'muted' });
  const cable = h(
    'div',
    { class: 'explain' },
    h('p', {}, 'Дві програми на комп’ютері не чують одна одну. Віртуальний кабель — це безкоштовний драйвер, який вдає із себе ще одну звукову карту: «Комбік» у неї грає, а програма запису з неї слухає.'),
    h('p', {}, 'Потрібен лише тоді, коли хочеш писати гітару в іншу програму. Тут усе є й без нього: барабани, лінії, готовий файл. Це системна програма, тож ставити її чи ні — вирішуєш ти.'),
    h('button', { type: 'button', onclick: () => window.desktop.openPage(mac ? 'blackhole' : 'cable') }, mac ? 'Сайт BlackHole' : 'Сайт VB-CABLE'),
  );

  function refresh() {
    const { settings } = store;
    const auto = (text, list) => [{ id: '', label: text }, ...list.map((d) => ({ id: d.id, label: d.label || 'Пристрій без назви' }))];
    input.set(auto('Знайти самостійно', engine.inputs), engine.inputs.find((d) => d.id === settings.input?.id || (settings.input && d.label === settings.input.label))?.id ?? '');
    channel.element.hidden = engine.channels === 1;
    channel.set(settings.channel);
    trim.disabled = !engine.input;
    trim.value = String(engine.trim);
    trimValue.textContent = `${engine.trim > 0 ? '+' : ''}${String(engine.trim).replace('-', '−')} дБ`;
    find.disabled = engine.levelling;
    if (engine.state !== 'on') {
      word.dataset.state = '';
      word.textContent = 'Увімкни гітару, щоб побачити рівень.';
      meter.style.setProperty('--level', '0');
    }

    output.set(auto(engine.output.id || !engine.output.label ? 'Як у системі' : `Як у системі: ${engine.output.label}`, engine.outputs), engine.output.id);
    nearby.hidden = !engine.nearby;
    nearby.textContent = engine.nearby ? `Навушники ввімкнено в «${engine.nearby.label}»` : '';
    const late = engine.delay;
    const ms = Math.round(late * 1000);
    delay.textContent =
      late === null ? 'Коли гітара ввімкнена, тут видно затримку між ударом і звуком.'
      : engine.ctx.outputLatency > WIRELESS ? `Затримка близько ${ms} мс, схоже на бездротові навушники. Візьми дротові, інакше звук відставатиме від пальців.`
      : `Затримка близько ${ms} мс.${ms <= 25 ? ' Її майже не помітно.' : ''}`;

    const cables = engine.virtualOutputs;
    copyField.hidden = !cables.length && !engine.copy;
    copy.set(auto('Не надсилати', engine.outputs.filter((o) => isVirtual(o.label) || o.id === engine.copy?.id)), engine.copy?.id ?? '');
    cable.hidden = !copyField.hidden;
    copyNote.textContent =
      engine.copyError ||
      (engine.copy ? `Звук іде і в навушники, і в «${engine.copy.label}». У програмі запису вибери «${engine.copy.label}» як вхід (Input), а виходом лиши свої навушники. Туди йде сама гітара, без барабанів і ліній.`
      : cables.length ? 'Віртуальний кабель є. Вибери його, щоб програма запису почула гітару.'
      : '');
  }

  refresh();
  engine.addEventListener('change', refresh);
  engine.addEventListener('meter', onMeter);
  const card = (n, title, ...body) => h('section', { class: 'card' }, h('h2', {}, h('span', { class: 'number' }, String(n)), title), body);
  const element = h(
    'div',
    { class: 'page' },
    h('h1', {}, 'Підключення'),
    h(
      'div',
      { class: 'cards' },
      card(
        1, 'Гітара',
        h('label', { class: 'field' }, h('span', {}, 'Куди ввімкнено гітару'), input.element),
        channel.element,
        h('div', { class: 'level' }, meter, word),
        h('label', { class: 'field' }, h('span', {}, 'Рівень входу ', trimValue), trim),
        find, found,
        h('ul', { class: 'tips muted' },
          h('li', {}, 'Кабель від гітари — у гніздо для інструмента. На M‑Track Solo це вхід 2, перемикач біля нього на INST.'),
          h('li', {}, 'Крути GAIN, доки лампочка не блимне червоним від найсильнішого удару, і трохи назад.')),
      ),
      card(
        2, 'Навушники',
        h('label', { class: 'field' }, h('span', {}, 'Де чути гітару'), output.element),
        nearby, delay,
        h('ul', { class: 'tips muted' },
          h('li', {}, 'Навушники вмикай в інтерфейс, а не в комп’ютер: так затримка найменша.'),
          h('li', {}, 'Перемикач DIRECT/USB на інтерфейсі постав на USB. На DIRECT чути ще й голу гітару без ефектів.'),
          h('li', {}, 'Через динаміки грай лише з гітарою в кабелі. Мікрофон почує сам себе й засвистить.')),
      ),
      card(3, 'Інша програма запису', cable, copyField, copyNote),
    ),
  );
  return {
    element,
    destroy() {
      engine.removeEventListener('change', refresh);
      engine.removeEventListener('meter', onMeter);
    },
  };
}
