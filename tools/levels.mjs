// Вирівнює гучність готових звуків: грає кожним його приклад і всі решта, міряє гучність на слух і пише поправки.
// node tools/levels.mjs
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { renderRiff } from '../app/src/demo.js';
import { LEVELS } from '../app/src/preset-levels.js';
import { PRESETS } from '../app/src/presets.js';
import { db, loudness, peak, play, RATE } from '../test-support/sound.js';

const GOAL = -19;
const levels = {};
for (const p of PRESETS) {
  const [l, r] = play({ ...p.params, trim: 0 }, renderRiff(p.riff, RATE));
  const now = loudness(l, r);
  levels[p.id] = Math.round((GOAL - now) * 10) / 10;
  console.log(p.id.padEnd(12), now.toFixed(1).padStart(6), 'пік', db(Math.max(peak(l), peak(r))).toFixed(1).padStart(6), 'поправка', levels[p.id], `(було ${LEVELS[p.id] ?? '—'})`);
}
const rows = Object.entries(levels).map(([id, v]) => `  ${id}: ${v},`).join('\n');
writeFileSync(path.join(import.meta.dirname, '../app/src/preset-levels.js'), `// Вирівнювання гучності готових звуків, дБ. Файл пише tools/levels.mjs.\nexport const LEVELS = {\n${rows}\n};\n`);
