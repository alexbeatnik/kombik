/** Маленький конструктор DOM: h('button', { class: 'x', onclick }, 'Текст'). */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const ICONS = {
  play: 'M7 4.5v15l12.5-7.5z',
  stop: 'M6 6h12v12H6z',
  record: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
  power: 'M12 3v8M7 6.3a8 8 0 1 0 10 0',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  folder: 'M3 6h6l2 2.5h10V19H3z',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  sound: 'M4 9.5v5h4l5 4v-13l-5 4zM16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9.5v5h4l5 4v-13l-5 4zM17 9.5l5 5M22 9.5l-5 5',
  loop: 'M17 3l3.5 3.5L17 10M3.5 11V9.5a3 3 0 0 1 3-3h14M7 21l-3.5-3.5L7 14M20.5 13v1.5a3 3 0 0 1-3 3h-14',
  cut: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  drum: 'M4 9c0 1.7 3.6 3 8 3s8-1.3 8-3-3.6-3-8-3-8 1.3-8 3zM4 9v7c0 1.7 3.6 3 8 3s8-1.3 8-3V9M14 8l6-5',
};
const SOLID = ['play', 'stop', 'record'];

export function icon(name) {
  const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  root.setAttribute('viewBox', '0 0 24 24');
  root.setAttribute('class', `icon${SOLID.includes(name) ? ' solid' : ''}`);
  root.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  root.append(path);
  return root;
}

/** Кілька варіантів, із яких вибирають один. options: [{ id, title, note }] */
export function choice(label, options, onchange) {
  const name = `c${Math.random().toString(36).slice(2)}`;
  const inputs = options.map((o) => h('input', { type: 'radio', name, value: o.id, onchange: () => onchange(o.id) }));
  return {
    element: h('div', { class: 'choice', role: 'radiogroup', 'aria-label': label }, options.map((o, i) => h('label', { title: o.note }, inputs[i], h('span', {}, o.title)))),
    set: (id) => inputs.forEach((input) => (input.checked = input.value === id)),
  };
}

/** Список пристроїв; value порожній — вибір за системою. */
export function picker(label, onchange) {
  const select = h('select', { 'aria-label': label, onchange: () => onchange(select.value) });
  let shown = '';
  return {
    element: select,
    set(options, value) {
      const next = JSON.stringify(options);
      if (next !== shown) select.replaceChildren(...options.map((o) => h('option', { value: o.id }, o.label)));
      shown = next;
      select.value = value;
    },
  };
}

/** 4.25 -> «4,3 с», 75.2 -> «1:15,2» */
export function exact(seconds) {
  const s = Math.round(seconds * 10) / 10;
  const rest = (s % 60).toFixed(1).replace('.', ',');
  return s < 60 ? `${rest} с` : `${Math.floor(s / 60)}:${rest.padStart(4, '0')}`;
}
/** 75 -> «1:15» */
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
