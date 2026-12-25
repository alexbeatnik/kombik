// Готові звуки. У кожному записано лише те, чим він відрізняється від звичайного чистого.

import { complete } from './params.js';
import { LEVELS } from './preset-levels.js';

const on = (o = {}) => ({ on: true, ...o });

export const GROUPS = [
  { id: 'clean', title: 'Чисті' },
  { id: 'blues', title: 'Блюз' },
  { id: 'funk', title: 'Фанк' },
  { id: 'rock', title: 'Рок' },
  { id: 'metal', title: 'Метал' },
  { id: 'space', title: 'Простір' },
  { id: 'retro', title: 'Ретро' },
  { id: 'other', title: 'Наче не гітара' },
  { id: 'odd', title: 'Дивні' },
];

/** riff — який приклад грати, коли гітари під рукою немає. */
const LIST = [
  // Чисті
  { id: 'crystal', group: 'clean', title: 'Кришталь', note: 'Дзвінкий чистий звук. З нього добре починати.', riff: 'arpeggio',
    amp: { gain: 20, bass: 48, treble: 56, presence: 58 }, cab: { type: 'twin' }, reverb: on({ size: 35, mix: 24 }) },
  { id: 'jazz', group: 'clean', title: 'Джаз', note: 'Круглий і темний, наче в маленькому клубі. Перемикач датчиків постав до грифа.', riff: 'chords',
    amp: { model: 'tweed', gain: 8, bass: 58, mid: 58, treble: 22, presence: 25 }, comp: on({ amount: 25 }), reverb: on({ size: 30, mix: 20 }) },
  { id: 'country', group: 'clean', title: 'Кантрі', note: 'Пружний і яскравий, із короткою луною відразу за нотою.', riff: 'lick',
    amp: { gain: 34, bass: 42, mid: 52, treble: 62, presence: 62 }, comp: on({ amount: 55 }), delay: on({ time: 105, repeats: 8, mix: 32 }), reverb: on({ size: 22, mix: 16 }) },
  { id: 'eighties', group: 'clean', title: 'Вісімдесяті', note: 'Чистий звук із хорусом: широкий і трохи скляний.', riff: 'arpeggio',
    amp: { gain: 16, bass: 44, mid: 42, treble: 62, presence: 60 }, cab: { type: 'twin' }, comp: on({ amount: 45 }), mod: on({ type: 'chorus', rate: 38, depth: 62 }), reverb: on({ size: 48, mix: 28 }) },
  { id: 'fireside', group: 'clean', title: 'Біля ватри', note: 'Майже акустична гітара: без динаміка, з повітрям угорі.', riff: 'arpeggio',
    amp: { gain: 4, bass: 40, mid: 34, treble: 58, presence: 52 }, cab: { type: 'none' }, comp: on({ amount: 40 }), eq: on({ b100: 2, b300: -5, b900: -4, b2500: 1, b6000: 3 }), reverb: on({ size: 26, mix: 22 }) },

  // Блюз
  { id: 'blues', group: 'blues', title: 'Блюзовий хрип', note: 'Тихо граєш — чисто, сильно — хрипить.', riff: 'lick',
    amp: { model: 'tweed', gain: 52, bass: 50, mid: 58, treble: 50 }, reverb: on({ size: 32, mix: 22 }) },
  { id: 'texas', group: 'blues', title: 'Техаський блюз', note: 'Педаль штовхає чистий підсилювач. Дуже пасує до стратокастера.', riff: 'lick',
    drive: on({ type: 'over', gain: 42, tone: 52, level: 62 }), amp: { gain: 62, bass: 54, mid: 60, treble: 52, presence: 52 }, reverb: on({ size: 34, mix: 24 }) },
  { id: 'slow', group: 'blues', title: 'Повільний блюз', note: 'Нота довго тягнеться й тане в залі.', riff: 'lead',
    drive: on({ type: 'over', gain: 55, tone: 44, level: 58 }), amp: { model: 'tweed', gain: 62, bass: 52, mid: 62, treble: 44 }, delay: on({ time: 420, repeats: 28, mix: 20 }), reverb: on({ size: 52, mix: 28 }) },
  { id: 'juke', group: 'blues', title: 'Шинок', note: 'Маленький підсилювач, викручений на повну.', riff: 'riff',
    amp: { model: 'tweed', gain: 88, bass: 44, mid: 66, treble: 56 }, reverb: on({ size: 18, mix: 18 }) },

  // Фанк
  { id: 'funk', group: 'funk', title: 'Фанк', note: 'Сухий і чіткий: кожен удар клацає.', riff: 'funk',
    amp: { gain: 24, bass: 40, mid: 48, treble: 62, presence: 66 }, cab: { type: 'twin' }, comp: on({ amount: 66 }), reverb: on({ size: 14, mix: 10 }) },
  { id: 'wah', group: 'funk', title: 'Фанк із вау', note: 'Гітара говорить «вау» від кожного удару.', riff: 'funk',
    amp: { gain: 30, bass: 48, mid: 54, treble: 58, presence: 58 }, wah: on({ sense: 56, peak: 58 }), comp: on({ amount: 50 }), reverb: on({ size: 16, mix: 12 }) },
  { id: 'disco', group: 'funk', title: 'Диско', note: 'Рівний ритм, що повільно крутиться.', riff: 'funk',
    amp: { gain: 18, bass: 38, mid: 46, treble: 64, presence: 62 }, cab: { type: 'twin' }, comp: on({ amount: 60 }), mod: on({ type: 'phaser', rate: 30, depth: 60 }), reverb: on({ size: 26, mix: 16 }) },

  // Рок
  { id: 'rocknroll', group: 'rock', title: 'Рок-н-рол', note: 'Легкий хрип для акордів і риффів п’ятдесятих.', riff: 'riff',
    amp: { model: 'british', gain: 14, bass: 48, mid: 54, treble: 56 }, delay: on({ time: 120, repeats: 6, mix: 22 }), reverb: on({ size: 24, mix: 16 }) },
  { id: 'classic', group: 'rock', title: 'Класичний рок', note: 'Британський підсилювач і велика колонка. Рок сімдесятих.', riff: 'riff',
    amp: { model: 'british', gain: 48, bass: 50, mid: 58, treble: 56, presence: 54 }, cab: { type: 'stack' }, reverb: on({ size: 28, mix: 14 }) },
  { id: 'punk', group: 'rock', title: 'Панк', note: 'Гучно, швидко, без прикрас.', riff: 'power',
    amp: { model: 'british', gain: 72, bass: 46, mid: 62, treble: 62, presence: 60 }, cab: { type: 'stack' } },
  { id: 'grunge', group: 'rock', title: 'Гранж', note: 'Брудний дисторшн, що трохи пливе.', riff: 'power',
    drive: on({ type: 'dist', gain: 58, tone: 46, level: 54 }), amp: { gain: 48, bass: 56, mid: 50, treble: 48 }, cab: { type: 'stack' }, mod: on({ type: 'chorus', rate: 26, depth: 34 }), reverb: on({ size: 26, mix: 12 }) },
  { id: 'garage', group: 'rock', title: 'Гараж', note: 'Кошлатий фаз шістдесятих.', riff: 'riff',
    drive: on({ type: 'fuzz', gain: 48, tone: 52, level: 52 }), amp: { model: 'tweed', gain: 38, bass: 50, mid: 56, treble: 54 }, reverb: on({ size: 22, mix: 16 }) },
  { id: 'solo', group: 'rock', title: 'Рокове соло', note: 'Співуча нота з луною. Для мелодій на тонких струнах.', riff: 'lead',
    amp: { model: 'lead', gain: 52, bass: 48, mid: 62, treble: 50, presence: 50 }, cab: { type: 'stack' }, delay: on({ type: 'pingpong', time: 400, repeats: 34, mix: 28 }), reverb: on({ size: 44, mix: 20 }) },

  // Метал
  { id: 'heavy', group: 'metal', title: 'Важкий риф', note: 'Метал вісімдесятих: щільно й зло.', riff: 'metal',
    gate: on({ amount: 72 }), amp: { model: 'lead', gain: 68, bass: 56, mid: 52, treble: 58, presence: 58 }, cab: { type: 'stack' } },
  { id: 'tight', group: 'metal', title: 'Сучасний метал', note: 'Низи короткі й чіткі. Прикривай струни ребром долоні.', riff: 'metal',
    gate: on({ amount: 86 }), drive: on({ type: 'over', gain: 12, tone: 62, level: 66 }), amp: { model: 'metal', gain: 50, bass: 54, mid: 44, treble: 56, presence: 58 }, cab: { type: 'stack' } },
  { id: 'doom', group: 'metal', title: 'Дум', note: 'Повільний, темний, як лавина.', riff: 'power',
    gate: on({ amount: 60 }), drive: on({ type: 'fuzz', gain: 62, tone: 30, level: 54 }), amp: { model: 'british', gain: 40, bass: 68, mid: 50, treble: 38, presence: 38 }, cab: { type: 'stack' }, reverb: on({ size: 40, mix: 14 }) },
  { id: 'shred', group: 'metal', title: 'Метал-соло', note: 'Найдовша нота й широка луна.', riff: 'lead',
    gate: on({ amount: 62 }), amp: { model: 'metal', gain: 46, bass: 44, mid: 66, treble: 50, presence: 52 }, cab: { type: 'stack' }, delay: on({ type: 'pingpong', time: 360, repeats: 32, mix: 28 }), reverb: on({ size: 48, mix: 20 }) },

  // Простір
  { id: 'dream', group: 'space', title: 'Мрія', note: 'Хорус, луна й довгий хвіст. Грай повільно.', riff: 'arpeggio',
    amp: { gain: 16, bass: 44, treble: 56 }, cab: { type: 'twin' }, comp: on({ amount: 48 }), mod: on({ type: 'chorus', rate: 24, depth: 70 }), delay: on({ type: 'pingpong', time: 460, repeats: 46, mix: 40 }), reverb: on({ size: 70, mix: 44 }) },
  { id: 'cosmos', group: 'space', title: 'Космос', note: 'Кожна нота розцвітає вгорі хором. Грай повільно й лишай паузи.', riff: 'chords',
    amp: { gain: 12, bass: 40, mid: 46, treble: 52 }, comp: on({ amount: 58 }), mod: on({ type: 'phaser', rate: 10, depth: 45 }), delay: on({ time: 640, repeats: 44, mix: 26 }), reverb: on({ type: 'cosmos', size: 76, mix: 78 }) },
  { id: 'aurora', group: 'space', title: 'Північне сяйво', note: 'Широкий хорус і зоряний хвіст. Гарно для перебору струн.', riff: 'arpeggio',
    amp: { gain: 14, bass: 42, treble: 58, presence: 58 }, cab: { type: 'twin' }, comp: on({ amount: 52 }), mod: on({ type: 'chorus', rate: 18, depth: 78 }), delay: on({ type: 'pingpong', time: 380, repeats: 36, mix: 28 }), reverb: on({ type: 'cosmos', size: 58, mix: 56 }) },
  { id: 'weightless', group: 'space', title: 'Невагомість', note: 'Ноти вертаються задом наперед і тануть. Де був удар, уже й не зрозуміло.', riff: 'lead',
    amp: { gain: 18, bass: 44, mid: 50, treble: 50 }, comp: on({ amount: 36 }), delay: on({ type: 'reverse', time: 560, repeats: 34, mix: 78 }), reverb: on({ type: 'cosmos', size: 66, mix: 52 }) },
  { id: 'underwater', group: 'space', title: 'Під водою', note: 'Звук глухий і гойдається, наче з дна моря.', riff: 'arpeggio',
    amp: { gain: 16, bass: 54, mid: 50, treble: 34, presence: 26 }, comp: on({ amount: 50 }), eq: on({ b100: 2, b300: 3, b2500: -7, b6000: -10 }), mod: on({ type: 'vibrato', rate: 14, depth: 74 }), reverb: on({ size: 62, mix: 46 }) },
  { id: 'surf', group: 'space', title: 'Серф', note: 'Пляж шістдесятих: тремоло й багато зали.', riff: 'lick',
    amp: { gain: 26, bass: 48, treble: 62, presence: 58 }, mod: on({ type: 'tremolo', rate: 58, depth: 46 }), reverb: on({ size: 46, mix: 46 }) },
  { id: 'dub', group: 'space', title: 'Регі', note: 'Короткі акорди, за якими біжить луна.', riff: 'funk',
    amp: { gain: 18, bass: 54, mid: 50, treble: 46 }, delay: on({ time: 500, repeats: 52, mix: 42 }), reverb: on({ size: 36, mix: 24 }) },

  // Ретро
  { id: 'western', group: 'retro', title: 'Вестерн', note: 'Пустеля, пружинна зала й тремтливі струни, як у кіно про ковбоїв.', riff: 'lick',
    amp: { gain: 24, bass: 54, mid: 48, treble: 60, presence: 56 }, cab: { type: 'twin' }, delay: on({ type: 'tape', time: 260, repeats: 18, mix: 18 }), mod: on({ type: 'tremolo', rate: 46, depth: 52 }), reverb: on({ type: 'spring', size: 62, mix: 56 }) },
  { id: 'rockabilly', group: 'retro', title: 'Рокабілі', note: 'Стрічкова луна відразу за нотою. Рок-н-рол п’ятдесятих із контрабасом поруч.', riff: 'lick',
    amp: { model: 'tweed', gain: 40, bass: 46, mid: 54, treble: 60, presence: 56 }, comp: on({ amount: 34 }), delay: on({ type: 'tape', time: 130, repeats: 16, mix: 46 }), reverb: on({ type: 'spring', size: 24, mix: 24 }) },
  { id: 'gramophone', group: 'retro', title: 'Стара платівка', note: 'Наче гітару записали сто років тому: пливе, шурхотить і потріскує.', riff: 'chords',
    amp: { model: 'tweed', gain: 22, bass: 50, mid: 58, treble: 46 }, odd: on({ type: 'vinyl', amount: 62, color: 56 }), reverb: on({ size: 20, mix: 18 }) },

  // Наче не гітара
  { id: 'honky', group: 'other', title: 'Хонкі-тонк', note: 'Розстроєне піаніно із салуну. Грай коротко й бадьоро: бас, акорд, бас, акорд.', riff: 'saloon',
    amp: { gain: 6, bass: 46, mid: 46, treble: 60, presence: 60 }, cab: { type: 'none' }, comp: on({ amount: 62 }), eq: on({ b100: 1, b300: -4, b900: 2, b2500: 4, b6000: 1 }), mod: on({ type: 'honky', rate: 66, depth: 82 }), reverb: on({ size: 20, mix: 20 }) },
  { id: 'twelve', group: 'other', title: 'Дванадцять струн', note: 'До кожної струни додано ще одну, вищу. Акорди аж сяють.', riff: 'arpeggio',
    octave: on({ down: 0, up: 46, dry: 90 }), amp: { gain: 8, bass: 42, mid: 42, treble: 62, presence: 62 }, cab: { type: 'twin' }, comp: on({ amount: 48 }), mod: on({ type: 'honky', rate: 18, depth: 56 }), reverb: on({ size: 34, mix: 24 }) },
  { id: 'organ', group: 'other', title: 'Орган', note: 'Гітара гуде, як старий орган із крутною колонкою. Тягни акорди довго.', riff: 'chords',
    octave: on({ down: 38, up: 66, dry: 52 }), amp: { model: 'tweed', gain: 26, bass: 50, mid: 58, treble: 46, presence: 40 }, comp: on({ amount: 84 }), mod: on({ type: 'rotor', rate: 86, depth: 84 }), reverb: on({ size: 44, mix: 26 }) },
  { id: 'bass', group: 'other', title: 'Бас-гітара', note: 'Гітара на октаву нижче. Запиши нею басову лінію до свого трека, грай по одній ноті.', riff: 'riff',
    gate: on({ amount: 30 }), octave: on({ down: 86, up: 0, dry: 0 }), amp: { gain: 20, bass: 58, mid: 58, treble: 46, presence: 40 }, cab: { type: 'none' }, comp: on({ amount: 58 }), eq: on({ b100: 4, b300: 0, b900: 2, b2500: -2, b6000: -8 }) },

  // Дивні
  { id: 'radio', group: 'odd', title: 'Старе радіо', note: 'Наче гітара грає зі старого приймача.', riff: 'lick',
    amp: { model: 'tweed', gain: 66, bass: 40, mid: 60 }, cab: { type: 'radio' }, reverb: on({ size: 14, mix: 12 }) },
  { id: 'jet', group: 'odd', title: 'Літак', note: 'Фленджер на перевантаженні: звук злітає й сідає.', riff: 'power',
    amp: { model: 'british', gain: 60, bass: 48, mid: 54, treble: 58 }, cab: { type: 'stack' }, mod: on({ type: 'flanger', rate: 26, depth: 82 }), reverb: on({ size: 34, mix: 18 }) },
  { id: 'robot', group: 'odd', title: 'Робот', note: 'Фаз і вау разом: гітара схожа на синтезатор.', riff: 'riff',
    drive: on({ type: 'fuzz', gain: 74, tone: 68, level: 48 }), wah: on({ sense: 70, peak: 82 }), amp: { gain: 30, mid: 60, treble: 58 }, mod: on({ type: 'phaser', rate: 46, depth: 56 }) },
  { id: 'gameboy', group: 'odd', title: 'Ігрова приставка', note: 'Музика зі старої гри: усе в сходинках. Найкраще по одній ноті.', riff: 'riff',
    amp: { gain: 26, bass: 46, mid: 58, treble: 58 }, cab: { type: 'none' }, comp: on({ amount: 70 }), odd: on({ type: 'bits', amount: 84, color: 54 }) },
  { id: 'alien', group: 'odd', title: 'Прибулець', note: 'Замість ноти — дзвін невідомої планети. Спробуй грати ту саму мелодію, що й завжди.', riff: 'lead',
    amp: { gain: 22, mid: 54, treble: 54 }, comp: on({ amount: 32 }), odd: on({ type: 'alien', amount: 78, color: 58 }), delay: on({ type: 'tape', time: 340, repeats: 46, mix: 34 }), reverb: on({ type: 'cosmos', size: 46, mix: 34 }) },
  { id: 'backwards', group: 'odd', title: 'Задом наперед', note: 'Кожна нота спершу наростає, а потім обривається. Грай довгі ноти.', riff: 'lead',
    drive: on({ type: 'over', gain: 40, tone: 48, level: 54 }), amp: { model: 'tweed', gain: 48, bass: 48, mid: 58, treble: 50 }, delay: on({ type: 'reverse', time: 420, repeats: 12, mix: 100 }), reverb: on({ size: 38, mix: 22 }) },
];

export const PRESETS = LIST.map(({ id, group, title, note, riff, ...params }) => ({ id, group, title, note, riff, params: complete({ trim: LEVELS[id] ?? 0, ...params }) }));
export const presetOf = (id) => PRESETS.find((p) => p.id === id);
