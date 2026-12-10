import {
  BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial,
} from 'three';
import { inversionProfile, type DeviceKind } from './device-geometry';

const colors = {
  p: 0x8e527d, n: 0x596cae, depletion: 0xbb84e8,
  contact: 0x8496bd, gate: 0x9c77c6, oxide: 0xf0c783, inversion: 0xe3bfff,
};

export function createDeviceMesh(kind: DeviceKind) {
  const group = new Group();
  const cube = new BoxGeometry(1, 1, 1);
  const materials = new Map<number, MeshStandardMaterial>();

  function material(color: number) {
    let found = materials.get(color);
    if (found) return found;
    found = new MeshStandardMaterial({ color, roughness: 0.8, flatShading: true });
    materials.set(color, found);
    return found;
  }

  function box(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new Mesh(cube, material(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    group.add(mesh);
    return mesh;
  }

  let update: (values: readonly number[]) => void;
  let channel: BufferGeometry | undefined;

  if (kind === 'pn') {
    const left = box(colors.p, 0, 0, 0, 1, 1.25, 3);
    const right = box(colors.n, 0, 0, 0, 1, 1.25, 3);
    const band = box(colors.depletion, 0, 0, 0, 1, 1.27, 3.02);
    const junction = box(0xf6dbff, 0, 0, 0, 0.016, 1.28, 3.03);
    update = ([p, n]) => {
      const pWidth = 3 * p;
      const nWidth = 3 * n;
      left.scale.x = 3 - pWidth;
      left.position.x = -(3 + pWidth) / 2;
      right.scale.x = 3 - nWidth;
      right.position.x = (3 + nWidth) / 2;
      band.scale.x = pWidth + nWidth;
      band.position.x = (nWidth - pWidth) / 2;
      junction.visible = pWidth + nWidth > 0.016;
    };
  } else if (kind === 'mosfet') {
    box(colors.p, 0, -0.32, 0, 6, 1.42, 3.05);
    for (const x of [-2.3, 2.3]) {
      box(colors.n, x, 0.18, 0, 1.4, 0.42, 3.09);
      box(colors.contact, x, 0.51, -0.1, 1.04, 0.24, 1.85);
    }
    box(colors.oxide, 0, 0.44, -0.16, 3.2, 0.1, 2.76);
    box(colors.gate, 0, 0.74, -0.16, 3.2, 0.5, 2.7);
    channel = channelGeometry();
    const strip = new Mesh(channel, material(colors.inversion));
    strip.frustumCulled = false;
    group.add(strip);
    update = ([source, drain]) => {
      strip.visible = source > 0.001;
      if (strip.visible) updateChannel(strip.geometry, inversionProfile(source, drain));
    };
  } else {
    box(colors.p, 0, -0.27, 0, 6, 1.48, 3.08);
    const depletion = box(colors.depletion, 0, 0, 0, 4.6, 0.85, 3.105);
    const carrierSheet = box(colors.inversion, 0, 0.476, 0, 4.6, 0.035, 3.12);
    const oxide = box(colors.oxide, 0, 0, -0.16, 4.6, 0.12, 2.75);
    const gate = box(colors.gate, 0, 0, -0.16, 4.6, 0.37, 2.75);
    update = ([depth, oxideNm, sheet]) => {
      const height = depth * 0.9;
      depletion.visible = height > 0.002;
      depletion.scale.y = height;
      depletion.position.y = 0.47 - height / 2;
      oxide.scale.y = oxideNm * 0.018;
      oxide.position.y = 0.47 + oxide.scale.y / 2;
      gate.position.y = 0.47 + oxide.scale.y + gate.scale.y / 2;
      carrierSheet.visible = sheet > 0.03;
      carrierSheet.scale.y = 0.035 * sheet;
    };
  }

  return {
    group, update,
    dispose: () => {
      cube.dispose();
      channel?.dispose();
      materials.forEach(value => value.dispose());
    },
  };
}

function channelGeometry() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(17 * 4 * 3), 3));
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, a, c, d);
  const indices: number[] = [];
  for (let i = 0; i < 16; i++) {
    const a = 4 * i;
    const b = a + 4;
    quad(a, a + 1, b + 1, b);         // Front cut face.
    quad(a + 2, b + 2, b + 3, a + 3); // Rear cut face.
    quad(a, b, b + 2, a + 2);         // Top.
    quad(a + 1, a + 3, b + 3, b + 1); // Bottom.
  }
  quad(0, 2, 3, 1);
  quad(64, 65, 67, 66);
  geometry.setIndex(indices);
  return geometry;
}

function updateChannel(geometry: BufferGeometry, profile: number[]) {
  const points = geometry.getAttribute('position');
  for (const [index, charge] of profile.entries()) {
    const x = -1.6 + 3.2 * index / 16;
    const top = 0.392;
    const bottom = top - 0.64 * charge;
    points.setXYZ(4 * index, x, top, 1.56);
    points.setXYZ(4 * index + 1, x, bottom, 1.56);
    points.setXYZ(4 * index + 2, x, top, -1.56);
    points.setXYZ(4 * index + 3, x, bottom, -1.56);
  }
  points.needsUpdate = true;
  geometry.computeVertexNormals();
}
