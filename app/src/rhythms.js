// Готові ритми драм-машини. Рядок — один такт одного барабана: X сильно, x звичайно, o ледь чутно, крапка — тиша.

/** Барабани згори вниз, як на екрані. */
export const DRUMS = [
  { id: 'crash', title: 'Креш', note: 'Велика тарілка: наголошує початок частини.' },
  { id: 'ride', title: 'Райд', note: 'Тарілка для рівного дзвону.' },
  { id: 'open', title: 'Відкритий хет', note: 'Дві тарілки на педалі, розтулені: шипить довго.' },
  { id: 'hat', title: 'Закритий хет', note: 'Ті самі тарілки, стулені: коротко цокає й тримає рух.' },
  { id: 'shaker', title: 'Шейкер', note: 'М’який шурхіт.' },
  { id: 'high', title: 'Високий том', note: 'Барабан із нотою, для перебивок.' },
  { id: 'low', title: 'Низький том', note: 'Те саме, але нижче.' },
  { id: 'clap', title: 'Плеск', note: 'Плеск у долоні.' },
  { id: 'rim', title: 'Обідок', note: 'Паличкою по краю малого: сухий стук.' },
  { id: 'snare', title: 'Малий', note: 'Різкий удар. Зазвичай на «два» й «чотири».' },
  { id: 'kick', title: 'Бочка', note: 'Найнижчий удар, ногою. Зазвичай на «раз».' },
];

export const KITS = [
  { id: 'live', title: 'Живі', note: 'Звичайна рокова установка' },
  { id: 'soft', title: 'М’які', note: 'Тихіша гра, для блюзу й балад' },
  { id: 'electro', title: 'Електронні', note: 'Драм-машина вісімдесятих' },
];

const EIGHTHS = 'X.x.X.x.X.x.X.x.';
/** Перебивка займає дві останні долі такту. */
const FILLS = {
  16: { snare: '........xoxxXx..', high: '............x.X.', low: '..............xX', kick: '........X...X...' },
  12: { snare: '......X.xXx.', high: '.........xX.', low: '..........xX', kick: '......X..X..' },
};
const METAL_FILL = { snare: '........xxxx....', high: '............xx..', low: '..............xx', kick: '........xxxxxxxx' };
const WALTZ_FILL = { snare: '....x.x.x.x.', low: '.........xxX', kick: '....X...X...' };

/** steps — клітинок у такті, beats — долей; swing — наскільки запізнюється кожна друга клітинка, 0…0,5. */
const LIST = [
  { id: 'click', title: 'Лише лік', note: 'Метроном: сухий стук на кожну долю.', bpm: 100, rows: { rim: 'X...x...x...x...' }, plain: true },
  { id: 'rock', title: 'Рок', note: 'Найпростіший і найуживаніший. З нього добре починати.', bpm: 110, rows: { hat: EIGHTHS, snare: '....X.......X...', kick: 'X.......X.x.....' } },
  { id: 'hard', title: 'Хард-рок', note: 'Широко розтулений хет, важка бочка.', bpm: 92, rows: { open: 'X...x...x...x...', snare: '....X.......X...', kick: 'X.x....xX.x.....' } },
  { id: 'rocknroll', title: 'Рок-н-рол', note: 'Розгойданий ритм п’ятдесятих.', bpm: 164, steps: 12, rows: { ride: 'X..x.xX..x.x', snare: '...X.....X.o', kick: 'X..o..X..o..' } },
  { id: 'surf', title: 'Серф', note: 'Швидкий пляжний ритм із подвійним ударом.', bpm: 156, rows: { ride: EIGHTHS, snare: '....X.X.....X...', kick: 'X.......X.x.....' } },
  { id: 'punk', title: 'Панк', note: 'Швидко й прямо.', bpm: 176, rows: { open: 'x...x...x...x...', hat: '..x...x...x...x.', snare: '....X.......X...', kick: 'X.x.....X.x.....' } },
  { id: 'metal', title: 'Метал', note: 'Дві бочки без перерви.', bpm: 130, rows: { ride: 'X...X...X...X...', snare: '....X.......X...', kick: 'XxxxXxxxXxxxXxxx' }, fill: METAL_FILL },
  { id: 'doom', title: 'Важко й повільно', note: 'Один малий на такт, багато місця для риффа.', bpm: 68, rows: { open: 'X...x...x...x...', snare: '........X.......', kick: 'X.....x...x...o.' } },
  { id: 'shuffle', title: 'Блюзовий шафл', note: 'Кульгавий хід «та-а-та, та-а-та». Основа блюзу.', bpm: 112, steps: 12, kit: 'soft', rows: { hat: 'X.xX.xX.xX.x', snare: '...X.....X..', kick: 'X....oX.....' } },
  { id: 'slowblues', title: 'Повільний блюз', note: 'Кожна доля ділиться на три. Для довгих нот.', bpm: 58, steps: 12, kit: 'soft', rows: { hat: 'XxxXxxXxxXxx', snare: '...X.....X..', kick: 'X....xX....o' } },
  { id: 'funk', title: 'Фанк', note: 'Дрібний хет, а бочка відповідає не там, де чекаєш.', bpm: 98, rows: { hat: 'XoxoXoxoXoxoXo.o', open: '..............x.', snare: '....X..o.o..X..o', kick: 'X..x..x...x..x..' } },
  { id: 'disco', title: 'Диско', note: 'Бочка на кожну долю, хет поміж ними.', bpm: 118, kit: 'electro', rows: { open: '..x...x...x...x.', hat: 'x...x...x...x...', clap: '....X.......X...', kick: 'X...X...X...X...' } },
  { id: 'hiphop', title: 'Хіп-хоп', note: 'Ледачий, трохи запізнюється.', bpm: 86, swing: 0.24, kit: 'electro', rows: { hat: 'XoxoXoxoXoxoXoxo', snare: '....X.......X...', kick: 'X..x...x..X.....' } },
  { id: 'reggae', title: 'Регі', note: 'На «раз» тиша, вся вага на «три».', bpm: 74, swing: 0.16, rows: { hat: '..x...x...x...xo', rim: '........X.......', kick: '........X.......' } },
  { id: 'bossa', title: 'Босанова', note: 'Легкий бразильський ритм для чистої гітари.', bpm: 124, kit: 'soft', rows: { shaker: 'xoxoxoxoxoxoxoxo', rim: 'x..x..x...x..x..', kick: 'X..oX..oX..oX..o' } },
  { id: 'ballad', title: 'Балада', note: 'Повільно, м’яко, багато повітря.', bpm: 70, kit: 'soft', rows: { hat: 'X.x.x.x.X.x.x.x.', rim: '....X.......X...', kick: 'X.........x.....' } },
  { id: 'waltz', title: 'Вальс', note: 'На три долі: «раз, два, три».', bpm: 100, steps: 12, beats: 3, kit: 'soft', rows: { hat: '....x...x...', rim: '....x...x...', kick: 'X...........' }, fill: WALTZ_FILL },
];

export const RHYTHMS = LIST.map((r) => {
  const { steps = 16, beats = 4, swing = 0, kit = 'live', plain = false } = r;
  return { ...r, steps, beats, swing, kit, plain, fill: plain ? null : (r.fill ?? FILLS[steps]) };
});
export const rhythmOf = (id) => RHYTHMS.find((r) => r.id === id);

/** Скільки секунд триває такт. */
export const barSeconds = (beats, bpm) => (beats * 60) / bpm;
