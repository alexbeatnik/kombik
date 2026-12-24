// Довгі обчислення окремо від вікна, щоб воно не завмирало: приклади, звуки барабанів, зведення.

import { renderRiff } from './demo.js';
import { renderKit } from './kit.js';
import { mixdown } from './mixdown.js';

const JOBS = {
  riff: ({ name, rate }) => renderRiff(name, rate),
  kit: ({ id, rate }) => renderKit(id, rate),
  mix: ({ kit, ...rest }) => mixdown({ ...rest, kit: renderKit(kit, rest.rate) }),
};

self.onmessage = ({ data: { id, job, value } }) => {
  try {
    self.postMessage({ id, result: JOBS[job](value) });
  } catch (err) {
    self.postMessage({ id, error: err.message });
  }
};
