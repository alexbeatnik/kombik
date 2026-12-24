// Звідки й куди йде звук і чи може він засвистіти. Чиста логіка, без пристроїв.

const INTERFACE = /\b(m-?track|m-?audio|scarlett|focusrite|usb audio|audio interface|audio codec|guitar|irig|komplete|audient|behringer|umc\d|presonus|steinberg|\bur\d\d|volt|motu|apollo)/i;
const HEADPHONES = /headphone|headset|навушник|гарнітур|earphone|earbud|airpods|buds\b|wh-\d|wf-\d/i;
const VIRTUAL = /blackhole|loopback audio|soundflower|vb-?(audio|cable)|cable (input|output)|virtual (cable|audio)|voicemeeter/i;

export const isInterface = (label) => INTERFACE.test(label ?? '');
export const isVirtual = (label) => VIRTUAL.test(label ?? '');

/**
 * safe — вмикати можна одразу; ask — спершу спитати про навушники.
 * Свистить лише пара «мікрофон чує динаміки». Гітара з кабелю динаміків не чує.
 * Усе незнайоме вважаємо динаміками: зайве запитання краще за свист.
 */
export function risk(input, output) {
  if (isInterface(input) && !HEADPHONES.test(input)) return 'safe';
  return HEADPHONES.test(output ?? '') || isInterface(output) || isVirtual(output) ? 'safe' : 'ask';
}

/** Вихід того самого інтерфейсу, куди ввімкнено гітару: найімовірніше, навушники там. */
export function nearbyOutput(input, outputs, current) {
  if (!input || !isInterface(input.label)) return null;
  const same = outputs.find((o) => (input.group && o.group === input.group) || o.label === input.label);
  return same && same.id !== current ? same : null;
}

/** Який рівень входу зараз: peak — найгучніший семпл 0…1 до підсилення. */
export function levelWord(peak) {
  if (peak >= 0.985) return 'clip';
  if (peak > 0.7) return 'hot';
  if (peak > 0.08) return 'good';
  return peak > 0.004 ? 'low' : 'silent';
}

/** На скільки дБ підняти чи притишити вхід, щоб сильний акорд сягав половини шкали: під неї налаштовано звуки. */
export const trimFor = (peak) => Math.round(Math.min(36, Math.max(-12, 20 * Math.log10(0.5 / peak))));
