import {
  BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, LineBasicMaterial,
  LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry,
} from 'three';
import type { QuantumKind } from './device-geometry';
import type { Samples } from './models';

export function createQuantumMesh(kind: QuantumKind, sampleCount: number) {
  const group = new Group();
  const floorGeometry = new BoxGeometry(1, 0.025, 3.4);
  const floorMaterial = new MeshBasicMaterial({ color: 0x573c6c });
  const floor = new Mesh(floorGeometry, floorMaterial);
  floor.position.y = -1.685;
  group.add(floor);

  const boundaryGeometry = new PlaneGeometry(3.4, 3.4);
  const boundaryMaterial = new MeshBasicMaterial({
    color: 0xd4a1ff, transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false,
  });
  const walls = [new Mesh(boundaryGeometry, boundaryMaterial), new Mesh(boundaryGeometry, boundaryMaterial)];
  for (const wall of walls) {
    wall.rotation.y = Math.PI / 2;
    group.add(wall);
  }

  const axesGeometry = new BufferGeometry();
  axesGeometry.setAttribute('position', new BufferAttribute(new Float32Array([
    -4.5, 0, 0, 4.5, 0, 0,
    -4.5, -1.7, 0, -4.5, 1.7, 0,
    -4.5, 0, -1.7, -4.5, 0, 1.7,
  ]), 3));
  const axesMaterial = new LineBasicMaterial({ color: 0x80649b });
  group.add(new LineSegments(axesGeometry, axesMaterial));

  const sides = 6;
  const traceGeometry = new BufferGeometry();
  const vertices = new BufferAttribute(new Float32Array(sampleCount * sides * 3), 3).setUsage(DynamicDrawUsage);
  traceGeometry.setAttribute('position', vertices);
  const faces: number[] = [];
  for (let sample = 0; sample < sampleCount - 1; sample++) {
    for (let side = 0; side < sides; side++) {
      const a = sample * sides + side;
      const b = sample * sides + (side + 1) % sides;
      faces.push(a, a + sides, b + sides, a, b + sides, b);
    }
  }
  traceGeometry.setIndex(faces);
  const traceMaterial = new MeshBasicMaterial({ color: 0xe6beff, side: DoubleSide });
  const trace = new Mesh(traceGeometry, traceMaterial);
  trace.frustumCulled = false;
  group.add(trace);
  const ring = Array.from({ length: sides }, (_, side) => {
    const angle = 2 * Math.PI * side / sides;
    return { y: 0.035 * Math.cos(angle), z: 0.035 * Math.sin(angle) };
  });

  function update(wave: Samples, width: number, phase: number, density: boolean) {
    const center = kind === 'well' ? width / 2 : kind === 'tunneling' ? 4 : 0;
    const toWorldX = (x: number) => (kind === 'oscillator' ? 0.135 : 0.43) * (x - center);
    const amplitudeScale = kind === 'tunneling' ? 0.76 : 1.45;
    const densityScale = kind === 'tunneling' ? 0.39 : 1.5;
    const cosine = Math.cos(phase);
    const sine = Math.sin(phase);
    const left = toWorldX(kind === 'oscillator' ? -width / 2 : 0);
    const right = toWorldX(kind === 'oscillator' ? width / 2 : width);
    walls[0].position.x = left;
    walls[1].position.x = right;
    floor.scale.x = right - left;
    floor.position.x = (right + left) / 2;
    traceMaterial.color.setHex(density ? 0x83ebd2 : 0xe6beff);

    for (let sample = 0; sample < sampleCount; sample++) {
      const re = wave.y[sample];
      const im = wave.imaginary?.[sample] ?? 0;
      const x = toWorldX(wave.x[sample]);
      const y = density ? densityScale * (re * re + im * im) : amplitudeScale * (re * cosine - im * sine);
      const z = density ? 0 : amplitudeScale * (re * sine + im * cosine);
      for (let side = 0; side < sides; side++) {
        vertices.setXYZ(sample * sides + side, x, y + ring[side].y, z + ring[side].z);
      }
    }
    vertices.needsUpdate = true;
  }

  return {
    group, update,
    dispose: () => {
      floorGeometry.dispose();
      floorMaterial.dispose();
      boundaryGeometry.dispose();
      boundaryMaterial.dispose();
      axesGeometry.dispose();
      axesMaterial.dispose();
      traceGeometry.dispose();
      traceMaterial.dispose();
    },
  };
}
