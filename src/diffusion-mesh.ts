import {
  BufferAttribute, BufferGeometry, CanvasTexture, DynamicDrawUsage, Group, MathUtils,
  Line, LineBasicMaterial, LineDashedMaterial, Points, PointsMaterial,
} from 'three';
import { DIFFUSION_WINDOW_UM } from './device-geometry';
import type { Samples } from './models';

const HALF_AXIS = 4.5;
const POSITION_SCALE = HALF_AXIS / DIFFUSION_WINDOW_UM;
const PROFILE_BASELINE = -0.78;
const PROFILE_DEPTH = -0.95;
const CLOUD_POINTS = 760;

export function createDiffusionMesh(sampleCount: number) {
  const group = new Group();
  const dots = carrierPositions();
  const dotGeometry = new BufferGeometry();
  dotGeometry.setAttribute('position', new BufferAttribute(new Float32Array(dots.flat()), 3));
  const dotTexture = createDotTexture();
  const dotMaterial = new PointsMaterial({
    color: 0x8debd6, size: 0.25, map: dotTexture, transparent: true, depthWrite: false,
  });
  const cloud = new Points(dotGeometry, dotMaterial);

  const initialGeometry = createProfileGeometry(sampleCount);
  initialGeometry.setAttribute(
    'lineDistance', new BufferAttribute(new Float32Array(sampleCount), 1).setUsage(DynamicDrawUsage),
  );
  const currentGeometry = createProfileGeometry(sampleCount);
  const initialMaterial = new LineDashedMaterial({
    color: 0xc3a6dd, dashSize: 0.10, gapSize: 0.08, transparent: true, opacity: 0.72,
  });
  const currentMaterial = new LineBasicMaterial({ color: 0xa6fee5 });
  const initialProfile = new Line(initialGeometry, initialMaterial);
  const currentProfile = new Line(currentGeometry, currentMaterial);
  initialProfile.frustumCulled = false;
  currentProfile.frustumCulled = false;

  const axisGeometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([
    -HALF_AXIS, PROFILE_BASELINE, PROFILE_DEPTH,
    HALF_AXIS, PROFILE_BASELINE, PROFILE_DEPTH,
  ]), 3));
  const axisMaterial = new LineBasicMaterial({ color: 0x735b89 });
  group.add(new Line(axisGeometry, axisMaterial), initialProfile, currentProfile, cloud);

  return {
    group,
    update(current: Samples, initial: Samples, spread: number, remaining: number) {
      cloud.scale.x = POSITION_SCALE * spread;
      const outside = dots.findIndex(([x]) => Math.abs(x) * spread > DIFFUSION_WINDOW_UM);
      dotGeometry.setDrawRange(0, outside < 0 ? dots.length : outside);
      dotMaterial.opacity = 0.80 * remaining / 100;
      drawProfile(currentGeometry, current);
      drawProfile(initialGeometry, initial);
      // At t = 0 the curves coincide. Draw one stroke to avoid overlapping highlights.
      initialProfile.visible = remaining < 100;
    },
    dispose() {
      dotTexture.dispose();
      dotGeometry.dispose();
      dotMaterial.dispose();
      initialGeometry.dispose();
      currentGeometry.dispose();
      axisGeometry.dispose();
      initialMaterial.dispose();
      currentMaterial.dispose();
      axisMaterial.dispose();
    },
  };
}

function carrierPositions() {
  const points = Array.from({ length: CLOUD_POINTS }, (_, i) => {
    // Sample a unit Gaussian along x and a fixed illustrative disk across the other axes.
    const radius = Math.sqrt(-2 * Math.log((i + 0.5) / CLOUD_POINTS));
    const angle = 2 * Math.PI * fractionalPart((i + 1) * 0.618033988749895);
    const transverseRadius = 0.89 * Math.sqrt(fractionalPart((i + 1) * 0.414213562373095));
    const transverseAngle = 2 * Math.PI * fractionalPart((i + 1) * 0.732050807568877);
    return [
      radius * Math.cos(angle),
      transverseRadius * Math.sin(transverseAngle),
      transverseRadius * Math.cos(transverseAngle),
    ];
  });
  return points.sort(([x1], [x2]) => Math.abs(x1) - Math.abs(x2));
}

function fractionalPart(value: number) {
  return value - Math.floor(value);
}

function createDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d')!;
  const glow = context.createRadialGradient(16, 16, 3, 16, 16, 16);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(0.45, '#fff');
  glow.addColorStop(1, '#fff0');
  context.fillStyle = glow;
  context.fillRect(0, 0, 32, 32);
  return new CanvasTexture(canvas);
}

function createProfileGeometry(sampleCount: number) {
  return new BufferGeometry().setAttribute(
    'position', new BufferAttribute(new Float32Array(sampleCount * 3), 3).setUsage(DynamicDrawUsage),
  );
}

function drawProfile(geometry: BufferGeometry, samples: Samples) {
  const positions = geometry.getAttribute('position');
  const distances = geometry.getAttribute('lineDistance');
  const left = samples.x.findIndex(x => x >= -DIFFUSION_WINDOW_UM);
  const right = samples.x.findIndex(x => x > DIFFUSION_WINDOW_UM);
  const leftValue = left > 0 ? concentrationAt(samples, left, -DIFFUSION_WINDOW_UM) : 0;
  const rightValue = right > 0 ? concentrationAt(samples, right, DIFFUSION_WINDOW_UM) : 0;
  let length = 0;
  for (const [i, position] of samples.x.entries()) {
    const x = POSITION_SCALE * MathUtils.clamp(position, -DIFFUSION_WINDOW_UM, DIFFUSION_WINDOW_UM);
    const concentration = i < left ? leftValue : right >= 0 && i >= right ? rightValue : samples.y[i];
    const y = PROFILE_BASELINE + 1.85 * concentration;
    positions.setXYZ(i, x, y, PROFILE_DEPTH);
    if (!distances) continue;
    if (i > 0) length += Math.hypot(x - positions.getX(i - 1), y - positions.getY(i - 1));
    distances.setX(i, length);
  }
  positions.needsUpdate = true;
  if (distances) distances.needsUpdate = true;
}

function concentrationAt(samples: Samples, upper: number, position: number) {
  const lower = upper - 1;
  const fraction = (position - samples.x[lower]) / (samples.x[upper] - samples.x[lower]);
  return MathUtils.lerp(samples.y[lower], samples.y[upper], fraction);
}
