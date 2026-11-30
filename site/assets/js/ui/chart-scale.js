import { isRate } from '../core/format.js';

export function chartCeiling(metric, max) {
  if (isRate(metric)) return Math.min(100, Math.max(5, Math.ceil(max / 5) * 5));
  if (max === 0) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].map((n) => n * magnitude).find((n) => n * 4 >= max);
  return Math.max(4, step * 4);
}

// A missing day starts a new path; a single isolated value gets its own mark.
export function connectedRuns(values) {
  const result = [];
  let run = [];
  for (const [index, value] of values.entries()) {
    if (value == null) {
      if (run.length) result.push(run);
      run = [];
    } else run.push([index, value]);
  }
  if (run.length) result.push(run);
  return result;
}
