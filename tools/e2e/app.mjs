// Керує апкою через DevTools-протокол і підставляє синтетичну гітару замість справжнього входу.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import electron from 'electron';

const here = import.meta.dirname;

const FAKE_GUITAR = `(() => {
  const Real = window.AudioContext;
  window.__sinks = [];
  window.AudioContext = class extends Real {
    constructor({ sinkId, ...o } = {}) { super(o); if (sinkId) { this.__copy = true; window.__sinks.push(sinkId); window.__copyCtx = this; } else window.__ctx = this; }
    async setSinkId(id) { Object.defineProperty(this, 'sinkId', { value: id, configurable: true }); }
  };
  HTMLMediaElement.prototype.setSinkId = async function (id) { window.__playerSink = id; };
  // Вухо: те саме, що йде в навушники й у копію.
  const connect = AudioNode.prototype.connect;
  const listen = (ctx) => (ctx.__ear ??= new AnalyserNode(ctx, { fftSize: 8192 }));
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to === to.context?.destination) connect.call(this, listen(this.context), ...rest);
    return connect.call(this, to, ...rest);
  };
  window.__loudness = (ctx = window.__ctx) => { if (!ctx?.__ear) return 0; const x = new Float32Array(8192); ctx.__ear.getFloatTimeDomainData(x); return Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length); };

  // Коли саме почнеться музика: семпл із повідомлення для драм-машини.
  const post = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (message, ...rest) {
    if (message?.type === 'roll') window.__roll = message.value;
    return post.call(this, message, ...rest);
  };

  const changed = () => navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  window.__system = 'MacBook Air Speakers (Built-in)';
  window.__interface = true;
  window.__cable = false;
  window.__plug = (label) => { window.__system = label; changed(); };
  window.__setInterface = (on) => { window.__interface = on; changed(); };
  window.__setCable = (on) => { window.__cable = on; changed(); };
  navigator.mediaDevices.enumerateDevices = async () => [
    { kind: 'audioinput', deviceId: 'default', label: 'Default - MacBook Air Microphone (Built-in)', groupId: 'mac' },
    { kind: 'audioinput', deviceId: 'mic', label: 'MacBook Air Microphone (Built-in)', groupId: 'mac' },
    ...(window.__interface ? [{ kind: 'audioinput', deviceId: 'usb-in', label: 'USB AUDIO  CODEC (08bb:29c0)', groupId: 'usb' }] : []),
    { kind: 'audiooutput', deviceId: 'default', label: 'Default - ' + window.__system, groupId: 'mac' },
    { kind: 'audiooutput', deviceId: 'built', label: window.__system, groupId: 'mac' },
    ...(window.__interface ? [{ kind: 'audiooutput', deviceId: 'usb-out', label: 'USB AUDIO  CODEC (08bb:29c0)', groupId: 'usb' }] : []),
    ...(window.__cable ? [{ kind: 'audiooutput', deviceId: 'hole', label: 'BlackHole 2ch (Virtual)', groupId: 'hole' }] : []),
  ];
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    window.__constraints = constraints;
    if (window.__refuse) throw new DOMException('no', window.__refuse);
    const id = constraints.audio.deviceId?.exact ?? 'mic';
    const channels = id === 'usb-in' ? 2 : 1;
    const out = new MediaStreamAudioDestinationNode(__ctx, { channelCount: channels });
    window.__jacks = new ChannelMergerNode(__ctx, { numberOfInputs: 2 });
    (channels === 2 ? window.__jacks : (window.__mono = new GainNode(__ctx))).connect(out);
    window.__cableJack = channels === 2 ? { node: window.__jacks, input: 1 } : { node: window.__mono, input: 0 };
    window.__stream = out.stream;
    const [track] = out.stream.getAudioTracks();
    Object.defineProperty(track, 'label', { value: id });
    track.getSettings = () => ({ deviceId: id, latency: 0.005 });
    return out.stream;
  };
  // Гітара грає у вхід 2 (правий канал), як у M-Track Solo.
  const feed = (wave, gain = 1, at = 0) => {
    const buffer = __ctx.createBuffer(1, wave.length, __ctx.sampleRate);
    buffer.copyToChannel(wave, 0);
    const node = new AudioBufferSourceNode(__ctx, { buffer });
    node.connect(new GainNode(__ctx, { gain })).connect(__cableJack.node, 0, __cableJack.input);
    node.start(at);
    return node;
  };
  window.__pluck = (at) => feed(Float32Array.from({ length: 0.25 * __ctx.sampleRate }, (_, i) => 0.5 * Math.sin(i / 12) * Math.exp(-i / 1500)), 1, at);
  // Одна струна заданої висоти: дзвенить і згасає.
  window.__ring = (freq, seconds = 3, level = 0.15) => { window.__ringing?.stop(); window.__ringing = feed(Float32Array.from({ length: seconds * __ctx.sampleRate }, (_, i) => { const t = i / __ctx.sampleRate; return level * Math.exp(-t * 0.6) * [1, 0.7, 0.5, 0.3].reduce((s, w, k) => s + w * Math.sin(2 * Math.PI * freq * (k + 1) * t + k), 0); })); };
  window.__strum = async (riff = 'riff', gain = 1) => { const { renderRiff } = await import('/src/demo.js'); feed(renderRiff(riff, __ctx.sampleRate), gain); };
  // Свист наростає, доки не вперся в стелю, і сам не вщухає.
  window.__howl = () => feed(Float32Array.from({ length: 12 * __ctx.sampleRate }, (_, i) => Math.min(0.6, 0.02 * Math.exp((4 * i) / __ctx.sampleRate)) * Math.sin((2 * Math.PI * 1900 * i) / __ctx.sampleRate)));
})()`;

// Панель для manul: він водить апку лише тим, що бачить людина, тож гітару, навушники й «вухо» дає кнопками й текстом.
const TEST_PANEL = `// Скидання — до того, як апка прочитає збережене.
const wasReset = Boolean(sessionStorage.getItem('kombik-reset'));
if (wasReset) (sessionStorage.removeItem('kombik-reset'), localStorage.clear());
addEventListener('DOMContentLoaded', () => {
  const panel = document.createElement('aside');
  panel.setAttribute('aria-label', 'Тестова гітара');
  Object.assign(panel.style, { position: 'fixed', right: '8px', bottom: '78px', zIndex: 99, display: 'flex', flexWrap: 'wrap', maxWidth: '640px', gap: '5px', alignItems: 'center', padding: '6px', background: 'rgba(0,0,0,.8)', color: '#fff', borderRadius: '8px' });
  const add = (el) => (Object.assign(el.style, { font: '12px sans-serif', minHeight: '0', padding: '3px 6px' }), panel.append(el), el);
  const button = (text, onclick) => Object.assign(add(document.createElement('button')), { type: 'button', textContent: text, onclick });
  button('Ударити по струнах', () => __strum());
  button('Ля нижче', () => __ring(108.5));
  button('Ля рівно', () => __ring(110));
  button('Засвистіти', () => __howl());
  button('Вставити навушники', () => __plug('External Headphones (Built-in)'));
  button('Висмикнути навушники', () => __plug('MacBook Air Speakers (Built-in)'));
  button('Без інтерфейсу', () => __setInterface(false));
  button('Поставити кабель', () => __setCable(true));
  // Сама апка не дає сторінці перезавантажуватися, тож це робить запускач.
  button('Скинути все', () => { sessionStorage.setItem('kombik-reset', '1'); window.__reload(''); });
  if (wasReset) add(Object.assign(document.createElement('span'), { textContent: 'Скинуто' }));
  const out = add(document.createElement('span'));
  setInterval(() => {
    const text = window.__loudness() > 0.005 ? 'Вихід: звучить' : 'Вихід: тиша';
    if (out.textContent !== text) out.textContent = text;
  }, 100);
  document.body.append(panel);
});`;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** panel — додати панель для manul; port — сталий порт DevTools, щоб manul знав, куди під'єднатися; show — показати вікно на екрані. */
export async function launch({ panel = false, port = 0, shots = null, show = Boolean(shots) } = {}) {
  const profile = await mkdtemp(path.join(tmpdir(), 'kombik-e2e-'));
  const folder = path.join(profile, 'Записи');
  const child = spawn(electron, [`--remote-debugging-port=${port}`, path.join(here, 'main.js')], {
    env: { ...process.env, KOMBIK_E2E_PROFILE: profile, KOMBIK_RECORDINGS: folder, KOMBIK_HIDDEN: show ? '' : '1' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  // Якщо запускач упав чи його зупинили, апка не має лишатися відкритою без нього.
  const stop = () => child.kill();
  process.once('exit', stop);
  const gone = new Promise((r) => child.once('exit', r)).then(() => process.off('exit', stop));
  let log = '';
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Апка не запустилась:\n${log}`)), 20000);
    child.stderr.on('data', (d) => {
      log += d;
      const m = /DevTools listening on ws:\/\/([^/]+)/.exec(log);
      if (m) (clearTimeout(timer), resolve(`http://${m[1]}`));
    });
  });

  let target;
  for (let i = 0; i < 100 && !target; i++) {
    target = (await (await fetch(`${base}/json`)).json()).find((t) => t.url.startsWith('kombik://'));
    if (!target) await sleep(100);
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map();
  const problems = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) (waiting.get(m.id)(m), waiting.delete(m.id));
    if (m.method === 'Runtime.bindingCalled' && m.params.name === '__reload') send('Page.reload');
    if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      waiting.set(n, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });

  await Promise.all(['Page', 'Runtime', 'Log'].map((d) => send(`${d}.enable`)));
  await send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_GUITAR });
  await send('Runtime.addBinding', { name: '__reload' });
  if (panel) await send('Page.addScriptToEvaluateOnNewDocument', { source: TEST_PANEL });
  await send('Page.reload');

  const page = {
    base,
    folder,
    problems,
    send,
    async run(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async until(expression, ms = 8000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const value = await page.run(expression);
        if (value) return value;
        await sleep(40);
      }
      throw new Error(`Не дочекались: ${expression}\nНа екрані: ${(await page.text('body')).slice(0, 500)}`);
    },
    text: (selector) => page.run(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`),
    sees: (text, ms) => page.until(`document.body.innerText.includes(${JSON.stringify(text)})`, ms),
    press: (text) =>
      page.run(`(() => { const all = [...document.querySelectorAll('button, input[type=checkbox], input[type=radio]')].filter((b) => b.offsetParent && !b.closest('aside[aria-label="Тестова гітара"]')); const b = all.find((b) => b.innerText.trim() === ${JSON.stringify(text)} || b.ariaLabel === ${JSON.stringify(text)} || b.closest('label')?.innerText.trim() === ${JSON.stringify(text)}); if (!b) throw new Error('Немає кнопки: ' + ${JSON.stringify(text)} + ' серед ' + all.map((b) => b.innerText).join(' | ')); b.click(); })()`),
    /** Вибрати рядок зі списку. */
    choose: (label, option) =>
      page.run(`(() => { const s = document.querySelector('select[aria-label=${JSON.stringify(label)}]'); const o = [...s.options].find((o) => o.label === ${JSON.stringify(option)}); if (!o) throw new Error('Немає рядка ' + ${JSON.stringify(option)} + ': ' + [...s.options].map((o) => o.label)); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); })()`),
    /** Поставити повзунок чи ручку: label — підпис, block — у якій педалі. */
    slide: (label, value, within = 'body') =>
      page.run(`(() => { const i = document.querySelector(${JSON.stringify(within)}).querySelector('input[aria-label=${JSON.stringify(label)}]'); i.value = ${value}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`),
    /** Потягнути справжньою мишею край обрізання: side — from чи to, part — куди, частка ширини (0…1). */
    async dragEdge(side, part) {
      const [x, y, end] = await page.run(`(() => { const e = [...document.querySelectorAll('.grip.is-${side}')].find((g) => g.offsetParent); e.scrollIntoView({ block: 'center' }); const a = e.getBoundingClientRect(); const box = e.parentElement; const x = a.x + a.width / 2; return [x, a.y + a.height / 2, x + (${part} - Number(box.style.getPropertyValue('--${side}'))) * box.clientWidth]; })()`);
      const mouse = (type, at, buttons) => send('Input.dispatchMouseEvent', { type, x: at, y, button: 'left', buttons, clickCount: 1 });
      await mouse('mousePressed', x, 1);
      for (const step of [0.3, 0.7, 1]) await mouse('mouseMoved', x + (end - x) * step, 1);
      await mouse('mouseReleased', end, 0);
    },
    /** Знімок вікна. */
    async shot(name, dark = false) {
      if (!shots) return;
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
      await sleep(350);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(shots, `${name}.png`), Buffer.from(data, 'base64'));
    },
    /** Що апка відкрила б назовні. */
    opened: () => readFile(path.join(profile, 'opened.txt'), 'utf8').catch(() => ''),
    /** Попросити програму завершитися, як ⌘Q. Повертає, скільки мс це тривало. */
    async quit() {
      const started = Date.now();
      child.kill();
      const force = setTimeout(() => child.kill('SIGKILL'), 5000);
      await gone;
      clearTimeout(force);
      return Date.now() - started;
    },
    async close() {
      ws.close();
      await page.quit();
      await rm(profile, { recursive: true, force: true });
    },
  };
  // Підставна гітара є лише в перезавантаженій сторінці, тож старої за нову не сплутати.
  await page.until(`window.__strum && document.querySelector('.tab')`, 15000);
  return page;
}
