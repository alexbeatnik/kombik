// Перевірки інтерфейсу manul'ом. Запускає справжню апку з підставною гітарою й тестовою панеллю,
// під'єднує до неї manul через DevTools і проганяє .hunt-файли з tests/.
//   npm run ui                      усі перевірки, у двох вікнах одночасно
//   npm run ui -- tests/track.hunt  одна
//   npm run ui -- --open            лише відкрити апку для manul map / run-step, Ctrl+C — закрити
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { launch } from '../e2e/app.mjs';

const here = import.meta.dirname;
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--') && a !== '--open');
const named = args.filter((a) => !a.startsWith('--'));
const port = Number(process.env.KOMBIK_CDP_PORT ?? 9433);

if (args.includes('--open')) {
  const page = await launch({ panel: true, port, show: true });
  console.log(`Апка відкрита для manul: --cdp ${page.base}`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => (await page.close(), process.exit(0)));
} else {
  const files = named.length ? named : readdirSync(`${here}/tests`).filter((f) => f.endsWith('.hunt')).map((f) => `tests/${f}`);
  /** Перевірки однієї групи ділять вікно: кожна сама скидає збережене. */
  const run = async (group, at) => {
    if (!group.length) return true;
    const page = await launch({ panel: true, port: at });
    const manul = spawn('manul', ['run', ...group, '--cdp', page.base, '--isolate=false', ...flags], { cwd: here, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    for (const out of [manul.stdout, manul.stderr]) out.on('data', (d) => (log += d));
    const code = await new Promise((resolve) => manul.on('exit', resolve));
    if (page.problems.length) log += `Помилки в консолі апки:\n${page.problems.join('\n')}\n`;
    process.stdout.write(log);
    await page.close();
    return code === 0 && !page.problems.length;
  };
  const results = await Promise.all([0, 1].map((k) => run(files.filter((_, i) => i % 2 === k), port + k)));
  process.exit(results.every(Boolean) ? 0 : 1);
}
