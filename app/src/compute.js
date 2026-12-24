/** Порахувати щось у worker.js: await compute('kit', { id, rate }). */
let worker = null;
let last = 0;
const waiting = new Map();

export function compute(job, value) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, result, error } }) => {
      const { resolve, reject } = waiting.get(id);
      waiting.delete(id);
      if (error) reject(new Error(error));
      else resolve(result);
    };
    worker.onerror = (e) => {
      for (const { reject } of waiting.values()) reject(new Error(e.message || 'Не вдалося порахувати звук'));
      waiting.clear();
      worker = null;
    };
  }
  return new Promise((resolve, reject) => {
    waiting.set(++last, { resolve, reject });
    worker.postMessage({ id: last, job, value });
  });
}
