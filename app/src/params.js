// Усі ручки апки: назви, пояснення простими словами й межі. Звідси їх беруть і екран, і обробка звуку.

import { EQ_BANDS } from './dsp/eq.js';

const knob = (key, title, hint, value = 50, extra = {}) => ({ key, title, hint, value, min: 0, max: 100, unit: '', ...extra });

export const AMPS = [
  { id: 'clean', title: 'Чистий', note: 'Дзвінкий і прозорий. Хрипить лише від сильного удару.' },
  { id: 'tweed', title: 'Теплий', note: 'Старий маленький підсилювач: легкий хрип, що залежить від сили удару.' },
  { id: 'british', title: 'Британський', note: 'Рок сімдесятих: щільний, із виразною серединою.' },
  { id: 'lead', title: 'Соло', note: 'Багато перевантаження, нота довго тягнеться й співає.' },
  { id: 'metal', title: 'Метал', note: 'Найбільше перевантаження, але низи лишаються чіткими.' },
];

export const CABS = [
  { id: 'open', title: 'Один динамік' },
  { id: 'twin', title: 'Два динаміки' },
  { id: 'stack', title: 'Великий стек' },
  { id: 'radio', title: 'Радіоприймач' },
  { id: 'none', title: 'Без динаміка' },
];

export const AMP_KNOBS = [
  knob('gain', 'Хрип', 'Скільки перевантаження. Ліворуч чисто, праворуч гітара гарчить.', 30),
  knob('bass', 'Низи', 'Гудіння й вага товстих струн. Якщо звук бубнить, прикрути.'),
  knob('mid', 'Середина', 'Голос гітари. Більше — чути крізь гурт, менше — звук далі й «металевіший».'),
  knob('treble', 'Верхи', 'Дзвін тонких струн. Якщо ріже вухо, прикрути.'),
  knob('presence', 'Блиск', 'Найвищі частоти: чіткість удару медіатора.'),
  knob('level', 'Гучність', 'Наскільки гучний саме цей звук. Для навушників є окрема ручка внизу.'),
];

/** Педалі в тому порядку, у якому крізь них іде звук. before — до підсилювача. */
export const PEDALS = [
  {
    id: 'gate', title: 'Шумодав', before: true, note: 'Прибирає шипіння, коли струни мовчать.',
    knobs: [knob('amount', 'Сила', 'Наскільки тихо стає в паузах. Якщо обриває тихі ноти, прикрути.', 40)],
  },
  {
    id: 'comp', title: 'Компресор', before: true, note: 'Вирівнює тихі й гучні ноти, вони довше тягнуться.',
    knobs: [knob('amount', 'Сила', 'Наскільки рівними стають удари.', 45), knob('level', 'Гучність', 'Гучність після компресора.')],
  },
  {
    id: 'wah', title: 'Автовау', before: true, note: 'Каже «вау» від кожного удару. Що сильніше б’єш, то ширше.',
    knobs: [knob('sense', 'Чутливість', 'Від якої сили удару вау відкривається.'), knob('peak', 'Виразність', 'Наскільки різкий цей «вау».')],
  },
  {
    id: 'octave', title: 'Октава', before: true, note: 'Додає до ноти таку саму нижче, як у баса, або вище, як в органа.',
    knobs: [
      knob('down', 'Нижче', 'Та сама нота на октаву нижче. Разом із «Гітара» на нулі виходить бас.', 45),
      knob('up', 'Вище', 'Та сама нота на октаву вище: орган або дванадцять струн.', 0),
      knob('dry', 'Гітара', 'Скільки лишити самої гітари.', 80),
    ],
  },
  {
    id: 'drive', title: 'Перевантаження', before: true, note: 'Педаль, від якої гітара хрипить іще до підсилювача.',
    types: [
      { id: 'over', title: 'Овердрайв', note: 'М’який хрип' },
      { id: 'dist', title: 'Дисторшн', note: 'Щільний і різкий' },
      { id: 'fuzz', title: 'Фаз', note: 'Кошлатий, дзижчить' },
    ],
    knobs: [
      knob('gain', 'Хрип', 'Скільки перевантаження додає педаль.', 40),
      knob('tone', 'Тон', 'Ліворуч темніше, праворуч яскравіше.'),
      knob('level', 'Гучність', 'Більше — сильніше розганяє підсилювач.'),
    ],
  },
  {
    id: 'eq', title: 'Еквалайзер', before: false, note: 'П’ять повзунків: вище — цієї частини звуку більше.',
    knobs: EQ_BANDS.map((b, i) =>
      knob(b.key, ['Гул', 'Тіло', 'Голос', 'Дзвін', 'Шепіт'][i], [
        '100 Гц: найнижче гудіння.',
        '300 Гц: повнота. Забагато — звук каламутний.',
        '900 Гц: гітару краще чути в гурті.',
        '2500 Гц: дзвін і чіткість удару.',
        '6000 Гц: повітря й шурхіт медіатора.',
      ][i], 0, { min: -12, max: 12, unit: 'дБ', slider: true }),
    ),
  },
  {
    id: 'odd', title: 'Дивина', before: false, note: 'Псує звук навмисно й весело.',
    types: [
      { id: 'alien', title: 'Прибулець', note: 'Металевий голос із космосу' },
      { id: 'bits', title: '8 біт', note: 'Стара ігрова приставка' },
      { id: 'vinyl', title: 'Платівка', note: 'Заїжджена: пливе й потріскує' },
    ],
    knobs: [knob('amount', 'Скільки', 'Наскільки сильно зіпсувати.', 60), knob('color', 'Характер', 'Ліворуч ближче до гітари, праворуч дивніше.', 45)],
  },
  {
    id: 'mod', title: 'Рух', before: false, note: 'Звук хвилюється й розходиться на два вуха.',
    types: [
      { id: 'chorus', title: 'Хорус', note: 'Наче грають дві гітари' },
      { id: 'flanger', title: 'Фленджер', note: 'Літак пролітає' },
      { id: 'phaser', title: 'Фейзер', note: 'Звук повільно крутиться' },
      { id: 'tremolo', title: 'Тремоло', note: 'Гучність тремтить' },
      { id: 'vibrato', title: 'Вібрато', note: 'Нота гойдається вгору-вниз' },
      { id: 'rotor', title: 'Ротор', note: 'Колонка, що крутиться, як в органа' },
      { id: 'honky', title: 'Хонкі-тонк', note: 'Розстроєне піаніно із салуну' },
    ],
    knobs: [knob('rate', 'Швидкість', 'Як швидко хвилюється звук.', 35), knob('depth', 'Глибина', 'Наскільки сильно це чути.')],
  },
  {
    id: 'delay', title: 'Луна', before: false, note: 'Повторює зігране, як луна в горах.',
    types: [
      { id: 'straight', title: 'Рівна', note: 'Повтори просто позаду' },
      { id: 'pingpong', title: 'Ліво-право', note: 'Повтори стрибають з вуха у вухо' },
      { id: 'tape', title: 'Стрічка', note: 'Старий магнітофон: повтори теплі й трохи пливуть' },
      { id: 'reverse', title: 'Навпаки', note: 'Повтори грають задом наперед' },
    ],
    knobs: [
      knob('time', 'Пауза', 'Час до повтору, у мілісекундах.', 380, { min: 60, max: 900, unit: 'мс' }),
      knob('repeats', 'Повтори', 'Скільки разів повториться.', 35),
      knob('mix', 'Скільки', 'Наскільки гучна луна.', 30),
    ],
  },
  {
    id: 'reverb', title: 'Зала', before: false, note: 'Відлуння довкола гітари.',
    types: [
      { id: 'hall', title: 'Зала', note: 'Від кімнати до собору' },
      { id: 'spring', title: 'Пружина', note: 'Дзвенить, як у старому підсилювачі' },
      { id: 'cosmos', title: 'Космос', note: 'Нота розцвітає хором угорі' },
    ],
    knobs: [knob('size', 'Розмір', 'Ліворуч коротке відлуння, праворуч довге.', 40), knob('mix', 'Скільки', 'Наскільки далеко стоїть гітара.', 25)],
  },
];

const valuesOf = (knobs) => Object.fromEntries(knobs.map((k) => [k.key, k.value]));

/** Звук, від якого відштовхуються всі інші: чистий, увімкнено лише шумодав і трохи зали. */
export const DEFAULTS = {
  trim: 0, // вирівнює гучність готових звуків, дБ
  amp: { model: 'clean', ...valuesOf(AMP_KNOBS) },
  cab: { type: 'open' },
  ...Object.fromEntries(
    PEDALS.map((p) => [p.id, { on: p.id === 'gate', ...(p.types ? { type: p.types[0].id } : {}), ...valuesOf(p.knobs) }]),
  ),
};

/** Доповнити неповний набір і відкинути зайве: збережене могло бути з іншої версії або зіпсоване. */
export function complete(partial = {}) {
  const out = {};
  for (const [block, base] of Object.entries(DEFAULTS)) {
    const given = partial?.[block];
    if (typeof base === 'number') {
      out[block] = Number.isFinite(given) ? Math.min(18, Math.max(-24, given)) : base;
      continue;
    }
    out[block] = { ...base };
    for (const [key, value] of Object.entries(base)) {
      const v = given?.[key];
      if (typeof v !== typeof value) continue;
      if (typeof v === 'number') {
        const k = knobOf(block, key);
        if (Number.isFinite(v)) out[block][key] = Math.min(k.max, Math.max(k.min, v));
      } else if (typeof v === 'boolean' || optionsOf(block, key).includes(v)) out[block][key] = v;
    }
  }
  return out;
}

export function knobOf(block, key) {
  const knobs = block === 'amp' ? AMP_KNOBS : PEDALS.find((p) => p.id === block).knobs;
  return knobs.find((k) => k.key === key);
}

function optionsOf(block, key) {
  if (block === 'amp') return key === 'model' ? AMPS.map((a) => a.id) : [];
  if (block === 'cab') return CABS.map((c) => c.id);
  return (PEDALS.find((p) => p.id === block).types ?? []).map((t) => t.id);
}

export const same = (a, b) => JSON.stringify(complete(a)) === JSON.stringify(complete(b));
