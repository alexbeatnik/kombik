// Дві ручки на краях звуку: тягнеш до середини — зайве відпадає, назад — повертається.

import { SHORTEST } from './tracks.js';
import { exact, h } from './ui.js';

const FINE = 0.01; // секунд за одне натискання стрілки

/**
 * title — що ріжемо. snap(секунда файлу, секунд в одному пікселі) — куди прилипнути, або та сама секунда.
 * onmove(from, to) — поки тягнуть, ondone(from, to) — коли відпустили.
 */
export function trimmer({ title, snap = (s) => s, onmove, ondone }) {
  let now = { from: 0, to: 1, seconds: 1, offset: 0, span: 1 };
  const grips = { from: grip('from', 'Початок'), to: grip('to', 'Кінець') };
  const element = h('div', { class: 'trimmer' }, grips.from, grips.to);

  function grip(side, label) {
    const el = h('div', { class: `grip is-${side}`, role: 'slider', tabindex: '0', 'aria-label': `${label}: «${title}»`, title: `${label}. Тягни мишею або рухай стрілками` });
    const move = (value) => {
      now = { ...now, [side]: side === 'from' ? Math.min(now.to - SHORTEST, Math.max(0, value)) : Math.max(now.from + SHORTEST, Math.min(now.seconds, value)) };
      paint();
      onmove(now.from, now.to);
    };
    let held = false;
    let slip = 0; // на скільки мишу взято збоку від самого краю, частка ширини
    const partAt = (x) => {
      const box = element.getBoundingClientRect();
      return (x - box.left) / box.width;
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.focus();
      el.setPointerCapture(e.pointerId);
      held = true;
      slip = partAt(e.clientX) - at(now[side]);
    });
    el.addEventListener('pointermove', (e) => {
      if (!held) return;
      const part = partAt(e.clientX) - slip;
      const second = part * now.span - now.offset;
      // Впритул до краю малюнка — це «від самого початку», навіть якщо початок файлу лівіше.
      move(part <= 0.002 ? 0 : snap(second, now.span / element.clientWidth));
    });
    for (const end of ['pointerup', 'pointercancel']) {
      el.addEventListener(end, () => {
        if (held) ondone(now.from, now.to);
        held = false;
      });
    }
    el.addEventListener('keydown', (e) => {
      const way = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      const home = { Home: 0, End: now.seconds }[e.key];
      if (!way && home === undefined) return;
      e.preventDefault();
      move(home ?? Math.max(now[side], -now.offset) + way * FINE * (e.shiftKey ? 10 : 1));
      ondone(now.from, now.to);
    });
    return el;
  }

  /** Де на малюнку ця секунда файлу, частка ширини. */
  function at(second) {
    return Math.min(1, Math.max(0, (now.offset + second) / now.span));
  }

  function paint() {
    const { from, to, seconds } = now;
    element.style.setProperty('--from', String(at(from)));
    element.style.setProperty('--to', String(at(to)));
    for (const [side, value] of [['from', from], ['to', to]]) {
      const el = grips[side];
      el.setAttribute('aria-valuemin', '0');
      el.setAttribute('aria-valuemax', seconds.toFixed(2));
      el.setAttribute('aria-valuenow', value.toFixed(2));
      el.setAttribute('aria-valuetext', exact(value));
    }
  }

  return {
    element,
    /** from, to, seconds — секунди файлу; offset — де на малюнку його початок; span — скільки секунд видно. */
    set(next) {
      now = next;
      paint();
    },
  };
}
