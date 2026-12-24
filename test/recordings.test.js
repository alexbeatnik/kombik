import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileName, Recordings } from '../electron/recordings.js';
import { duration, HEADER } from '../electron/wav.js';
import { renderRiff } from '../app/src/demo.js';
import { presetOf } from '../app/src/presets.js';
import { play, RATE, rms, sine } from '../test-support/sound.js';

const inFolder = async (work) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'kombik-test-'));
  try {
    await work(path.join(folder, 'Комбік'), folder);
  } finally {
    await rm(folder, { recursive: true });
  }
};
const stereo = (l, r) => Float32Array.from({ length: l.length * 2 }, (_, i) => (i % 2 ? r : l)[i >> 1]);
/** 24-бітні семпли файлу назад у −1…1, канал c. */
const read = (b, c) => Float32Array.from({ length: (b.length - HEADER) / 6 }, (_, i) => b.readIntLE(HEADER + i * 6 + c * 3, 3) / 8388607);

test('запис: у файлі саме той оброблений звук, ліво й право на місці', () =>
  inFolder(async (folder) => {
    const [l, r] = play(presetOf('dream').params, renderRiff('arpeggio', RATE));
    const list = new Recordings(folder);
    const name = await list.start('Мрія', RATE);
    const all = stereo(l, r);
    for (let i = 0; i < all.length; i += 8192) list.add(all.slice(i, i + 8192)); // шматки йдуть, не чекаючи одне одного
    const done = await list.stop();
    assert.equal(done.name, name);
    assert.ok(Math.abs(done.seconds - l.length / RATE) < 1e-6);
    const bytes = await readFile(path.join(folder, name));
    const [left, right] = [read(bytes, 0), read(bytes, 1)];
    assert.equal(left.length, l.length);
    assert.ok(rms(left.map((v, i) => v - l[i])) < 1e-6 && rms(right.map((v, i) => v - r[i])) < 1e-6);
    assert.deepEqual((await list.list()).map((x) => x.name), [name]);
  }));

test('запис обірвався: те, що встигло записатися, відкривається', () =>
  inFolder(async (folder, parent) => {
    const list = new Recordings(folder);
    const name = await list.start('Рок', RATE);
    await list.add(stereo(sine(220, 10), sine(220, 10)));
    const broken = path.join(parent, 'broken.wav');
    await copyFile(path.join(folder, name), broken); // так файл лежав би на диску, якби все вимкнулося
    assert.ok((await duration(broken)) > 9);
    await list.stop();
  }));

test('назви файлів: без заборонених знаків, у межах своєї папки', () => {
  const date = new Date(2026, 11, 24, 9, 5, 7);
  assert.equal(fileName('Мій: рок/метал?', date), 'Мій рок метал 2026-12-24 09-05-07.wav');
  for (const empty of ['../..', '...', '']) assert.equal(fileName(empty, date), 'Гітара 2026-12-24 09-05-07.wav');
  const list = new Recordings('/музика');
  assert.equal(list.locate('../a.wav'), null);
  assert.equal(list.locate('a.txt'), null);
  assert.equal(list.locate('a.wav'), path.join('/музика', 'a.wav'));
});

test('два записи за одну секунду не затирають один одного, чужі файли не заважають', () =>
  inFolder(async (folder) => {
    const list = new Recordings(folder);
    const names = [];
    for (let i = 0; i < 2; i++) {
      names.push(await list.start('Фанк', RATE));
      await list.add(stereo(sine(220, 0.1), sine(220, 0.1)));
      await list.stop();
    }
    assert.notEqual(names[0], names[1]);
    await writeFile(path.join(folder, 'нотатки.txt'), 'не чіпати');
    await writeFile(path.join(folder, 'не звук.wav'), 'не звук');
    assert.deepEqual((await list.list()).map((x) => x.name).sort(), names.sort());
    await assert.rejects(async () => (await list.start('а', RATE), await list.start('б', RATE)));
    await list.stop();
  }));
