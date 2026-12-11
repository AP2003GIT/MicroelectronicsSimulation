import type { Samples } from './models';

export function sampleAt(samples: Samples, target: number, stepped = false): number | undefined {
  const { x, y } = samples;
  const last = x.length - 1;
  if (target < x[0] || target > x[last] || last < 0) return undefined;
  let left = 0;
  let right = last;
  while (left < right) {
    const middle = Math.ceil((left + right) / 2);
    if (x[middle] > target) right = middle - 1;
    else left = middle;
  }
  if (x[left] === target || stepped || left === last) return y[left];
  const fraction = (target - x[left]) / (x[left + 1] - x[left]);
  return y[left] + (y[left + 1] - y[left]) * fraction;
}

export function intervalReading(a: number | undefined, b: number | undefined, dx: number) {
  if (a === undefined || b === undefined) return undefined;
  const dy = b - a;
  return { dy, slope: dx === 0 ? undefined : dy / dx };
}
