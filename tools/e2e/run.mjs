// Перевіряє справжню апку від початку до кінця з підставною гітарою: чи чути, чи записується, чи не засвистить.
//   npm run e2e                      усі сценарії, по чотири одночасно
//   npm run e2e -- --only запис      лише ті, у назві яких є це слово
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { renderRiff } from '../../app/src/demo.js';
import { presetOf } from '../../app/src/presets.js';
import { loudness, peak, play, rms, tone } from '../../test-support/sound.js';
import { launch, sleep } from './app.mjs';

/** WAV із 24-бітним стерео -> { rate, left, right }. */
async function readWav(file) {
  const b = await readFile(file);
  assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWAVE');
  assert.equal(b.readUInt16LE(34), 24);
  assert.equal(b.readUInt32LE(40), b.length - 44, 'довжина в заголовку');
  const channel = (c) => Float32Array.from({ length: (b.length - 44) / 6 }, (_, i) => b.readIntLE(44 + i * 6 + c * 3, 3) / 8388607);
  return { rate: b.readUInt32LE(24), left: channel(0), right: channel(1) };
}
const recorded = async (page) => {
  const names = (await readdir(page.folder)).filter((n) => n.endsWith('.wav')).sort();
  return Promise.all(names.map((n) => readWav(path.join(page.folder, n))));
};
/** Скільки високого шуму й обертонів відносно низу: грубий «відбиток» тембру. */
const colour = (x, rate) => [110, 220, 440, 880, 1760, 3520].map((f) => {
  let sum = 0;
  for (let k = 0; k < 6; k++) sum += tone(x, f * 2 ** (k / 12), Math.round(0.3 * rate), Math.round(1.8 * rate), rate) ** 2;
  return 10 * Math.log10(sum + 1e-14);
});

/** Записати лінію трека, поки work робить своє; seconds — скільки тривати після «Грай!». */
async function takeLine(page, seconds, work) {
  const lines = await page.run(`document.querySelectorAll('.lane:not(.is-live)').length`);
  await page.press('Записати лінію');
  await page.sees('Приготуйся');
  await work?.();
  await page.sees('Грай!', 9000);
  await sleep(seconds * 1000);
  await page.press('Зупинити запис');
  await page.until(`document.querySelectorAll('.lane:not(.is-live)').length === ${lines + 1}`);
}

/** На яких секундах починаються удари. */
function hitsOf(x, rate) {
  const top = peak(x);
  const starts = [];
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > top * 0.3 && i - (starts.at(-1) ?? -rate) > 0.4 * rate) starts.push(i);
  return starts.map((i) => i / rate);
}
const grip = (page, side) => page.run(`Number([...document.querySelectorAll('.grip.is-${side}')].find((g) => g.offsetParent).getAttribute('aria-valuenow'))`);

const SCENES = {
  async 'тюнер: чує струну, радить, відзначає настроєну, у навушниках тиша'(page) {
    await page.press('Тюнер');
    await page.sees('Увімкни гітару, і тюнер почує струну.');
    await page.press('Почати настроювання');
    const say = `document.querySelector('.tuner-say').innerText`;
    await page.until(`${say} === 'Зіграй одну струну, не притискаючи її.'`);
    await page.run('__ring(108.5)');
    await page.until(`${say} === 'Нижче, ніж треба: підтягни струну.'`);
    assert.match(await page.text('.tuner-exactly'), /^Нижче на 2[34] сотих півтону$/);
    assert.match(await page.text('.tuner-note'), /^A\s+Ля, 5 струна$/);
    assert.ok((await page.run('__loudness()')) < 0.001, 'поки настроюють, у навушниках тиша');
    await page.run('__ring(110)');
    await page.until(`${say} === 'Рівно. Ця струна настроєна.'`);
    await page.sees('Настроєно 1 із 6');
    // Решта струн.
    for (const [freq, n] of [[82.41, 2], [146.83, 3], [196, 4], [246.94, 5], [329.63, 6]]) {
      await page.run(`__ring(${freq}, 1.4)`);
      await page.sees(`Настроєно ${n} із 6`);
    }
    await page.sees('Усі шість струн настроєно', 6000);
    // Зовсім розстроєну струну вибирають самі.
    await page.press('2 струна, Сі, настроєно');
    await page.sees('Зіграй 2 струну.');
    await page.run('__ring(207.65)');
    await page.sees('Набагато нижче, ніж треба: підтягни струну.');
    // Інший стрій: запам'ятовується, рахунок починається знову.
    await page.press('Drop D');
    await page.sees('Настроєно 0 із 6');
    await page.run('__ring(73.42)');
    await page.sees('Ре, 6 струна');
    // Чути гітару — лише коли попросили; поза тюнером чути завжди.
    await page.press('Чути гітару під час настроювання');
    await page.run('__ring(110)');
    await page.until('__loudness() > 0.02');
    await page.press('Чути гітару під час настроювання');
    await page.until('__loudness() < 0.001');
    await page.press('Звук');
    await page.run('__ring(110)');
    await page.until('__loudness() > 0.02');
    await page.press('Тюнер');
    assert.equal(await page.run(`[...document.querySelectorAll('.tuner-side input[type=radio]')].find((r) => r.checked).value`), 'drop');
    // «Записати» в тюнері веде до звуку: тиші ніхто не запише.
    await page.press('Записати');
    await page.sees('Зупинити запис');
    await page.run('__ring(110)');
    await sleep(900);
    await page.press('Тюнер');
    await page.sees('Іде запис, тому гітару чути як завжди.');
    await sleep(500);
    await page.press('Зупинити запис');
    await page.until(`!document.querySelector('.record.is-on')`);
    const [{ left, rate }] = await recorded(page);
    assert.ok(rms(left, left.length - 0.3 * rate) > 0.005, 'тюнер не заглушив запису');
  },

  async 'тюнер через мікрофон: без навушників, без запитань і без свисту'(page) {
    await page.run('__setInterface(false)');
    await page.press('Тюнер');
    await page.press('Почати настроювання');
    await page.sees('Гітару чує мікрофон');
    assert.ok(!(await page.text('body')).includes('Навушники вдягнено?'), 'свистіти нічому, питати нема про що');
    await page.run('__ring(110)');
    await page.sees('Рівно. Ця струна настроєна.');
    assert.ok((await page.run('__loudness()')) < 0.0005);
    // Вийшли з тюнера — тепер питання потрібне, і до відповіді тиша.
    await page.press('Звук');
    await page.sees('Навушники вдягнено?');
    await page.run('__ring(110)');
    await sleep(500);
    assert.ok((await page.run('__loudness()')) < 0.0005, 'до відповіді тиша');
    await page.press('Так, навушники на мені');
    await page.run('__ring(110)');
    await page.until('__loudness() > 0.02');
  },

  async 'нові ефекти: кожен звучить у справжній апці'(page) {
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    const levels = [];
    for (const name of ['Космос', 'Хонкі-тонк', 'Рокабілі', 'Прибулець', 'Орган', 'Задом наперед', 'Стара платівка']) {
      await page.press(name);
      await page.until(`document.querySelector('h1').innerText === ${JSON.stringify(name)}`);
      await sleep(250);
      await page.run('__strum()');
      await page.until('__loudness() > 0.02', 3000);
      levels.push(name);
    }
    // Вимкнули гітару — довгий хвіст «Космосу» стихає, а не гуде далі.
    await page.press('Космос');
    await page.run('__strum()');
    await sleep(800);
    await page.press('Вимкнути гітару');
    await page.until('__loudness() < 0.002', 9000);
    return `${levels.length} звуків`;
  },

  async 'обрізати лінію: чути лише залишене, цілу можна повернути'(page) {
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    await page.press('Панк');
    await page.press('Трек');
    await page.choose('Ритм', 'Лише лік'); // темп 100, доля 0,6 с, такт 2,4 с
    await takeLine(page, 3.6, () => page.until('window.__roll').then(() => page.run(`for (let k = 0; k < 6; k++) __pluck(__roll.frame / __ctx.sampleRate + k * 0.6 + 0.01)`)));
    await page.press('Барабани в треку');
    const mix = async () => {
      const old = await readdir(page.folder);
      await page.press('Звести в один файл');
      await page.sees('Готово:');
      return readWav(path.join(page.folder, (await readdir(page.folder)).find((n) => n.endsWith('.wav') && !old.includes(n))));
    };
    await page.press('Обрізати лінію «Панк»');
    await page.sees('Тягни краї хвилі');
    const bars = Number(await page.run(`document.querySelector('.timeline').style.getPropertyValue('--bars')`));
    assert.ok(bars > 0, 'лінійка тактів');
    // Майже до третьої долі: має прилипнути рівно до неї (мить до «раз» у файлі — 0,25 с).
    await page.dragEdge('from', (1.2 + 0.015) / (bars * 2.4));
    const from = await grip(page, 'from');
    const lead = from - 1.2;
    assert.ok(lead > 0.02 && lead < 0.5, `початок на ${from}`);
    await page.dragEdge('to', (3 - 0.015) / (bars * 2.4));
    assert.ok(Math.abs((await grip(page, 'to')) - from - 1.8) < 0.011, 'лишилося рівно три долі');
    await page.press('Готово');
    const cut = await mix();
    const hits = hitsOf(cut.left, cut.rate);
    assert.equal(hits.length, 3, `ударів: ${hits.map((s) => s.toFixed(2))}`);
    assert.ok(hits.every((s, k) => Math.abs(s - 1.2 - k * 0.6) < 0.06), `на своїх місцях: ${hits.map((s) => s.toFixed(2))}`);
    assert.ok(Math.abs(cut.left.length / cut.rate - 3) < 0.02, `файл кінчається на правому краю: ${(cut.left.length / cut.rate).toFixed(2)} с`);
    // Пам'ятаємо після перезапуску, стрілка рухає по 10 мс, цілу повертаємо однією кнопкою.
    await page.send('Page.reload');
    await page.until(`document.querySelector('.tab')`);
    await page.press('Трек');
    await page.until(`document.querySelector('.lane:not(.is-live) .cut') && !document.querySelector('.cut').disabled`);
    await page.press('Обрізати лінію «Панк»');
    assert.ok(Math.abs((await grip(page, 'from')) - from) < 0.011);
    await page.run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`);
    assert.ok(Math.abs((await grip(page, 'from')) - from - 0.01) < 0.006, 'стрілка');
    await page.press('Повернути цілу');
    assert.equal(await grip(page, 'from'), 0);
    await page.run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await page.press('Готово').catch(() => {});
    const whole = await mix();
    assert.equal(hitsOf(whole.left, whole.rate).length, 6, 'ціла знову звучить уся');
    return `удари на ${hits.map((s) => s.toFixed(2)).join(', ')} с`;
  },

  async 'обрізати зациклену лінію: коло підлаштовується й грає далі'(page) {
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    await page.press('Панк');
    await page.press('Трек');
    await page.choose('Ритм', 'Панк'); // темп 176, такт 1,36 с
    await takeLine(page, 4.1, () => page.run(`__strum('power')`).then(() => sleep(1300)).then(() => page.run(`__strum('power')`)));
    await page.press('Зациклити лінію «Панк»');
    const turn = `document.querySelector('.lane-loop select').value`;
    assert.equal(await page.run(turn), '3');
    await page.press('Барабани в треку');
    await page.press('Слухати трек');
    await sleep(800);
    await page.press('Обрізати лінію «Панк»');
    const bars = Number(await page.run(`document.querySelector('.timeline').style.getPropertyValue('--bars')`));
    await page.dragEdge('from', 1 / bars); // без першого такту
    await page.press('Готово');
    assert.equal(await page.run(turn), '2', 'коло коротшає на такт');
    await sleep(5000);
    assert.ok((await page.run('__loudness()')) > 0.02, 'коло грає далі');
    await page.press('Зупинити трек');
  },

  async 'обрізати запис: окремий файл, цілий лишається'(page) {
    await page.press('Послухати приклад');
    await page.press('Записати');
    await page.sees('Зупинити запис');
    await sleep(2500);
    await page.press('Зупинити запис');
    await page.sees('Збережено.');
    await page.press('Послухати й забрати файл');
    const [whole] = await recorded(page);
    const seconds = whole.left.length / whole.rate;
    assert.ok(seconds > 2.4, `записано ${seconds.toFixed(2)} с`);
    await page.press('Обрізати «Кришталь»');
    await page.sees('Збережеться окремий файл');
    assert.ok(await page.run(`[...document.querySelectorAll('button')].find((b) => b.innerText === 'Зберегти обрізане').disabled`), 'поки не різали, зберігати нічого');
    await page.dragEdge('from', 0.25);
    await page.dragEdge('to', 0.75);
    const [from, to] = [await grip(page, 'from'), await grip(page, 'to')];
    assert.ok(Math.abs(from - seconds * 0.25) < 0.03 && Math.abs(to - seconds * 0.75) < 0.03, `${from}…${to} із ${seconds}`);
    // Послухати: грає саме обране й само зупиняється.
    await page.press('Послухати, що лишиться');
    await page.until(`!document.querySelector('.cutter-head').hidden && Number(document.querySelector('.cutter-head').style.getPropertyValue('--at')) > 0.4`);
    await page.sees('Послухати, що лишиться', 4000);
    await page.press('Зберегти обрізане');
    await page.until(`document.querySelectorAll('.recording').length === 2`);
    await page.sees('обрізано');
    const names = (await readdir(page.folder)).filter((n) => n.endsWith('.wav'));
    const cut = await readWav(path.join(page.folder, names.find((n) => n.includes('обрізано'))));
    const still = await readWav(path.join(page.folder, names.find((n) => !n.includes('обрізано'))));
    assert.equal(still.left.length, whole.left.length, 'цілий запис не змінився');
    assert.ok(Math.abs(cut.left.length / cut.rate - (to - from)) < 0.011);
    const at = Math.round(from * whole.rate);
    let best = Infinity;
    for (let shift = -300; shift <= 300 && best > 1e-7; shift++) best = Math.min(best, rms(cut.left.subarray(9600, 19200).map((v, i) => v - whole.left[at + shift + 9600 + i])));
    assert.ok(best < 1e-6, 'звук той самий семпл у семпл');
    return `${seconds.toFixed(2)} с → ${(to - from).toFixed(2)} с`;
  },

  async 'гітара з кабелю звучить одразу, без запитань'(page) {
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    const { audio } = await page.run('window.__constraints');
    assert.equal(audio.deviceId.exact, 'usb-in', 'апка має знайти інтерфейс');
    for (const key of ['echoCancellation', 'noiseSuppression', 'autoGainControl']) assert.equal(audio[key], false, key);
    assert.ok((await page.run('__loudness()')) < 0.002, 'до гри має бути тихо');
    await page.run('__strum()');
    await page.until('__loudness() > 0.02');
    await page.press('Вимкнути гітару');
    await page.run('__strum()');
    await sleep(2500);
    assert.ok((await page.run('__loudness()')) < 0.001, 'вимкнена гітара має мовчати');
  },

  async 'мікрофон і динаміки: спершу питання, до відповіді тиша'(page) {
    await page.run('__setInterface(false)');
    await page.press('Увімкнути гітару');
    await page.sees('Навушники вдягнено?');
    await page.run('__strum()');
    await sleep(500);
    assert.ok((await page.run('__loudness()')) < 0.0005, 'поки не відповіли, має бути тиша');
    await page.press('Так, навушники на мені');
    await page.run('__strum()');
    await page.until('__loudness() > 0.02');
    // Висмикнули навушники — тиша; наступного разу для тих самих динаміків пам'ятаємо відповідь лише для цієї пари.
    await page.press('Вимкнути гітару');
    await page.run(`__plug('External Headphones (Built-in)')`);
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    await page.run(`__plug('Studio Display Speakers')`);
    await page.sees('Щоб не засвистіло, гітару вимкнено');
    await page.run('__strum()').catch(() => {});
    await sleep(400);
    assert.ok((await page.run('__loudness()')) < 0.002);
  },

  async 'свист: апка сама замовкає й пояснює'(page) {
    await page.run(`__setInterface(false); __plug('External Headphones (Built-in)')`);
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    await page.run('__howl()');
    await page.sees('Почувся свист', 4000);
    await sleep(1500);
    assert.ok((await page.run('__loudness()')) < 0.002, 'після свисту має бути тиша');
    await page.sees('Увімкнути гітару');
  },

  async 'запис: у файлі оброблена гітара, а не гола'(page) {
    await page.press('Увімкнути гітару');
    await page.press('Сучасний метал');
    await sleep(300);
    await page.press('Записати');
    await page.sees('Зупинити запис');
    await page.run(`__strum('metal')`);
    await sleep(3200);
    await page.press('Зупинити запис');
    await page.sees('Збережено.');
    const [wav] = await recorded(page);
    const seconds = wav.left.length / wav.rate;
    assert.ok(seconds > 3 && seconds < 5, `${seconds.toFixed(2)} с`);
    assert.ok(peak(wav.left) > 0.1 && peak(wav.left) <= 0.8901);
    // Файл має звучати, як ланцюжок у тестах, і не бути схожим на голу гітару.
    const from = wav.left.findIndex((v) => Math.abs(v) > 0.02);
    const got = colour(wav.left.subarray(from), wav.rate);
    const dry = renderRiff('metal', wav.rate);
    const [wet] = play(presetOf('tight').params, dry, { rate: wav.rate });
    const start = (x) => x.subarray(x.findIndex((v) => Math.abs(v) > 0.02));
    const apart = (a, b) => { const d = a.map((v, i) => v - b[i]); const mean = d.reduce((s, v) => s + v, 0) / d.length; return Math.sqrt(d.reduce((s, v) => s + (v - mean) ** 2, 0) / d.length); };
    const [near, far] = [apart(got, colour(start(wet), wav.rate)), apart(got, colour(start(dry), wav.rate))];
    assert.ok(near < 1.5 && far > near * 3, `до обробленого ${near.toFixed(2)} дБ, до голого ${far.toFixed(2)} дБ`);
    return `${seconds.toFixed(1)} с, відстань до обробленого ${near.toFixed(2)} дБ, до голої гітари ${far.toFixed(2)} дБ`;
  },

  async 'запис: без пропусків, гучність навушників не впливає'(page) {
    await page.press('Панк'); // без зали й хоруса: вони самі роблять кожен прохід трохи іншим
    await page.press('Послухати приклад');
    await page.press('Записати');
    await sleep(6500);
    await page.slide('Гучність у навушниках', 0);
    await sleep(300);
    assert.ok((await page.run('__loudness()')) < 0.001, 'у навушниках тихо');
    await sleep(6200);
    await page.press('Зупинити запис');
    await page.sees('Збережено.');
    const [{ left, right, rate }] = await recorded(page);
    // Приклад грає по колу: другий прохід має збігтися з першим семпл у семпл.
    assert.ok(left.length > 12.6 * rate, `${(left.length / rate).toFixed(1)} с`);
    const loop = renderRiff('power', rate).length + Math.round(0.8 * rate);
    const [a, b] = [left.subarray(rate / 2, rate / 2 + 5 * rate), left.subarray(rate / 2 + loop, rate / 2 + loop + 5 * rate)];
    const difference = rms(a.map((v, i) => v - b[i])) / rms(a);
    assert.ok(difference < 0.001, `проходи різняться на ${(difference * 100).toFixed(2)} %`);
    assert.ok(Math.abs(loudness(left, right) + 19) < 2.5, `гучність запису ${loudness(left, right).toFixed(1)}`);
    return `різниця між проходами ${(difference * 100).toFixed(3)} %`;
  },

  async 'трек: гітара лягає рівно в такт, хоч навушники запізнюються'(page) {
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    // Навушники віддають звук через 150 мс: рівно на стільки пізніше гратиме й гітарист.
    await page.run(`Object.defineProperty(__ctx, 'outputLatency', { value: 0.15 })`);
    await page.press('Панк');
    await page.press('Трек');
    await page.choose('Ритм', 'Лише лік'); // темп 100, доля 0,6 с
    await takeLine(page, 3.6, () => page.until('window.__roll').then(() => page.run(`for (let k = 0; k < 6; k++) __pluck(__roll.frame / __ctx.sampleRate + k * 0.6 + 0.15 + __ctx.baseLatency + 0.005)`)));
    await page.press('Барабани в треку'); // звести саму гітару
    await page.press('Звести в один файл');
    await page.sees('Готово:');
    const [{ left, rate }] = await recorded(page);
    const top = peak(left);
    const starts = [];
    for (let i = 0; i < left.length; i++) if (Math.abs(left[i]) > top * 0.3 && i - (starts.at(-1) ?? -rate) > 0.4 * rate) starts.push(i);
    const late = starts.map((at, k) => (at / rate - k * 0.6) * 1000);
    assert.equal(starts.length, 6, `ударів: ${starts.length}`);
    // Кілька десятків мілісекунд додає сам підставний вхід.
    assert.ok(late.every((ms) => ms > -5 && ms < 45), late.map((ms) => ms.toFixed(1)).join(', '));
    return `відхилення ${Math.min(...late).toFixed(0)}…${Math.max(...late).toFixed(0)} мс`;
  },

  async 'трек: зациклити, записати поверх, звести, пам’ятати'(page) {
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    await page.press('Панк');
    await page.press('Трек');
    await page.choose('Ритм', 'Панк'); // темп 176, такт 1,36 с
    const lanes = `document.querySelectorAll('.lane:not(.is-live)').length`;
    await takeLine(page, 2.6, () => page.run(`__strum('power')`).then(() => sleep(1300)).then(() => page.run(`__strum('power')`)));
    await page.press('Зациклити лінію «Панк»');
    assert.equal(await page.run(`document.querySelector('.lane-loop select').value`), '2', 'коло — два такти');
    await page.press('Барабани в треку');
    // Поверх пишемо тишу: перша лінія має звучати, але в другу не потрапити.
    await sleep(3000);
    await takeLine(page, 4.5, async () => {
      await page.sees('Грай!', 9000);
      await sleep(3300); // друге коло
      assert.ok((await page.run('__loudness()')) > 0.02, 'зациклена лінія звучить під час запису');
    });
    await page.sees('У новій лінії тиша');
    await page.press('Викинути лінію «Панк 2»');
    await page.until(`${lanes} === 1`);
    await page.press('Слухати трек');
    await sleep(6500);
    assert.ok((await page.run('__loudness()')) > 0.02, 'сама зациклена лінія грає без кінця');
    await page.press('Зупинити трек');
    await page.choose('Де закінчити', 'Після 8-го такту');
    await page.press('Барабани в треку');
    await page.press('Звести в один файл');
    await page.sees('Готово:');
    const [{ left, right, rate }] = await recorded(page);
    const bar = 240 / 176;
    assert.ok(Math.abs(left.length / rate - (8 * bar + 2.4)) < 0.01, `${(left.length / rate).toFixed(2)} с`);
    assert.ok(peak(left) <= 0.8901 && peak(left) > 0.3 && loudness(left, right) > -24);
    // Після перезапуску лінія на місці й далі зациклена, а викинутої немає.
    await page.send('Page.reload');
    await page.until(`document.querySelector('.tab')`);
    await page.press('Трек');
    await page.until(`${lanes} === 1 && document.querySelector('.loop').getAttribute('aria-pressed') === 'true'`);
    await page.until(`[...document.querySelectorAll('.lane-note')].every((n) => n.textContent === '')`);
    assert.match(await page.opened(), /кошик .*Панк .*\.wav/);
    await page.press('Викинути трек');
    await page.press('Так, викинути');
    await page.sees('Ліній ще немає');
  },

  async 'зациклити з лічбою: грає стільки разів і замовкає, лічбу міняють на ходу'(page) {
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    await page.press('Панк');
    await page.press('Трек');
    await page.choose('Ритм', 'Панк'); // темп 176, такт 1,36 с
    const bar = 240 / 176;
    const strum = () => page.run(`__strum('power')`).then(() => sleep(1300)).then(() => page.run(`__strum('power')`));
    for (const title of ['Панк', 'Панк 2']) {
      await takeLine(page, 2.6, strum);
      await page.press(`Зациклити лінію «${title}»`);
      await page.sees('Коли зупиню');
    }
    await page.press('Барабани в треку');
    await page.choose('Скільки разів зіграти: «Панк 2»', '2 рази');
    await page.sees('З найдовшою лінією');
    await page.slide('Гучність лінії «Панк 2»', 0); // чути лише першу, без кінця
    await sleep(1500); // гітара дозвучала
    await page.press('Слухати трек');
    await sleep(3000);
    await page.choose('Скільки разів зіграти: «Панк 2»', '3 рази');
    await sleep(3500);
    assert.ok((await page.run('__loudness()')) > 0.02, 'трек подовжився, тож перша лінія не замовкає на старому місці');
    await page.sees('Слухати трек', 4000);
    await sleep(300);
    assert.ok((await page.run('__loudness()')) < 0.002, 'після третього разу тиша');
    // Лише коло з лічбою: файл рівно на стільки разів.
    await page.press('Викинути лінію «Панк 2»');
    await page.choose('Скільки разів зіграти: «Панк»', '2 рази');
    await page.press('Звести в один файл');
    await page.sees('Готово:');
    const [{ left, rate }] = await recorded(page);
    assert.ok(Math.abs(left.length / rate - (4 * bar - 0.03)) < 0.01, `${(left.length / rate).toFixed(2)} с`);
    assert.ok(rms(left, Math.round(3.2 * bar * rate), Math.round(3.6 * bar * rate)) > 0.01, 'другий раз звучить');
    // Коли писати з місця, де коло вже відіграло, його не чути.
    await page.choose('З якого такту', 'З такту 5');
    await takeLine(page, 1.2, async () => {
      await page.sees('Грай!', 9000);
      await sleep(700);
      assert.ok((await page.run('__loudness()')) < 0.002, 'коло відіграло своє');
    });
  },

  async 'барабани: звичайний запис бере й їх, темп і малюнок міняються на ходу'(page) {
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    await page.press('Барабани');
    await page.until('__loudness() > 0.02');
    await page.press('Записати');
    await page.sees('Записую гітару разом із барабанами');
    await sleep(1200);
    await page.press('Трек');
    await page.press('Швидше');
    await page.press('Усі барабани');
    await page.press('Плеск, доля 1');
    await page.press('Електронні');
    await sleep(1200);
    await page.press('Зупинити запис');
    await page.until(`!document.querySelector('.record.is-on')`);
    const [{ left, right }] = await recorded(page);
    assert.ok(loudness(left, right) > -30, 'у файлі чути барабани');
    await page.sees('Повернути як було');
    await page.press('Барабани');
    await sleep(700);
    assert.ok((await page.run('__loudness()')) < 0.002, 'барабани вимкнено');
  },

  async 'записи: слухати, показати файл, пам’ятати після перезапуску'(page) {
    await page.press('Записи');
    await page.sees('Тут ще порожньо');
    await page.press('Звук');
    await page.press('Послухати приклад');
    await page.press('Записати');
    await sleep(1500);
    await page.press('Зупинити запис');
    await page.sees('Збережено.');
    await page.press('Послухати й забрати файл');
    await page.sees('Кришталь');
    await page.press('Показати у Finder');
    await sleep(200);
    assert.match(await page.opened(), /файл .*Кришталь .*\.wav/);
    await page.run(`document.querySelector('.recording .round').click()`);
    await page.until(`document.querySelector('.recording.is-playing') && Number(getComputedStyle(document.querySelector('.progress')).getPropertyValue('--at')) > 0.2`);
    await page.until(`!document.querySelector('.recording.is-playing')`, 5000);
  },

  async 'вихід посеред запису: файл цілий, програма завершується'(page) {
    await page.press('Послухати приклад');
    await page.press('Записати');
    await sleep(1500);
    assert.ok((await page.quit()) < 3000, 'програма має завершитися сама');
    const [{ left }] = await recorded(page);
    assert.ok(left.length > 40000 && peak(left) > 0.05);
  },

  async 'диск не дає писати: апка каже про це'(page) {
    await writeFile(page.folder, 'тут файл, а не папка');
    await page.press('Послухати приклад');
    await page.press('Записати');
    await page.sees('Не вдалося почати запис');
    await page.sees('Записати');
  },

  async 'копія для програми запису йде у віртуальний кабель'(page) {
    await page.press('Підключення');
    await page.sees('Сайт BlackHole');
    await page.press('Сайт BlackHole');
    await page.run('__setCable(true)');
    await page.until(`document.querySelector('select[aria-label="Копія для програми запису"]').offsetParent !== null`);
    await page.run(`(() => { const s = document.querySelector('select[aria-label="Копія для програми запису"]'); s.value = 'hole'; s.dispatchEvent(new Event('change')); })()`);
    await page.sees('Звук іде і в навушники, і в «BlackHole 2ch (Virtual)»');
    assert.deepEqual(await page.run('__sinks'), ['hole']);
    await page.press('Увімкнути гітару');
    await page.slide('Гучність у навушниках', 0);
    await sleep(300);
    await page.run('__strum()');
    await page.until('__loudness(__copyCtx) > 0.02');
    assert.ok((await page.run('__loudness()')) < 0.001, 'копія не залежить від гучності в навушниках');
    assert.match(await page.opened(), /сайт https:\/\/existential\.audio\/blackhole/);
    await page.run('__setCable(false)');
    await page.sees('Сайт BlackHole');
  },

  async 'власний звук: зберегти, змінити, прибрати, пам’ятати після перезапуску'(page) {
    await page.press('Техаський блюз');
    await page.slide('Верхи', 80, '.amp');
    await page.sees('Повернути як було');
    await page.press('Зберегти як свій');
    await page.run(`document.querySelector('.naming input').value = 'Мій блюз'`);
    await page.press('Зберегти');
    await page.until(`document.querySelector('h1').innerText === 'Мій блюз'`);
    await page.run('__reload("")');
    await sleep(900);
    await page.until(`document.querySelector('h1')?.innerText === 'Мій блюз'`);
    assert.equal(await page.run(`document.querySelector('.amp input[aria-label="Верхи"]').value`), '80');
    await page.press('Прибрати звук «Мій блюз»');
    await page.until(`document.querySelector('h1').innerText === 'Кришталь'`);
    assert.ok(!(await page.text('.sounds')).includes('Мої звуки'));
  },

  async 'доступу немає, кабель висмикнули: зрозумілі слова'(page) {
    await page.run(`window.__refuse = 'NotAllowedError'`);
    await page.press('Увімкнути гітару');
    await page.sees('Система не дала доступу');
    await page.sees('Відкрити налаштування');
    await page.run(`window.__refuse = null`);
    await page.press('Увімкнути гітару');
    await page.sees('Вимкнути гітару');
    await page.run(`__stream.getTracks()[0].dispatchEvent(new Event('ended'))`);
    await page.sees('відключився. Перевір кабель');
  },

  async 'рівень входу підлаштовується під гру'(page) {
    await page.press('Підключення');
    await page.press('Підлаштувати рівень');
    await page.sees('Слухаю п’ять секунд');
    await page.run(`__strum('chords', 0.1)`); // тиха гітара: пік 0,05
    await page.sees('Готово: рівень виставлено', 7000);
    await page.sees('+20 дБ');
    await page.press('Навушники ввімкнено в «USB AUDIO CODEC»');
    await page.until(`document.querySelector('select[aria-label="Де чути гітару"]').value === 'usb-out' && __ctx.sinkId === 'usb-out'`);
  },
};

/** Один сценарій у цьому процесі. */
async function runScene(name) {
  const page = await launch();
  try {
    const note = await SCENES[name](page);
    if (page.problems.length) throw new Error(`Помилки в консолі: ${page.problems.join(' | ')}`);
    console.log(`✔ ${name}${note ? ` (${note})` : ''}`);
  } catch (err) {
    console.log(`✖ ${name}\n   ${err.message.replaceAll('\n', '\n   ')}`);
    process.exitCode = 1;
  } finally {
    await page.close();
  }
}

const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : '');
if (option('--scene')) await runScene(option('--scene'));
else {
  // Кожен сценарій — окремий процес: важкі обчислення одного не збивають часу іншому.
  const queue = Object.keys(SCENES).filter((name) => name.includes(option('--only')));
  const worker = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const child = spawn(process.execPath, [import.meta.filename, '--scene', name], { stdio: 'inherit' });
      if (await new Promise((done) => child.once('exit', done))) process.exitCode = 1;
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}
