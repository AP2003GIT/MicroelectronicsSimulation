import { DIFFUSION_WINDOW_UM, type QuantumKind } from './device-geometry';
import { Diagram, fraction, tone, type XY } from './flat-diagram';
import { formatNumber, type Result, type Samples } from './models';
import { sampleAt } from './plot-measurements';

const left = 40;
const right = 520;
const top = 25;
const bottom = 181;
const cloudPoints = Array.from({ length: 100 }, (_, index) => {
  const radial = Math.sqrt(-2 * Math.log((index + 0.5) / 100));
  return { x: radial * Math.cos(index * 2.399963), depth: (index * 0.618034) % 1 };
});

export function drawQuantum(diagram: Diagram, kind: QuantumKind, result: Result, density: boolean, phase: number) {
  const wave = result.plots['wave'];
  const width = result.metrics['regionWidth'];
  const oscillatorSpan = 36; // Keep the oscillator's x scale fixed across mass and energy settings.
  const xMin = kind === 'well' ? -3 : kind === 'oscillator' ? -oscillatorSpan : wave.x[0];
  const xMax = kind === 'well' ? 23 : kind === 'oscillator' ? oscillatorSpan : wave.x[wave.x.length - 1];
  const xAt = (x: number) => left + (x - xMin) * (right - left) / (xMax - xMin);
  const zeroY = density ? bottom : (top + bottom) / 2;
  const start = xAt(kind === 'oscillator' ? -width / 2 : 0);
  const end = xAt(kind === 'oscillator' ? width / 2 : width);

  if (kind === 'well') {
    diagram.box(left, top, start - left, bottom - top, '#2f2548');
    diagram.box(end, top, right - end, bottom - top, '#2f2548');
  } else {
    diagram.box(start, top, end - start, bottom - top, '#2f2548');
  }
  for (const x of [start, end]) diagram.path([[x, top], [x, bottom]], tone.purple, 1.5, undefined, [5, 5]);
  diagram.arrow([left, zeroY], [right + 10, zeroY], tone.wire, 1.5);

  const peak = Math.max(...wave.y.map((re, index) => Math.hypot(re, wave.imaginary?.[index] ?? 0)), 1e-12);
  const real: XY[] = [];
  const imaginary: XY[] = [];
  const cosine = Math.cos(phase);
  const sine = Math.sin(phase);
  wave.x.forEach((x, index) => {
    const re = wave.y[index] / peak;
    const im = (wave.imaginary?.[index] ?? 0) / peak;
    real.push([xAt(x), zeroY - (density ? 138 * (re * re + im * im) : 69 * (re * cosine - im * sine))]);
    if (!density) imaginary.push([xAt(x), zeroY - 69 * (re * sine + im * cosine)]);
  });
  if (imaginary.some(point => Math.abs(point[1] - zeroY) > 0.1)) {
    diagram.path(imaginary, tone.green, 1.8, undefined, [5, 4]);
  }
  diagram.path(real, tone.purple, 2.6);
  diagram.label(formatNumber(xMin), left, 199);
  diagram.label(formatNumber(xMax), right, 199);
  diagram.label(density ? '|ψ|²' : 'Re ψ', 178, 213, tone.purple);
  if (!density) diagram.label('Im ψ', 257, 213, tone.green);
  diagram.label('x (nm)', 393, 213);
}

export function drawDiffusion(diagram: Diagram, result: Result) {
  const xAt = (x: number) => left + (x + DIFFUSION_WINDOW_UM) * (right - left) / (2 * DIFFUSION_WINDOW_UM);
  const profile = (samples: Samples): XY[] => Array.from({ length: 151 }, (_, index) => {
    const x = ((index / 150) * 2 - 1) * DIFFUSION_WINDOW_UM;
    return [xAt(x), bottom - 133 * fraction(sampleAt(samples, x) ?? 0)];
  });
  const concentration = profile(result.plots['concentration']);
  diagram.path([[left, bottom], ...concentration, [right, bottom]], 'transparent', 1, '#37645d88');
  const spread = result.metrics['spread'];
  const remaining = fraction(result.metrics['remaining'] / 100);
  for (const point of cloudPoints) {
    const x = point.x * spread;
    const height = 133 * fraction(sampleAt(result.plots['concentration'], x) ?? 0);
    if (Math.abs(x) <= DIFFUSION_WINDOW_UM && height > 4) {
      diagram.circle(xAt(x), bottom - height * point.depth, 1.5, `rgb(141 235 214 / ${remaining})`);
    }
  }
  diagram.path(profile(result.plots['initial']), '#c3a6dd', 1.6, undefined, [5, 5]);
  diagram.path(concentration, tone.green, 2.6);
  diagram.arrow([left, bottom], [right + 10, bottom], tone.wire, 1.5);
  diagram.path([[left, top], [left, bottom]], tone.wire, 1.5);
  diagram.label('Δn', left, 13, tone.green);
  for (const position of [-DIFFUSION_WINDOW_UM, 0, DIFFUSION_WINDOW_UM]) {
    diagram.label(String(position), xAt(position), 202);
  }
  diagram.label('x (µm)', 280, 218);
}
