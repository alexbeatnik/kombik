// Головний екран: готові звуки ліворуч, а праворуч шлях гітари згори вниз — педалі, підсилювач, педалі.

import { knob } from './knob.js';
import { AMP_KNOBS, AMPS, CABS, PEDALS } from './params.js';
import { GROUPS, PRESETS } from './presets.js';
import { store } from './store.js';
import { choice, h, icon } from './ui.js';

export function soundScreen(engine) {
  const base = (block) => store.sound.params[block];

  // ——— Список звуків ———
  const buttons = new Map();
  const soundButton = (s) => {
    const b = h('button', { type: 'button', class: 'sound', title: s.note, onclick: () => engine.choose(s.id) }, s.title);
    buttons.set(s.id, b);
    return b;
  };
  const mine = h('div', { class: 'group' });
  const list = h('nav', { class: 'sounds', 'aria-label': 'Звуки' }, mine, GROUPS.map((g) => h('div', { class: 'group' }, h('h2', {}, g.title), PRESETS.filter((p) => p.group === g.id).map(soundButton))));

  function updateMine() {
    for (const id of [...buttons.keys()]) if (id.startsWith('mine-')) buttons.delete(id);
    mine.hidden = !store.mine.length;
    mine.replaceChildren(
      h('h2', {}, 'Мої звуки'),
      ...store.mine.map((s) => h('div', { class: 'mine' }, soundButton(s), h('button', { type: 'button', class: 'quiet', 'aria-label': `Прибрати звук «${s.title}»`, title: 'Прибрати', onclick: () => forget(s) }, icon('close')))),
    );
  }

  // ——— Назва звуку й дії ———
  const title = h('h1', {});
  const note = h('p', { class: 'muted' });
  const demoText = h('span', {});
  const demoIcon = h('span', { class: 'slot' });
  const demo = h('button', { type: 'button', onclick: () => engine.toggleDemo() }, demoIcon, demoText);
  const back = h('button', { type: 'button', onclick: () => engine.choose(store.sound.id) }, icon('undo'), 'Повернути як було');
  const update_ = h('button', { type: 'button', onclick: () => (store.update(), refresh()) }, 'Оновити цей звук');
  const name = h('input', { type: 'text', maxlength: '40', 'aria-label': 'Назва мого звуку', placeholder: 'Назва, наприклад «Мій блюз»' });
  const form = h('form', { class: 'naming', hidden: true, onsubmit: keep }, name, h('button', { class: 'primary' }, 'Зберегти'), h('button', { type: 'button', onclick: () => ask(false) }, 'Скасувати'));
  const saveAs = h('button', { type: 'button', onclick: () => ask(true) }, icon('plus'), 'Зберегти як свій');
  const actions = h('div', { class: 'row' }, demo, back, update_, saveAs);

  function ask(open) {
    form.hidden = !open;
    actions.hidden = open;
    if (open) (name.value = store.isMine(store.sound.id) ? '' : `Мій ${store.sound.title.toLowerCase()}`), name.focus(), name.select();
    else saveAs.focus();
  }
  function keep(event) {
    event.preventDefault();
    const text = name.value.trim();
    if (!text) return name.focus();
    store.keep(text);
    ask(false);
    updateMine();
    refresh();
    buttons.get(store.sound.id).scrollIntoView({ block: 'nearest' });
  }
  function forget(sound) {
    const current = store.sound.id === sound.id;
    store.remove(sound.id);
    updateMine();
    if (current) engine.choose(store.sound.id);
    else refresh();
  }

  // ——— Педалі й підсилювач ———
  const controls = []; // { block, key, set }
  /** Пояснення, яке на час дотику до ручки змінюється на пояснення самої ручки. */
  const talker = (normal) => {
    const el = h('p', { class: 'talk' });
    let hint = null;
    const paint = () => (el.textContent = hint ?? normal());
    return { el, paint, hint: (text) => ((hint = text), paint()) };
  };
  const knobsOf = (block, knobs, talk) =>
    knobs.map((k) => {
      const control = knob(k, { onturn: (v) => engine.turn(block, { [k.key]: v }), onhint: talk.hint, home: () => base(block)[k.key] });
      controls.push({ block, key: k.key, set: control.set });
      return control.element;
    });

  function pedal(p) {
    const type = () => p.types?.find((t) => t.id === store.params[p.id].type);
    const talk = talker(() => (type() ? `${type().note}. ${p.note}` : p.note));
    const power = h('input', { type: 'checkbox', role: 'switch', 'aria-label': p.title, onchange: () => engine.turn(p.id, { on: power.checked }) });
    const types = p.types && choice(`${p.title}: який`, p.types, (id) => engine.turn(p.id, { type: id }));
    const element = h(
      'section',
      { class: 'pedal', 'data-pedal': p.id },
      h('label', { class: 'pedal-head' }, h('span', { class: 'lamp' }), h('h3', {}, p.title), power, h('span', { class: 'foot', 'aria-hidden': 'true' })),
      types?.element,
      h('div', { class: 'controls' }, knobsOf(p.id, p.knobs, talk)),
      talk.el,
    );
    return {
      element,
      refresh() {
        const now = store.params[p.id];
        power.checked = now.on;
        element.classList.toggle('is-off', !now.on);
        if (types) (types.set(now.type), (element.dataset.type = now.type));
        talk.paint();
      },
    };
  }

  const pedals = PEDALS.map(pedal);
  const row = (before) => h('div', { class: `pedals ${before ? 'before' : 'after'}` }, pedals.filter((_, i) => PEDALS[i].before === before).map((p) => p.element));

  const ampTalk = talker(() => AMPS.find((a) => a.id === store.params.amp.model).note);
  const models = choice('Підсилювач', AMPS, (model) => engine.turn('amp', { model }));
  const cabs = choice('Динамік', CABS, (type) => engine.turn('cab', { type }));
  const head = h(
    'section',
    { class: 'amp', 'aria-label': 'Підсилювач' },
    h('div', { class: 'plate' }, h('div', { class: 'plate-top' }, h('div', {}, h('h3', {}, 'Підсилювач'), ampTalk.el), models.element), h('div', { class: 'controls' }, knobsOf('amp', AMP_KNOBS, ampTalk))),
    h('div', { class: 'grille' }, h('h3', {}, 'Динамік'), cabs.element),
  );

  function refresh() {
    const { sound, params, changed } = store;
    const own = store.isMine(sound.id);
    title.textContent = sound.title;
    note.textContent = own ? 'Твій власний звук.' : sound.note;
    buttons.forEach((b, id) => b.setAttribute('aria-pressed', String(id === sound.id)));
    back.hidden = !changed;
    update_.hidden = !(own && changed);
    demoText.textContent = engine.demo ? 'Зупинити приклад' : 'Послухати приклад';
    demoIcon.replaceChildren(icon(engine.demo ? 'stop' : 'play'));
    for (const c of controls) c.set(params[c.block][c.key]);
    pedals.forEach((p) => p.refresh());
    models.set(params.amp.model);
    cabs.set(params.cab.type);
    head.dataset.model = params.amp.model;
    ampTalk.paint();
  }

  updateMine();
  refresh();
  engine.addEventListener('change', refresh);
  const element = h('div', { class: 'sound-screen' }, list, h('div', { class: 'stage' }, h('div', { class: 'title-row' }, h('div', {}, title, note), actions, form), row(true), head, row(false)));
  return { element, destroy: () => engine.removeEventListener('change', refresh) };
}
