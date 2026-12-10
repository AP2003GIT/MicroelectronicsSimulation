import { BoxGeometry, Color, ConeGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import type { AnimatedCircuitKind } from './device-geometry';
import type { Result } from './models';

type Point = [number, number, number];

export function animatedCircuitValues(kind: AnimatedCircuitKind, { metrics: m }: Result): number[] {
  switch (kind) {
    case 'led': return [m['power'] / 130, m['wavelength']];
    case 'hall': return [m['hallRatio'], m['fieldRatio'], m['currentRatio'], m['carrierSign'], m['thicknessRatio']];
    case 'single-electron': return [m['conductance'] / 100, m['gateCharge'] / 3];
    case 'ring': return [m['stages'], m['frequency'], m['supply']];
  }
}

export function createAnimatedCircuitMesh(kind: AnimatedCircuitKind) {
  const group = new Group();
  const cube = new BoxGeometry(1, 1, 1);
  const sphere = new SphereGeometry(1, 12, 8);
  const cone = new ConeGeometry(1, 1, 12);
  const materials: MeshStandardMaterial[] = [];
  const neutral = new Color(0x8190b2);
  const pink = new Color(0xf4abc9);
  const blue = new Color(0x8bc8fc);
  const emission = new Color();

  function shape(geometry: BoxGeometry | SphereGeometry | ConeGeometry, color: number, position: Point, size: Point) {
    const material = new MeshStandardMaterial({ color, roughness: 0.72 });
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(...size);
    materials.push(material);
    group.add(mesh);
    return mesh;
  }

  const box = (color: number, position: Point, size: Point) => shape(cube, color, position, size);
  const dot = (color: number, radius: number) => shape(sphere, color, [0, 0, 0], [radius, radius, radius]);
  let phase = 0;
  let update: (values: readonly number[], seconds: number) => boolean;

  switch (kind) {
    case 'led': {
      box(0x514067, [0, -0.8, 0], [6.2, 0.42, 3.7]);
      box(0x627fc3, [0, -0.32, 0], [4.5, 0.48, 2.9]);
      const active = box(0xef9da7, [0, -0.02, 0], [4.5, 0.1, 2.9]);
      box(0xae88dc, [0, 0.22, 0], [4.5, 0.36, 2.9]);
      for (const x of [-1.83, 1.83]) box(0xadbed7, [x, 0.45, 0], [0.61, 0.12, 2.86]);
      const photons = Array.from({ length: 24 }, () => dot(0xffd7be, 0.1));
      update = ([power, wavelength], seconds) => {
        const brightness = Math.sqrt(power);
        emission.setHSL(0.75 * Math.max(0, Math.min(1, (650 - wavelength) / 250)), 0.98, 0.63);
        active.material.color.lerpColors(pink, emission, brightness);
        active.material.emissive.copy(emission);
        active.material.emissiveIntensity = 1.5 * brightness;
        phase = (phase + seconds * (0.36 + 0.58 * brightness)) % 1;
        photons.forEach((photon, i) => {
          photon.visible = power > 0 && i < 2 + 22 * brightness;
          if (!photon.visible) return;
          const flight = (phase + (i * 0.61803) % 1) % 1;
          const angle = i * 2.39996;
          const radius = 0.23 + flight * 1.25;
          photon.position.set(radius * Math.cos(angle), 0.49 + 2.15 * flight, radius * Math.sin(angle));
          photon.scale.setScalar((0.075 + 0.07 * brightness) * (1 - 0.54 * flight));
          photon.material.color.copy(emission);
          photon.material.emissive.copy(emission);
          photon.material.emissiveIntensity = 0.9;
        });
        return power > 0;
      };
      break;
    }
    case 'hall': {
      box(0x503c6a, [0, -0.88, 0], [6.7, 0.32, 4.05]);
      const bar = box(0x6577b3, [0, -0.3, 0], [5.7, 0.6, 2.6]);
      const leads = [-2.6, 2.6].map(x => box(0xa4aed2, [x, 0.04, 0], [0.65, 0.16, 2.56]));
      const contacts = [1.43, -1.43].map(z => box(0x8190b2, [0, 0.04, z], [1.06, 0.19, 0.54]));
      const arrows = [-1.8, 0, 1.8].map(x => ({
        shaft: box(0xd4b475, [x, 0, -1.96], [0.06, 1, 0.06]),
        head: shape(cone, 0xf3dba0, [x, 0, -1.96], [0.16, 0.25, 0.16]),
      }));
      const carriers = Array.from({ length: 21 }, () => dot(0x8bc8fc, 0.087));
      update = ([voltage, field, current, sign, thickness], seconds) => {
        bar.scale.y = 0.28 + 0.68 * thickness;
        bar.position.y = -0.72 + bar.scale.y / 2;
        const top = -0.72 + bar.scale.y;
        for (const lead of leads) lead.position.y = top + 0.06;
        contacts.forEach((contact, i) => {
          const polarity = i === 0 ? voltage : -voltage;
          const color = polarity > 0 ? pink : blue;
          const strength = Math.sqrt(Math.abs(polarity));
          contact.position.y = top + 0.06;
          contact.material.color.lerpColors(neutral, color, strength);
          contact.material.emissive.copy(color);
          contact.material.emissiveIntensity = 0.55 * strength;
        });
        for (const {shaft, head} of arrows) {
          shaft.visible = head.visible = Math.abs(field) > 0.005;
          shaft.scale.y = 0.28 + 1.6 * Math.abs(field);
          shaft.position.y = top + 0.2 + shaft.scale.y / 2;
          head.position.y = top + 0.2 + (field > 0 ? shaft.scale.y + 0.10 : -0.10);
          head.rotation.z = field > 0 ? 0 : Math.PI;
        }
        const carrierType = sign < 0 ? -1 : 1;
        phase = (phase + seconds * carrierType * 0.75 * Math.sqrt(current) + 1) % 1;
        carriers.forEach((carrier, i) => {
          const progress = (phase + ((i * 0.61803) % 1)) % 1;
          const edge = 0.66 * field * Math.sqrt(current);
          carrier.position.set(-2.22 + 4.44 * progress, top + 0.11, ((i % 5) - 2) * 0.25 + edge);
          carrier.material.color.copy(carrierType < 0 ? blue : pink);
          carrier.material.emissive.copy(carrier.material.color);
          carrier.material.emissiveIntensity = 0.22;
        });
        return current > 0;
      };
      break;
    }
    case 'single-electron': {
      box(0x514068, [0, -0.83, 0], [6.8, 0.34, 4.1]);
      for (const x of [-2.15, 2.15]) box(0xabaabf, [x, -0.09, 0.28], [1.67, 1.08, 1.68]);
      const barriers = [-1.14, 1.14].map(x => box(0xf1c198, [x, -0.09, 0.28], [0.27, 1.08, 1.53]));
      const island = box(0xb29af6, [0, -0.09, 0.28], [1.77, 1.08, 1.59]);
      const gate = box(0xfa9ed2, [0, -0.2, -1.35], [2.05, 0.76, 0.65]);
      box(0x745798, [0, -0.73, -0.4], [1.3, 0.21, 1.65]);
      const electron = dot(0xc2ffe9, 0.16);
      electron.material.emissive.setHex(0x52f9c0);
      electron.material.emissiveIntensity = 0.9;
      update = ([conductance, gateCharge], seconds) => {
        island.material.emissive.setHex(0x84c9f9);
        island.material.emissiveIntensity = 0.95 * conductance;
        gate.material.emissive.setHex(0xf688bd);
        gate.material.emissiveIntensity = 0.65 * gateCharge;
        for (const barrier of barriers) {
          barrier.material.emissive.setHex(0xbb7d55);
          barrier.material.emissiveIntensity = 0.52 * (1 - conductance);
        }
        phase = (phase + seconds * 0.85 * Math.sqrt(conductance)) % 1;
        electron.visible = conductance > 0.035;
        electron.position.set(-2.66 + 5.32 * phase, 0.64 + 0.32 * Math.sin(Math.PI * phase), 0.28);
        electron.scale.setScalar(0.08 + 0.085 * Math.sqrt(conductance));
        return electron.visible;
      };
      break;
    }
    case 'ring': {
      box(0x514068, [0, -0.83, 0], [6.6, 0.38, 6.6]);
      const nodes = Array.from({ length: 11 }, () => ({
        socket: box(0x6f689c, [0, -0.51, 0], [0.84, 0.25, 0.84]),
        output: box(0x9b7fdb, [0, 0, 0], [0.53, 1, 0.53]),
        trace: box(0x8390bf, [0, -0.59, 0], [1, 0.10, 0.15]),
      }));
      const low = new Color(0x9b7fdb);
      const high = new Color(0xa1f7d2);
      const radius = 2.32;
      let visibleStages = 0;
      update = ([count, frequency, supply], seconds) => {
        const stages = 3 + 2 * Math.round((count - 3) / 2);
        if (stages !== visibleStages) {
          nodes.forEach(({socket, output, trace}, index) => {
            socket.visible = output.visible = trace.visible = index < stages;
            if (!socket.visible) return;
            const angle = 2 * Math.PI * index / stages;
            const next = angle + 2 * Math.PI / stages;
            const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
            const dx = radius * Math.cos(next) - x, dz = radius * Math.sin(next) - z;
            socket.position.set(x, -0.51, z);
            output.position.set(x, 0, z);
            trace.position.set(x + dx / 2, -0.59, z + dz / 2);
            trace.scale.x = Math.hypot(dx, dz);
            trace.rotation.y = Math.atan2(-dz, dx);
          });
          visibleStages = stages;
        }
        const displayRate = 0.13 + 0.66 * Math.log1p(frequency) / Math.log1p(241);
        phase = (phase + seconds * displayRate) % 1;
        for (let i = 0; i < stages; i++) {
          const {output, trace} = nodes[i];
          const delay = phase - i / (2 * stages) + (i % 2) * 0.5;
          const level = 0.5 + 0.5 * Math.tanh(0.8 * stages * Math.sin(2 * Math.PI * delay));
          output.scale.y = 0.15 + 1.68 * level * supply / 3.3;
          output.position.y = -0.38 + output.scale.y / 2;
          output.material.color.lerpColors(low, high, level);
          output.material.emissive.copy(high);
          output.material.emissiveIntensity = 0.44 * level;
          trace.material.emissive.copy(high);
          trace.material.emissiveIntensity = 0.28 * level;
        }
        return true;
      };
      break;
    }
  }

  return {
    group, update,
    dispose() {
      cube.dispose();
      sphere.dispose();
      cone.dispose();
      materials.forEach(material => material.dispose());
    },
  };
}
