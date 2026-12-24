// Кругла ручка. Під нею справжній повзунок, тож працюють і стрілки, і читач екрана.

import { h } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const ARC = 'M14.3 49.7A25 25 0 1 1 49.7 49.7'; // 270° від сьомої до п'ятої години

function dial() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  const part = (tag, cls, attrs) => {
    const el = document.createElementNS(NS, tag);
    el.setAttribute('class', cls);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  };
  part('path', 'dial-track', { d: ARC, pathLength: 100 });
  part('path', 'dial-value', { d: ARC, pathLength: 100 });
  part('circle', 'dial-cap', { cx: 32, cy: 32, r: 18 });
  part('line', 'dial-mark', { x1: 32, y1: 16.5, x2: 32, y2: 25 });
  return svg;
}

/** Повертає { element, set(value) }. onhint(text | null) — показати пояснення, поки ручку чіпають. */
export function knob(k, { onturn, onhint, home }) {
  const show = () => onhint(k.hint);
  const hide = () => onhint(null);
  const input = h('input', {
    type: 'range', min: String(k.min), max: String(k.max), step: k.unit === 'мс' ? '10' : '1', 'aria-label': k.title,
    oninput: () => turn(Number(input.value)), onfocus: show, onblur: hide,
  });
  const value = h('output', {});
  // Число кругла ручка показує в розриві дуги, повзунок — під собою.
  const box = h('span', { class: k.slider ? 'fader' : 'dial' }, k.slider ? null : dial(), input, k.slider ? null : value);
  const element = h('label', { class: k.slider ? 'control is-fader' : 'control', onmouseenter: show, onmouseleave: hide }, box, h('span', { class: 'control-title' }, k.title), k.slider ? value : null);

  const paint = (v) => {
    element.style.setProperty('--v', String((v - k.min) / (k.max - k.min)));
    value.textContent = k.unit === 'дБ' ? (v > 0 ? `+${v}` : String(v).replace('-', '−')) : k.unit ? `${v} ${k.unit}` : String(v);
  };
  const turn = (v) => {
    paint(v);
    onturn(v);
  };

  if (!k.slider) {
    // Круглу ручку тягнуть угору або вниз, а не клацають по ній.
    let from = null;
    input.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      input.focus();
      input.setPointerCapture(e.pointerId);
      from = { y: e.clientY, x: e.clientX, value: Number(input.value) };
    });
    input.addEventListener('pointermove', (e) => {
      if (!from) return;
      const way = (from.y - e.clientY + (e.clientX - from.x)) / (e.shiftKey ? 600 : 170);
      input.value = String(from.value + way * (k.max - k.min));
      turn(Number(input.value));
    });
    for (const end of ['pointerup', 'pointercancel']) input.addEventListener(end, () => (from = null));
  }
  element.addEventListener('dblclick', () => {
    input.value = String(home());
    turn(Number(input.value));
  });
  // Клацання по підпису не має рухати ручку.
  element.addEventListener('click', (e) => e.target !== input && e.preventDefault());

  return {
    element,
    set(v) {
      if (Number(input.value) !== v) input.value = String(v);
      paint(v);
    },
  };
}
