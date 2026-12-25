// Малюнок звуку стовпчиками: спільний для ліній трека й обрізання записів.

const STEP = 4;

/** Намалювати шматок звуку від a до b секунд так, щоб він починався на секунді at. peaks — на всі seconds. */
export function paintWave(canvas, { peaks, seconds, span, at = 0, a = 0, b = seconds }) {
  const g = canvas.getContext('2d');
  const scale = canvas.width / span;
  const top = Math.max(0.25, ...peaks);
  g.fillStyle = getComputedStyle(canvas).color;
  for (let x = Math.max(0, Math.ceil((at * scale) / STEP) * STEP); x < Math.min(canvas.width, (at + b - a) * scale); x += STEP) {
    const second = a + x / scale - at;
    const [i, k] = [second, second + STEP / scale].map((v) => Math.floor((v / seconds) * peaks.length));
    let peak = 0;
    for (let n = i; n <= k; n++) peak = Math.max(peak, peaks[n] ?? 0);
    const height = Math.max(2, (peak / top) ** 0.8 * canvas.height * 0.94);
    g.fillRect(x, (canvas.height - height) / 2, 2.6, height);
  }
}
