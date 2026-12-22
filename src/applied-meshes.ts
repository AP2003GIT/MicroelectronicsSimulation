import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group,
  Line, LineBasicMaterial, Mesh, MeshStandardMaterial, Points, PointsMaterial, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import type { AppliedKind } from './device-geometry';
import type { Result } from './models';

type Point = [number, number, number];
const cycle = 2 * Math.PI;
const blue = 0x85baff;
const pink = 0xefa4c9;
const mint = 0xa7efd3;
const violet = 0xb4a1ee;
const amber = 0xf7c18a;
const metal = 0xadb6ca;

export function appliedCircuitValues(kind: AppliedKind, { metrics: m }: Result): number[] {
  switch (kind) {
    case 'zener': return [m['current'] / 90];
    case 'varactor': return [m['width'], m['resonance']];
    case 'solar': return [m['lightFraction'], m['current'] / 43.2];
    case 'jfet': return [m['sourceOpening'], m['drainOpening'], m['current'] / 15];
    case 'thermistor': return [(m['temperature'] + 25) / 155];
    case 'four-probe': return [m['spacing'], m['probeCurrent'] / 2, Math.tanh(m['sensed'] / 18), m['filmThickness'] / 400];
    case 'thin-film': return [m['filmThickness'] / 800, m['reflection'] / 100, m['wavelength']];
    case 'quantum-dot': return [m['radius'], m['mode']];
    case 'rc-filter': return [m['linearGain'], m['phase'], m['frequencyExponent'], m['amplitude'] / 5];
    case 'nand': return [m['pA'], m['pB'], m['nA'], m['nB'], m['outputRatio']];
    case 'mems': return [m['offsetRatio'], m['gap']];
    case 'sram': return [m['qRatio'], m['qbRatio'], m['wordLine'], m['bitlineRatio']];
    case 'common-source': return [Math.max(0, m['gateRatio']), m['drainRatio'], m['channel']];
    case 'drude': return [m['field'], m['currentRatio']];
    case 'strain-bridge': return [m['strainRatio'], Math.tanh(m['bridgeOutput'] / 10)];
  }
}

export function createAppliedMesh(kind: AppliedKind) {
  const group = new Group();
  const cube = new BoxGeometry(1, 1, 1);
  const sphere = new SphereGeometry(1, 20, 14);
  const cylinder = new CylinderGeometry(1, 1, 1, 16);
  const cone = new ConeGeometry(1, 1, 16);
  const ring = new TorusGeometry(1, 0.025, 6, 42);
  const geometries: BufferGeometry[] = [cube, sphere, cylinder, cone, ring];
  const materials: Array<MeshStandardMaterial | LineBasicMaterial | PointsMaterial> = [];
  const color = new Color();
  const up = new Vector3(0, 1, 0);

  function shape(geometry: BufferGeometry, tint: number, position: Point, size: Point) {
    const material = new MeshStandardMaterial({ color: tint, roughness: 0.74 });
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(...size);
    group.add(mesh);
    materials.push(material);
    return mesh;
  }

  const box = (tint: number, position: Point, size: Point) => shape(cube, tint, position, size);
  const dot = (tint: number, radius: number) => shape(sphere, tint, [0, 0, 0], [radius, radius, radius]);
  const board = (width = 6.3, depth = 3.5) => box(0x554366, [0, -0.86, 0], [width, 0.37, depth]);
  const travel = (index: number, count: number) => (phase + index / count) % 1;

  function rod(tint: number, start: Point, end: Point, radius = 0.055) {
    const difference = new Vector3(end[0] - start[0], end[1] - start[1], end[2] - start[2]);
    const direction = shape(cylinder, tint, [
      (start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2,
    ], [radius, difference.length(), radius]);
    direction.quaternion.setFromUnitVectors(up, difference.normalize());
    return direction;
  }

  function strip(tint: number, x: number, z: number, width: number, depth: number) {
    return box(tint, [x, -0.59, z], [width, 0.11, depth]);
  }

  const illuminate = (mesh: Mesh<BufferGeometry, MeshStandardMaterial>, tint: number, brightness: number) => {
    mesh.material.emissive.setHex(tint);
    mesh.material.emissiveIntensity = brightness;
  };

  function voltagePost(post: Mesh<BufferGeometry, MeshStandardMaterial>, voltage: number, tint: number) {
    post.scale.y = 0.08 + 1.72 * voltage;
    post.position.y = -0.54 + post.scale.y / 2;
    illuminate(post, tint, 0.75 * voltage);
  }

  let phase = 0;
  function advance(seconds: number, rate: number) {
    phase = (phase + 1 + seconds * rate) % 1;
  }

  let update: (values: readonly number[], seconds: number) => boolean;
  switch (kind) {
    case 'zener': {
      board();
      box(0xad80da, [-1.16, 0, 0], [2.31, 1.31, 2.8]);
      box(0x577abf, [1.16, 0, 0], [2.31, 1.31, 2.8]);
      for (const end of [-1, 1]) box(metal, [end * 2.49, 0, 0], [0.31, 1.31, 2.8]);
      const junction = box(amber, [0, 0.02, 0], [0.16, 1.34, 2.83]);
      const carriers = Array.from({ length: 13 }, () => dot(mint, 0.092));
      update = ([current], seconds) => {
        const strength = Math.sqrt(Math.abs(current));
        junction.material.color.setHex(current > 0 ? mint : amber);
        illuminate(junction, current > 0 ? mint : amber, strength * 1.6);
        advance(seconds, Math.sign(current) * (0.24 + strength));
        carriers.forEach((carrier, i) => {
          carrier.visible = i < 14 * strength;
          carrier.position.set(-2.32 + 4.64 * travel(i, carriers.length), 0.76, ((i % 3) - 1) * 0.65);
          illuminate(carrier, mint, 0.6);
        });
        return strength > 0;
      };
      break;
    }
    case 'varactor': {
      board(6.6);
      const pSide = box(0xad80da, [0, 0, 0], [1, 1.22, 2.8]);
      const nSide = box(0x577abf, [0, 0, 0], [1, 1.22, 2.8]);
      const depletion = box(0xc7a9f4, [0, 0, 0], [1, 1.23, 2.83]);
      for (const sign of [-1, 1]) {
        box(metal, [sign * 2.63, 0, 0], [0.3, 1.21, 2.8]);
        rod(metal, [sign * 2.65, 0.25, 0], [sign * 3.15, 0.25, 0], 0.075);
      }
      update = ([width, resonance], seconds) => {
        depletion.scale.x = 1.13 * width;
        pSide.scale.x = nSide.scale.x = 2.48 - depletion.scale.x / 2;
        pSide.position.x = -(depletion.scale.x + pSide.scale.x) / 2;
        nSide.position.x = (depletion.scale.x + nSide.scale.x) / 2;
        advance(seconds, 0.18 + Math.log1p(resonance / 100) * 0.34);
        illuminate(depletion, violet, 0.22 + 0.17 * Math.sin(cycle * phase));
        return true;
      };
      break;
    }
    case 'solar': {
      board(6.15, 4.3);
      box(0x3c5488, [0, -0.22, 0], [5.45, 0.89, 3.75]);
      box(0x587bbf, [0, 0.26, 0], [5.45, 0.18, 3.75]);
      for (let i = -3; i <= 3; i++) box(metal, [0, 0.39, 0.49 * i], [5.38, 0.075, 0.034]);
      for (const x of [-1.63, 1.63]) box(metal, [x, 0.4, 0], [0.09, 0.09, 3.72]);
      const contact = box(mint, [2.5, 0.41, 0], [0.29, 0.12, 3.72]);
      const photons = Array.from({ length: 24 }, () => dot(0xf7db91, 0.085));
      update = ([light, current], seconds) => {
        advance(seconds, 0.74);
        contact.material.color.setHex(current > 0.01 ? mint : metal);
        illuminate(contact, mint, current * 1.35);
        photons.forEach((photon, i) => {
          const progress = travel(i, photons.length);
          photon.visible = light > 0 && i < 2 + light * 22;
          photon.position.set(-2.15 + (i % 6) * 0.8 + (1 - progress) * 0.4, 0.45 + (1 - progress) * 2.0, -1.25 + Math.floor(i / 6) * 0.78);
          illuminate(photon, 0xf7db91, 0.6);
        });
        return light > 0;
      };
      break;
    }
    case 'jfet': {
      board(6.6, 3.9);
      for (const side of [-1, 1]) {
        box(0xa67ccf, [0, -0.23, side * 1.32], [4.5, 0.83, 0.49]);
        box(metal, [side * 2.45, -0.19, 0], [0.54, 0.95, 2.59]);
      }
      const slices = Array.from({ length: 15 }, (_, i) => {
        const x = -2.17 + 4.34 * i / 14;
        return {
          channel: box(blue, [x, -0.25, 0], [0.296, 0.79, 1]),
          depleted: [-1, 1].map(sign => box(0xd6a3ef, [x, -0.25, sign], [0.296, 0.79, 1])),
        };
      });
      const electrons = Array.from({ length: 8 }, () => dot(0xc5f9ff, 0.10));
      update = ([source, drain, current], seconds) => {
        slices.forEach(({ channel, depleted }, i) => {
          const ratio = i / 14;
          const width = Math.max(0, (1 - ratio) * source + ratio * drain) * 2.15;
          channel.visible = width > 0.006;
          channel.scale.z = width;
          depleted.forEach((side, j) => {
            side.scale.z = 1.08 - width / 2;
            side.position.z = (j === 0 ? -1 : 1) * (width / 2 + side.scale.z / 2);
          });
        });
        advance(seconds, 0.27 + Math.sqrt(current) * 0.8);
        electrons.forEach((electron, i) => {
          electron.visible = current > 0 && i < 2 + 6 * Math.sqrt(current);
          electron.position.set(-2.16 + 4.32 * travel(i, electrons.length), 0.27, 0);
          illuminate(electron, blue, 0.8);
        });
        return current > 0;
      };
      break;
    }
    case 'thermistor': {
      board(5.5, 3.6);
      for (const side of [-1, 1]) {
        strip(metal, side * 1.64, 0, 1.22, 1.15);
        rod(metal, [side * 1.7, -0.52, 0], [side * 1.15, -0.51, 0], 0.092);
        rod(metal, [side * 1.15, -0.51, 0], [side * 0.61, 0.1, 0], 0.092);
      }
      const bead = shape(sphere, 0xb4a1ee, [0, 0.28, 0], [0.96, 0.73, 0.75]);
      const halos = Array.from({ length: 3 }, () => {
        const halo = shape(ring, amber, [0, 0.28, 0], [1, 1, 1]);
        halo.rotation.x = Math.PI / 2;
        halo.material.transparent = true;
        halo.material.depthWrite = false;
        return halo;
      });
      const cold = new Color(0x87bbf4);
      const hot = new Color(0xf2a37e);
      update = ([temperature], seconds) => {
        color.lerpColors(cold, hot, temperature);
        bead.material.color.copy(color);
        bead.material.emissive.copy(color);
        bead.material.emissiveIntensity = 0.24 + 0.34 * temperature;
        advance(seconds, 0.37);
        halos.forEach((halo, i) => {
          const spread = travel(i, halos.length);
          halo.scale.setScalar(1.02 + 1.22 * spread);
          halo.material.color.copy(color);
          halo.material.emissive.copy(color);
          halo.material.emissiveIntensity = 0.43;
          halo.material.opacity = (1 - spread) * (0.28 + 0.29 * temperature);
        });
        return true;
      };
      break;
    }
    case 'four-probe': {
      board(6.5, 3.5);
      const film = box(violet, [0, -0.61, 0], [6.01, 0.1, 3.05]);
      const probes = Array.from({ length: 4 }, (_, i) => ({
        stem: shape(cylinder, metal, [0, 0.64, 0], [0.115, 1.23, 0.115]),
        tip: shape(cone, metal, [0, 0, 0], [0.115, 0.33, 0.115]),
        collar: shape(cylinder, i === 0 || i === 3 ? amber : violet, [0, 1.23, 0], [0.22, 0.3, 0.22]),
      }));
      for (const { tip } of probes) tip.rotation.z = Math.PI;
      const fields = [-1, 1].map(() => {
        const glow = shape(ring, pink, [0, -0.46, 0], [1, 1, 1]);
        glow.rotation.x = Math.PI / 2;
        glow.material.transparent = true;
        glow.material.depthWrite = false;
        return glow;
      });
      update = ([spacing, current, voltage, thickness], seconds) => {
        const pitch = 0.63 + 0.90 * (spacing - 0.25) / 1.75;
        film.scale.y = 0.075 + 0.27 * thickness;
        film.position.y = -0.675 + film.scale.y / 2;
        const top = film.position.y + film.scale.y / 2;
        probes.forEach(({ stem, tip, collar }, i) => {
          const x = (i - 1.5) * pitch;
          stem.position.set(x, top + 0.87, 0);
          tip.position.set(x, top + 0.16, 0);
          collar.position.set(x, top + 1.49, 0);
          const signal = i === 0 || i === 3 ? current : voltage;
          const polarity = (i < 2 ? signal : -signal) >= 0 ? pink : blue;
          tip.material.color.setHex(Math.abs(signal) < 0.005 ? metal : polarity);
          illuminate(tip, polarity, Math.sqrt(Math.abs(signal)) * 0.75);
        });
        advance(seconds, 0.42 + Math.abs(current) * 0.5);
        fields.forEach((field, i) => {
          const progress = i === 0 ? phase : 1 - phase;
          const tint = (i === 0 ? current : -current) >= 0 ? pink : blue;
          field.visible = Math.abs(current) > 0;
          field.position.set((i === 0 ? -1.5 : 1.5) * pitch, top + 0.04, 0);
          field.scale.setScalar(0.12 + 0.57 * progress);
          field.material.color.setHex(tint);
          field.material.opacity = Math.sqrt(Math.abs(current)) * (1 - progress) * 0.85;
          illuminate(field, tint, 0.85);
        });
        return Math.abs(current) > 0;
      };
      break;
    }
    case 'thin-film': {
      board(6.2);
      box(0x547196, [0, -0.22, 0], [5.58, 0.91, 3.15]);
      const film = box(violet, [0, 0.42, 0], [5.58, 0.25, 3.15]);
      const streams = [-0.97, 0.0, 0.98].map(x => ({
        x, dots: Array.from({ length: 7 }, () => dot(0xf2db9e, 0.093)),
      }));
      update = ([thickness, reflection, wavelength], seconds) => {
        film.visible = thickness > 0;
        film.scale.y = 0.036 + thickness * 0.89;
        film.position.y = 0.235 + film.scale.y / 2;
        const top = film.visible ? 0.235 + film.scale.y : 0.235;
        color.setHSL(0.74 * Math.max(0, Math.min(1, (650 - wavelength) / 250)), 0.91, 0.66);
        advance(seconds, 0.63);
        streams.forEach(({ x, dots }, stream) => {
          const intensity = [1, reflection, 1 - reflection][stream];
          const brightness = Math.sqrt(Math.max(0, intensity));
          dots.forEach((photon, i) => {
            const distance = travel(i, dots.length);
            photon.visible = brightness > 0.028 && i < 1 + 7 * brightness;
            const height = stream === 0 ? top + 1.75 * (1 - distance)
              : stream === 1 ? top + 1.75 * distance : top - (top + 0.64) * distance;
            photon.position.set(x, height, stream === 2 ? 1.60 : 0.55);
            photon.scale.setScalar((0.08 + 0.039 * brightness) * brightness);
            photon.material.color.copy(color);
            photon.material.emissive.copy(color);
            photon.material.emissiveIntensity = 0.82;
          });
        });
        return true;
      };
      break;
    }
    case 'quantum-dot': {
      const cloud = new Group();
      group.add(cloud);
      const shell = shape(sphere, 0xc9b1f4, [0, 0, 0], [1, 1, 1]);
      shell.material.transparent = true;
      shell.material.opacity = 0.15;
      shell.material.depthWrite = false;
      cloud.add(shell);
      const count = 960;
      const points = new BufferGeometry();
      const positions = new Float32BufferAttribute(new Float32Array(3 * count), 3);
      const material = new PointsMaterial({ color: 0xa4e2fa, size: 0.046, transparent: true, opacity: 0.65, depthWrite: false });
      points.setAttribute('position', positions);
      cloud.add(new Points(points, material));
      geometries.push(points);
      materials.push(material);
      let previousMode = 0;
      update = ([radius, mode], seconds) => {
        const n = Math.round(mode);
        if (previousMode !== n) {
          const k = cycle * n;
          for (let i = 0; i < count; i++) {
            const quantile = (i * 0.754877666 + 0.37) % 1;
            let low = 0, high = 1;
            // Invert the CDF of the radial probability distribution on [0, R].
            for (let step = 0; step < 15; step++) {
              const mid = (low + high) / 2;
              if (mid - Math.sin(k * mid) / k < quantile) low = mid;
              else high = mid;
            }
            const r = (low + high) / 2;
            const y = 1 - 2 * (i + 0.5) / count;
            const angle = i * 2.399963;
            const xy = Math.sqrt(1 - y * y);
            positions.setXYZ(i, r * xy * Math.cos(angle), r * y, r * xy * Math.sin(angle));
          }
          positions.needsUpdate = true;
          points.computeBoundingSphere();
          previousMode = n;
        }
        const size = 0.86 + 1.12 * (radius - 1.5) / 13.5;
        cloud.scale.setScalar(size);
        cloud.position.y = -0.96 + size;
        advance(seconds, 0.10);
        cloud.rotation.y = cycle * phase;
        return true;
      };
      break;
    }
    case 'rc-filter': {
      board(6.7, 4.25);
      strip(metal, -1.77, 0, 2.37, 0.14);
      strip(metal, 1.78, 0, 2.35, 0.14);
      box(0xe8bd84, [-1.02, -0.34, 0], [1.52, 0.51, 0.62]);
      for (const x of [-1.53, -1.27, -0.72]) box(0x9b6e76, [x, -0.32, 0], [0.08, 0.52, 0.63]);
      for (const x of [1.06, 1.28]) box(0x8badd4, [x, -0.27, 0], [0.09, 0.62, 1.0]);
      const waves = [0xe8acd7, 0x8ce2db].map(tint => {
        const geometry = new BufferGeometry();
        const positions = new Float32BufferAttribute(new Float32Array(64 * 3), 3);
        const material = new LineBasicMaterial({ color: tint });
        geometry.setAttribute('position', positions);
        const trace = new Line(geometry, material);
        trace.frustumCulled = false;
        group.add(trace);
        geometries.push(geometry);
        materials.push(material);
        return positions;
      });
      update = ([gain, lag, frequency, amplitude], seconds) => {
        advance(seconds, 0.29 + 0.46 * (frequency - 1) / 5);
        waves.forEach((positions, signal) => {
          const scale = 1.16 * amplitude * (signal === 0 ? 1 : gain);
          for (let i = 0; i < positions.count; i++) {
            const fraction = i / (positions.count - 1);
            const value = scale * Math.sin(cycle * (phase - fraction * 1.55) + (signal === 0 ? 0 : lag));
            positions.setXYZ(i, -2.68 + 5.36 * fraction, 1.16 + value, signal === 0 ? -0.63 : 0.86);
          }
          positions.needsUpdate = true;
        });
        return true;
      };
      break;
    }
    case 'nand': {
      board(6.45, 4.7);
      strip(metal, 0, -1.70, 3.45, 0.15);
      strip(metal, 0.49, -0.16, 4.42, 0.16);
      strip(metal, 0, 1.79, 3.45, 0.15);
      strip(metal, 0, 0.83, 0.14, 1.94);
      const branches = [
        strip(pink, -1.38, -0.93, 0.61, 1.50), strip(pink, 1.38, -0.93, 0.61, 1.50),
        strip(blue, 0, 0.33, 0.61, 0.85), strip(blue, 0, 1.34, 0.61, 0.85),
      ];
      const output = box(mint, [2.57, 0, -0.16], [0.36, 1, 0.36]);
      update = ([pA, pB, nA, nB, level], seconds) => {
        advance(seconds, 0.53);
        [pA, pB, nA, nB].forEach((strength, i) => {
          const branch = branches[i];
          branch.scale.y = 0.12 + 0.58 * strength;
          branch.position.y = -0.61 + branch.scale.y / 2;
          illuminate(branch, i < 2 ? pink : blue, strength * (0.75 + 0.32 * Math.sin(cycle * phase)));
        });
        output.scale.y = 0.08 + 1.87 * level;
        output.position.y = -0.52 + output.scale.y / 2;
        illuminate(output, mint, 0.55 * level);
        return true;
      };
      break;
    }
    case 'mems': {
      board(6.6, 4.7);
      const proofMass = box(violet, [0, -0.11, 0], [2.0, 0.74, 1.72]);
      const electrodes = [-1, 1].map(side => box(blue, [side * 2.05, -0.11, 0], [0.28, 0.74, 2.45]));
      const springs = [-1, 1].map(side => {
        box(metal, [0, -0.31, side * 2.01], [0.92, 0.32, 0.35]);
        const geometry = new BufferGeometry();
        const points = new Float32BufferAttribute(new Float32Array(12 * 3), 3);
        geometry.setAttribute('position', points);
        const material = new LineBasicMaterial({ color: amber });
        const spring = new Line(geometry, material);
        spring.frustumCulled = false;
        group.add(spring);
        geometries.push(geometry);
        materials.push(material);
        return { side, points };
      });
      update = ([offsetRatio, restGap]) => {
        const gap = 0.44 + restGap * 0.21;
        const offset = offsetRatio * gap;
        proofMass.position.x = offset;
        electrodes.forEach((electrode, index) => { electrode.position.x = (index * 2 - 1) * (1.14 + gap); });
        springs.forEach(({ side, points }) => {
          for (let index = 0; index < points.count; index++) {
            const progress = index / (points.count - 1);
            const zigzag = index === 0 || index === points.count - 1 ? 0 : (index % 2 ? 0.21 : -0.21);
            points.setXYZ(index, offset * (1 - progress) + zigzag, 0, side * (0.86 + 0.98 * progress));
          }
          points.needsUpdate = true;
        });
        return false;
      };
      break;
    }
    case 'sram': {
      board(6.7, 4.5);
      const branches = [-1, 1].map(side => {
        const x = side * 1.12;
        const tint = side < 0 ? mint : blue;
        strip(metal, side * 2.65, 0, 0.14, 3.8);
        strip(metal, (x + side * 2.65) / 2, 0, 1.52, 0.15);
        strip(metal, x, 0, 0.16, 3.15);
        box(pink, [x, -0.4, -1.15], [0.64, 0.31, 0.55]);
        box(blue, [x, -0.4, 1.15], [0.64, 0.31, 0.55]);
        rod(tint, [x, -0.35, 0.12 * side], [-x, -0.35, 0.84 * side]);
        const data = box(tint, [x, 0, 0], [0.42, 1, 0.42]);
        data.userData['part'] = side < 0 ? 'q' : 'qb';
        return {
          tint, data,
          access: box(amber, [side * 2, -0.34, 0], [0.52, 0.4, 0.66]),
        };
      });
      const wordLine = box(amber, [0, -0.44, -1.8], [4.65, 0.18, 0.13]);
      const sense = dot(mint, 0.15);
      sense.position.set(0, -0.27, 1.64);
      update = ([q, qb, word, difference]) => {
        branches.forEach(({ tint, data, access }, i) => {
          voltagePost(data, i === 0 ? q : qb, tint);
          illuminate(access, amber, word * 0.85);
        });
        const tint = difference < 0 ? blue : mint;
        sense.position.x = difference * 1.7;
        sense.material.color.setHex(tint);
        illuminate(sense, tint, Math.abs(difference));
        illuminate(wordLine, amber, 0.8 * word);
        return false;
      };
      break;
    }
    case 'common-source': {
      board(6.5, 4.1);
      strip(metal, -1.55, 0.47, 2.51, 0.13);
      strip(metal, 1.43, -0.49, 2.49, 0.13);
      strip(metal, 0.4, -1.05, 0.13, 1.46);
      const resistor = box(amber, [0.4, -0.36, -1.11], [0.62, 0.43, 1.24]);
      box(violet, [0, -0.42, 0], [1.21, 0.38, 1.06]);
      const channel = box(blue, [0.18, -0.19, 0], [0.57, 0.10, 0.92]);
      const gate = box(pink, [-2.44, 0, 0.47], [0.38, 1, 0.38]);
      const drain = box(mint, [2.47, 0, -0.49], [0.38, 1, 0.38]);
      update = ([gateVoltage, drainVoltage, open]) => {
        voltagePost(gate, gateVoltage, pink);
        voltagePost(drain, drainVoltage, mint);
        channel.scale.x = 0.06 + 0.64 * open;
        illuminate(channel, blue, open);
        illuminate(resistor, amber, 0.62 * (1 - drainVoltage));
        return false;
      };
      break;
    }
    case 'drude': {
      board(6.6, 4.5);
      box(violet, [0, -0.37, 0], [5.62, 0.58, 2.71]);
      const electrons = Array.from({ length: 24 }, () => dot(blue, 0.097));
      const arrows = [amber, mint].map((tint, i) => {
        const z = i === 0 ? -1.57 : 1.57;
        return { z, shaft: box(tint, [0, 0.48, z], [1, 0.09, 0.09]),
          head: shape(cone, tint, [0, 0.48, z], [0.17, 0.34, 0.17]) };
      });
      update = ([field, current]) => {
        electrons.forEach((electron, i) => {
          electron.position.set(-2.22 + (i % 8) * 0.63 - 0.27 * current, 0.08, -0.85 + Math.floor(i / 8) * 0.85);
          illuminate(electron, blue, 0.4 + 0.4 * Math.abs(current));
        });
        arrows.forEach(({ z, shaft, head }, i) => {
          const length = 2.21 * (i === 0 ? field : current);
          shaft.visible = head.visible = Math.abs(length) > 0.1;
          shaft.scale.x = Math.abs(length);
          shaft.position.x = length / 2;
          head.rotation.z = -Math.sign(length) * Math.PI / 2;
          head.position.set(length, 0.48, z);
        });
        return false;
      };
      break;
    }
    case 'strain-bridge': {
      board(6.4, 4.85);
      strip(metal, 0, -1.75, 3.9, 0.16);
      strip(metal, 0, 1.75, 3.9, 0.16);
      for (const x of [-1.63, 1.63]) strip(metal, x, 0, 0.13, 3.5);
      const gauge = box(amber, [1.63, -0.38, 0.91], [0.59, 0.37, 1.15]);
      for (const [x, z] of [[-1.63, -0.91], [-1.63, 0.91], [1.63, -0.91]]) {
        box(blue, [x, -0.38, z], [0.59, 0.37, 1.15]);
      }
      strip(metal, 0, 0, 3.25, 0.14);
      const meter = box(violet, [0, -0.25, 0], [1.48, 0.56, 0.69]);
      const pointer = dot(mint, 0.14);
      update = ([strain, signal]) => {
        gauge.scale.z = 1.15 + 0.36 * strain;
        illuminate(gauge, amber, 0.2 + 0.66 * Math.abs(strain));
        const tint = signal < 0 ? pink : mint;
        illuminate(meter, tint, 0.7 * Math.abs(signal));
        pointer.position.set(0.61 * signal, 0.1, 0);
        pointer.material.color.setHex(tint);
        return false;
      };
      break;
    }
  }

  return {
    group, update,
    dispose() {
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
    },
  };
}
