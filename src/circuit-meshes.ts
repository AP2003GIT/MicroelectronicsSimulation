import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { StaticCircuitKind } from './device-geometry';
import type { Result } from './models';

export function circuitSceneValues(kind: StaticCircuitKind, { metrics: m }: Result): number[] {
  switch (kind) {
    case 'schottky': return [m['crossSectionRatio']];
    case 'photodiode': return [m['power'] / 100, m['absorptionRatio'], m['wavelength']];
    case 'inverter': return [m['outputRatio'], m['pStrength'], m['nStrength']];
  }
}

export function createCircuitMesh(kind: StaticCircuitKind) {
  const group = new Group();
  const cube = new BoxGeometry(1, 1, 1);
  const materials: MeshStandardMaterial[] = [];
  function box(color: number, position: [number, number, number], dimensions: [number, number, number]) {
    const material = new MeshStandardMaterial({ color, roughness: 0.82, flatShading: true });
    const mesh = new Mesh(cube, material);
    mesh.position.set(...position);
    mesh.scale.set(...dimensions);
    materials.push(material);
    group.add(mesh);
    return mesh;
  }

  let update: (values: readonly number[]) => void;
  switch (kind) {
    case 'schottky': {
      const join = -1.75;
      const width = 4.75;
      box(0x9aabba, [-2.375, -0.16, 0], [1.25, 1.55, 3]);
      const silicon = box(0x606cbe, [0, -0.16, 0], [width, 1.55, 3]);
      const depletion = box(0xcc97ef, [0, -0.16, 0], [1, 1.55, 3]);
      update = ([ratio]) => {
        const depleted = ratio * width;
        depletion.position.x = join + depleted / 2;
        depletion.scale.x = depleted;
        silicon.position.x = join + (depleted + width) / 2;
        silicon.scale.x = width - depleted;
      };
      break;
    }
    case 'photodiode': {
      box(0x554875, [0, -0.63, 0], [5.6, 0.7, 3.2]);
      box(0x526daf, [0, 0.09, 0], [5.6, 0.75, 3.2]);
      for (const x of [-2.1, 2.1]) box(0xb0bbce, [x, 0.52, 0], [0.85, 0.12, 3.1]);
      const beam = box(0xf1bd83, [0, 1.23, 0.25], [1.65, 1.43, 1.5]);
      beam.material.transparent = true;
      beam.material.depthWrite = false;
      const slices = Array.from({ length: 10 }, (_, i) => {
        const slice = box(0xe7b6ff, [0, 0.45 - (i + 0.5) * 0.074, 1.59], [2.6, 0.074, 0.06]);
        slice.material.transparent = true;
        slice.material.depthWrite = false;
        return slice;
      });
      update = ([power, absorptionRatio, wavelength]) => {
        const hue = wavelength <= 700 ? 0.76 * (700 - wavelength) / 300 : 0.92;
        beam.material.color.setHSL(hue, 0.8, 0.66);
        beam.material.opacity = 0.48 * Math.sqrt(power);
        beam.visible = power > 0;
        slices.forEach((slice, i) => {
          const local = power * Math.exp(-absorptionRatio * (i + 0.5) / slices.length);
          slice.material.color.copy(beam.material.color);
          slice.material.opacity = Math.min(0.95, 1.12 * Math.sqrt(local));
          slice.visible = power > 0;
        });
      };
      break;
    }
    case 'inverter': {
      box(0x634c74, [0, -0.77, 0], [6.2, 0.42, 3.1]);
      box(0xefa8d1, [-2.54, -0.48, 0], [0.5, 0.14, 2.5]);
      box(0x82b9f5, [2.54, -0.48, 0], [0.5, 0.14, 2.5]);
      box(0x8090a7, [0, -0.44, 0], [0.52, 0.16, 2.1]);
      box(0x9a7bc6, [-1.40, 0.13, -0.59], [0.72, 0.93, 0.9]);
      box(0x9a7bc6, [1.40, 0.13, -0.59], [0.72, 0.93, 0.9]);
      const pullUp = box(0xec94bb, [-1.4, -0.44, 0.26], [1.85, 0.12, 0.66]);
      const pullDown = box(0x71adf9, [1.4, -0.44, 0.26], [1.85, 0.12, 0.66]);
      const output = box(0x9df1d9, [0, 0, 0.85], [0.38, 1, 0.38]);
      update = ([level, p, n]) => {
        pullUp.scale.y = 0.09 + 0.47 * p;
        pullDown.scale.y = 0.09 + 0.47 * n;
        pullUp.position.y = -0.49 + pullUp.scale.y / 2;
        pullDown.position.y = -0.49 + pullDown.scale.y / 2;
        pullUp.material.emissive.setHex(0xa43665);
        pullUp.material.emissiveIntensity = p * 0.9;
        pullDown.material.emissive.setHex(0x365faa);
        pullDown.material.emissiveIntensity = n * 0.9;
        output.scale.y = 0.065 + 1.63 * level;
        output.position.y = -0.36 + output.scale.y / 2;
      };
      break;
    }
  }

  return {
    group, update,
    dispose() {
      cube.dispose();
      materials.forEach(material => material.dispose());
    },
  };
}
