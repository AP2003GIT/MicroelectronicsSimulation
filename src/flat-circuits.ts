import type { CircuitKind } from './device-geometry';
import { Diagram, fraction, spectralColor, tone, type XY } from './flat-diagram';
import { formatNumber, type Result } from './models';

type CircuitDiagram = (diagram: Diagram, result: Result, time: number) => void;

function switchSymbol(d: Diagram, x: number, y: number, enabled: number, color: string, label: string) {
  const stroke = enabled > 0 ? color : tone.wire;
  d.path([[x, y - 21], [x, y - 12]], tone.wire);
  d.path([[x, y - 12], [x, y + 12]], stroke, 3 + 4 * fraction(enabled));
  d.path([[x, y + 12], [x, y + 21]], tone.wire);
  d.path([[x - 11, y - 10], [x - 11, y + 10]], color, 2);
  d.label(label, x + 20, y, color);
}

function outputLevel(d: Diagram, from: XY, value: number) {
  d.path([from, [451, from[1]]], tone.wire);
  d.circle(451, from[1], 4, tone.green);
  d.box(474, 33, 18, 152, tone.grid, 7);
  const fill = 148 * fraction(value);
  d.box(477, 183 - fill, 12, fill, tone.green, 5);
  d.label('VOUT', 483, 206, tone.green);
}

function verticalResistor(d: Diagram, x: number, top: number, bottom: number, color: string, width = 8) {
  const points: XY[] = [[x, top]];
  for (let i = 1; i < 8; i++) {
    points.push([x + (i % 2 ? -width : width), top + (bottom - top) * i / 8]);
  }
  points.push([x, bottom]);
  d.path(points, color, 3);
}

const circuitDiagrams: Record<CircuitKind, CircuitDiagram> = {
  schottky(d, { metrics: m }) {
    d.box(78, 60, 96, 103, '#9aabba', 5);
    d.box(174, 60, 307, 103, '#606cbe', 5);
    d.box(174, 60, 307 * fraction(m['crossSectionRatio']), 103, tone.purple);
    d.path([[174, 53], [174, 170]], tone.ink, 1.5);
    d.label('n', 443, 112);
    d.arrow([174, 190], [176 + 300 * fraction(m['crossSectionRatio']), 190], tone.purple);
    d.label(formatNumber(m['width']) + ' µm', 300, 210, tone.purple);
  },
  photodiode(d, { metrics: m }) {
    d.box(99, 95, 362, 103, tone.silicon, 5);
    d.box(105, 84, 85, 11, tone.metal, 3);
    d.box(370, 84, 85, 11, tone.metal, 3);
    const power = Math.sqrt(fraction(m['power'] / 100));
    for (let index = 0; index < 25; index++) {
      const glow = power * Math.exp(-m['absorptionRatio'] * (index + 0.5) / 25);
      d.box(192, 95 + index * 4, 176, 4, spectralColor(m['wavelength'], glow));
    }
    for (const x of [232, 280, 328]) {
      d.arrow([x + 24, 22], [x, 86], spectralColor(m['wavelength'], power), 3);
    }
    d.label('12 µm', 487, 146);
  },
  inverter(d, { metrics: m }) {
    const x = 265;
    d.path([[208, 29], [321, 29]], tone.pink);
    d.label('VDD', x, 14, tone.pink);
    d.path([[x, 29], [x, 48]], tone.wire);
    switchSymbol(d, x, 69, m['pStrength'], tone.pink, 'P');
    d.path([[x, 90], [x, 143]], tone.wire);
    switchSymbol(d, x, 164, m['nStrength'], tone.blue, 'N');
    d.path([[x, 185], [x, 204], [x - 16, 204], [x + 16, 204]], tone.wire);
    d.path([[x - 12, 69], [170, 69], [170, 164], [x - 12, 164]], tone.wire);
    d.arrow([112, 116], [170, 116], tone.purple);
    d.label('VIN', 91, 116, tone.purple);
    outputLevel(d, [x, 116], m['outputRatio']);
  },
  led(d, { metrics: m }, time) {
    const light = fraction(m['power'] / 70);
    const color = spectralColor(m['wavelength']);
    d.box(141, 160, 278, 38, '#627fc3', 6);
    d.box(141, 121, 278, 38, '#ae88dc', 6);
    d.box(141, 155, 278, 10, spectralColor(m['wavelength'], light));
    d.label('p', 169, 141);
    d.label('n', 169, 180);
    for (const x of [210, 280, 350]) {
      const end: XY = [x + (x - 280) * 0.5, 33];
      if (light) d.arrow([x, 117], end, spectralColor(m['wavelength'], 0.44 + 0.5 * light));
      d.particles([x, 118], end, color, light * 0.5, time * 0.6 + x / 380);
    }
    d.label('λ = ' + formatNumber(m['wavelength']) + ' nm', 280, 216);
  },
  hall(d, { metrics: m }, time) {
    const polarity = m['hallRatio'];
    const height = 76 + 27 * m['thicknessRatio'];
    const upper = 115 - height / 2;
    d.box(91, upper, 378, height, tone.silicon, 5);
    d.box(72, upper, 25, height, tone.metal, 3);
    d.box(462, upper, 25, height, tone.metal, 3);
    d.box(247, upper - 12, 66, 12, polarity < 0 ? tone.blue : polarity > 0 ? tone.pink : tone.metal, 4);
    d.box(247, upper + height, 66, 12, polarity > 0 ? tone.blue : polarity < 0 ? tone.pink : tone.metal, 4);
    d.label(polarity > 0 ? '+' : polarity < 0 ? '−' : '0', 280, 39);
    d.label(polarity < 0 ? '+' : polarity > 0 ? '−' : '0', 280, 192);
    if (m['fieldRatio']) d.label(m['fieldRatio'] > 0 ? 'B ⊙' : 'B ⊗', 420, 50, tone.amber);
    const y = 115 - 35 * polarity;
    const rightward = m['carrierSign'] > 0;
    d.particles([rightward ? 104 : 455, y], [rightward ? 455 : 104, y],
      rightward ? tone.pink : tone.blue, m['currentRatio'], time * (0.3 + m['currentRatio']));
    d.label('VH = ' + formatNumber(m['hallVoltage']) + ' mV', 280, 214, tone.green);
  },
  'single-electron'(d, { metrics: m }, time) {
    d.box(87, 91, 110, 59, tone.metal, 5);
    d.box(363, 91, 110, 59, tone.metal, 5);
    d.box(200, 82, 14, 77, tone.amber, 3);
    d.box(346, 82, 14, 77, tone.amber, 3);
    d.circle(280, 120, 38, '#b29af6');
    d.box(238, 179, 84, 18, '#fa9ed2', 5);
    d.path([[280, 158], [280, 179]], tone.wire, 1.5, undefined, [3, 4]);
    d.label('S', 138, 118, tone.grid);
    d.label('D', 422, 118, tone.grid);
    d.label('G', 279, 188, tone.grid);
    d.particles([168, 120], [392, 120], tone.green, m['conductance'] / 100, 0.5 * time);
    d.label('QG = ' + formatNumber(m['gateCharge']) + ' e', 280, 218);
  },
  ring(d, { metrics: m }, time) {
    const count = m['stages'];
    const cycle = time * (0.36 + 0.7 * Math.tanh(m['frequency'] / 2));
    const nodes = Array.from({ length: count }, (_, index) => -Math.PI / 2 + index * 2 * Math.PI / count);
    const node = (angle: number): XY => [280 + 174 * Math.cos(angle), 115 + 78 * Math.sin(angle)];
    nodes.forEach(angle => {
      const next = angle + 2 * Math.PI / count;
      const segment = Array.from({ length: 14 }, (_, i) => node(angle + (next - angle) * i / 13));
      d.path(segment, tone.wire, 2);
      d.arrow(segment[5], segment[8], tone.wire, 2);
    });
    nodes.forEach((angle, index) => {
      const high = ((cycle - index / (2 * count) + index % 2 * 0.5 + 1) % 1) < 0.5;
      const [x, y] = node(angle);
      d.circle(x, y, 15, high ? '#a1f7d2' : '#9b7fdb');
      d.label(String(index + 1), x, y, '#1e162e');
    });
    d.label(formatNumber(m['frequency']) + ' GHz', 280, 115);
  },
  zener(d, { metrics: m }, time) {
    d.box(86, 61, 195, 109, '#ad80da', 5);
    d.box(281, 61, 193, 109, '#577abf', 5);
    d.box(71, 61, 15, 109, tone.metal, 3);
    d.box(474, 61, 15, 109, tone.metal, 3);
    const strength = fraction(Math.abs(m['current']) / 62);
    const width = 4 + 36 * strength;
    d.box(281 - width / 2, 61, width, 109, m['current'] > 0 ? tone.green : tone.amber);
    d.label('p', 150, 87);
    d.label('n', 410, 87);
    const ends = m['current'] >= 0 ? [207, 355] : [355, 207];
    d.particles([ends[0], 115], [ends[1], 115], tone.ink, strength, time);
    d.label('I = ' + formatNumber(m['current']) + ' mA', 280, 199);
  },
  varactor(d, { metrics: m }, time) {
    d.box(88, 79, 192, 93, '#ad80da', 5);
    d.box(280, 79, 192, 93, '#577abf', 5);
    const width = 13 + 93 * fraction(m['width'] / 1.3);
    const opacity = 0.64 + 0.26 * Math.sin(time * (3 + m['resonance'] / 70));
    d.box(280 - width / 2, 79, width, 93, `rgb(199 169 244 / ${opacity})`);
    d.path([[280 - width / 2, 79], [280 - width / 2, 172]], tone.ink, 1, undefined, [4, 4]);
    d.path([[280 + width / 2, 79], [280 + width / 2, 172]], tone.ink, 1, undefined, [4, 4]);
    d.label('LC · ' + formatNumber(m['resonance']) + ' MHz', 280, 43, tone.purple);
    d.label('W = ' + formatNumber(m['width']) + ' µm', 280, 198);
  },
  solar(d, { metrics: m }, time) {
    d.box(91, 114, 313, 34, '#577abf', 5);
    d.box(91, 149, 313, 39, '#ad80da', 5);
    d.box(119, 103, 36, 12, tone.metal, 3);
    d.box(346, 103, 37, 12, tone.metal, 3);
    d.box(104, 186, 289, 6, tone.metal);
    for (const x of [170, 241, 312]) {
      d.particles([x + 22, 27], [x, 114], tone.amber, m['lightFraction'] * 0.38, time * 0.55);
    }
    d.path([[362, 103], [461, 103], [461, 190], [393, 190]], tone.wire);
    d.particles([461, 104], [461, 187], tone.green, Math.abs(m['current']) / 44, time);
    d.label('I = ' + formatNumber(m['current']) + ' mA', 280, 213);
  },
  jfet(d, { metrics: m }, time) {
    d.box(90, 49, 382, 131, '#577abf', 7);
    d.box(152, 48, 255, 25, '#a67ccf', 5);
    d.box(152, 156, 255, 25, '#a67ccf', 5);
    const leftHalf = 38 * m['sourceOpening'];
    const rightHalf = 38 * m['drainOpening'];
    d.path([[99, 73], [463, 73], [463, 114 - rightHalf], [99, 114 - leftHalf]], 'transparent', 1, '#d6a3ef');
    d.path([[99, 155], [463, 155], [463, 114 + rightHalf], [99, 114 + leftHalf]], 'transparent', 1, '#d6a3ef');
    d.path([[99, 114 - leftHalf], [463, 114 - rightHalf]], tone.blue, 2);
    d.path([[99, 114 + leftHalf], [463, 114 + rightHalf]], tone.blue, 2);
    d.particles([100, 114], [462, 114], tone.green, m['current'] / 15, time);
    d.label('S', 70, 114);
    d.label('D', 491, 114);
    d.label('ID = ' + formatNumber(m['current']) + ' mA', 280, 207);
  },
  thermistor(d, { metrics: m }) {
    const heat = fraction((m['temperature'] + 25) / 155);
    const color = `hsl(${222 - 193 * heat} 83% 67%)`;
    d.path([[89, 112], [219, 112]], tone.metal, 6);
    d.path([[340, 112], [470, 112]], tone.metal, 6);
    d.circle(280, 112, 60, color);
    d.circle(280, 112, 45, '#342741');
    d.label(formatNumber(m['temperature']) + ' °C', 280, 112);
    d.label('R = ' + formatNumber(m['resistance']) + ' kΩ', 280, 193, color);
  },
  'four-probe'(d, { metrics: m }, time) {
    const gap = 22 + 51 * m['spacing'];
    const thickness = 10 + 30 * fraction(m['filmThickness'] / 400);
    d.box(61, 143, 438, thickness, '#c0a6ec', 5);
    for (let index = 0; index < 4; index++) {
      const x = 280 + (index - 1.5) * gap;
      const outer = index === 0 || index === 3;
      const sign = Math.sign(1.5 - index) * Math.sign(outer ? m['probeCurrent'] : m['sensed']);
      const color = sign > 0 ? tone.pink : sign < 0 ? tone.blue : tone.metal;
      d.path([[x, outer ? 58 : 87], [x, 143]], color, 4);
      d.circle(x, 143, 5, color);
      d.label(outer ? 'I' : 'V', x, outer ? 43 : 72, color);
    }
    const start = 280 - 1.5 * gap;
    const end = 280 + 1.5 * gap;
    const reverse = m['probeCurrent'] < 0;
    d.particles([reverse ? end : start, 148], [reverse ? start : end, 148], tone.green,
      Math.abs(m['probeCurrent']) / 2, time);
    d.label('V = ' + formatNumber(m['sensed']) + ' mV', 280, 208);
  },
  'thin-film'(d, { metrics: m }, time) {
    const thickness = 57 * fraction(m['filmThickness'] / 800);
    const interfaceY = 131 - thickness;
    const reflected = fraction(m['reflection'] / 100);
    const incident = spectralColor(m['wavelength']);
    d.box(87, 131, 386, 58, '#b4a1ee', 5);
    d.box(87, interfaceY, 386, thickness, '#547196');
    d.arrow([169, 28], [260, interfaceY], incident, 3);
    d.arrow([260, interfaceY], [369, 28], spectralColor(m['wavelength'], 0.15 + 0.85 * reflected), 1.5 + 4 * reflected);
    d.arrow([260, interfaceY], [337, 179], spectralColor(m['wavelength'], 1 - reflected), 2.8);
    d.particles([260, interfaceY], [369, 28], incident, reflected, time * 0.7);
    d.label('R = ' + formatNumber(m['reflection']) + '%', 378, 18);
    d.label('T = ' + formatNumber(m['transmission']) + '%', 370, 207);
  },
  'quantum-dot'(d, result) {
    const wave = result.plots['dotWave'];
    const amplitude = Math.max(...wave.y.map(Math.abs), 1e-12);
    const radius = 30 + 66 * fraction(result.metrics['radius'] / 15);
    for (let index = 80; index > 0; index--) {
      const re = wave.y[Math.round(index * (wave.y.length - 1) / 80)] / amplitude;
      d.circle(280, 108, radius * index / 80, `hsl(263 58% ${19 + 58 * re * re}%)`);
    }
    d.circle(280, 108, radius, tone.purple, true);
    d.arrow([280, 108], [280 + radius, 108], tone.ink, 1.5);
    d.label('r = ' + formatNumber(result.metrics['radius']) + ' nm', 280, 218);
  },
  'rc-filter'(d, result) {
    const { metrics: m } = result;
    d.path([[88, 45], [164, 45], [173, 34], [187, 56], [202, 34], [217, 56], [231, 34], [241, 45], [380, 45]], tone.amber);
    d.path([[310, 45], [310, 65], [295, 65], [325, 65]], tone.blue);
    d.path([[295, 74], [325, 74], [310, 74], [310, 92]], tone.blue);
    d.label('R', 202, 20, tone.amber);
    d.label('C', 340, 71, tone.blue);
    d.circle(88, 45, 4, tone.purple);
    d.circle(380, 45, 4, tone.green);
    d.label('VIN', 66, 45, tone.purple);
    d.label('VOUT', 427, 45, tone.green);
    d.path([[50, 156], [507, 156]], tone.wire, 1);
    const sample = result.plots['rcSignal'];
    const xAt = (i: number) => 50 + 457 * i / (sample.x.length - 1);
    d.path(sample.y.map((_, i) => [xAt(i), 156 - 40 * Math.sin(4 * Math.PI * i / (sample.x.length - 1))]), tone.purple, 2);
    d.path(sample.y.map((value, i) => [xAt(i), 156 - 40 * value / m['amplitude']]), tone.green, 2.5);
    d.label('φ = ' + formatNumber(m['phaseDegrees']) + '°', 460, 213);
  },
  nand(d, { metrics: m }) {
    d.label('VDD', 220, 13, tone.pink);
    d.path([[139, 25], [303, 25]], tone.pink);
    d.path([[163, 25], [163, 41]], tone.wire);
    d.path([[280, 25], [280, 41]], tone.wire);
    switchSymbol(d, 163, 62, m['pA'], tone.pink, 'P A');
    switchSymbol(d, 280, 62, m['pB'], tone.pink, 'P B');
    d.path([[163, 83], [163, 106], [280, 106], [280, 83]], tone.wire);
    d.path([[220, 106], [220, 112]], tone.wire);
    switchSymbol(d, 220, 133, m['nA'], tone.blue, 'N A');
    d.path([[220, 154], [220, 159]], tone.wire);
    switchSymbol(d, 220, 180, m['nB'], tone.blue, 'N B');
    d.path([[220, 201], [220, 214], [204, 214], [236, 214]], tone.wire);
    outputLevel(d, [280, 106], m['outputRatio']);
  },
  mems(d, { metrics: m }) {
    const gap = 23 + 10 * m['gap'];
    const center = 280 + gap * m['offsetRatio'];
    const left = 208 - gap;
    const right = 352 + gap;
    d.box(left - 18, 67, 18, 96, tone.blue, 3);
    d.box(right, 67, 18, 96, tone.blue, 3);
    d.box(center - 72, 78, 144, 74, '#b4a1ee', 5);
    d.path([[280, 69], [280, 159]], tone.wire, 1, undefined, [3, 4]);
    for (const side of [-1, 1]) {
      const start = 115 + side * 37;
      const spring: XY[] = Array.from({ length: 11 }, (_, index) => {
        const phase = index / 10;
        const bend = index === 0 || index === 10 ? 0 : (index % 2 ? 9 : -9);
        return [center + (280 - center) * phase + bend, start + side * phase * 30];
      });
      d.path(spring, tone.amber, 2.5);
      d.box(258, 115 + side * 67 - 4, 44, 8, tone.metal, 3);
    }
    d.label(formatNumber(m['leftGap']) + ' µm', left + (center - 72 - left) / 2, 177, tone.blue);
    d.label(formatNumber(m['rightGap']) + ' µm', center + 72 + (right - center - 72) / 2, 177, tone.blue);
    d.label('ΔC = ' + formatNumber(m['differential']) + ' fF', 280, 217, tone.green);
    const acceleration = m['acceleration'];
    if (acceleration) {
      const sign = Math.sign(acceleration);
      d.arrow([468 - 30 * sign, 32], [468 + 22 * sign, 32], tone.amber);
    }
    d.label('a = ' + formatNumber(acceleration) + ' g', 468, 16);
  },
  sram(d, { metrics: m }) {
    const wordLine = m['wordLine'];
    d.path([[112, 39], [448, 39]], wordLine ? tone.amber : tone.wire, wordLine ? 4 : 2);
    d.label('WL', 280, 20, tone.amber);
    d.path([[112, 39], [112, 80]], tone.amber, 2);
    d.path([[448, 39], [448, 80]], tone.amber, 2);
    for (const side of [-1, 1]) {
      const x = 280 + side * 168;
      const node = 280 + side * 96;
      const line = 280 + side * 224;
      const voltage = side < 0 ? m['q'] : m['qb'];
      const ratio = side < 0 ? m['qRatio'] : m['qbRatio'];
      const color = side < 0 ? tone.green : tone.blue;
      d.path([[line, 53], [line, 183]], tone.wire, 3);
      d.label(side < 0 ? 'BL' : 'BL̅', line, 38);
      d.path([[line, 96], [x + 16 * side, 96], [x - 16 * side, 96], [node, 96]], tone.wire);
      d.path([[x - 16, 96], [x + 16, 96]], wordLine ? tone.amber : tone.wire, wordLine ? 5 : 2);
      d.circle(node, 96, 5, color);
      d.path([[node, 96], [node, 128]], color, 2);
      const gate = node - side * 36;
      d.path([[gate, 111], [gate, 145], [node - side * 4, 128]], color, 2, '#241d31');
      d.circle(node - side * 2, 128, 4, color, true);
      const feedback = side < 0 ? 161 : 78;
      d.path([[node, 96], [node, feedback], [280 - side * 54, feedback], [280 - side * 54, 128], [280 - side * 60, 128]], color, 1.5);
      d.box(node - 30, 178, 60, 9, tone.grid, 3);
      d.box(node - 30, 178, 60 * ratio, 9, color, 3);
      d.label((side < 0 ? 'Q' : 'Q̅') + ' = ' + formatNumber(voltage) + ' V', node, 202, color);
    }
    d.label('ΔVBL = ' + formatNumber(m['bitline']) + ' V', 280, 218);
  },
  'common-source'(d, { metrics: m }) {
    d.label('VDD', 280, 20);
    d.path([[280, 29], [280, 42]], tone.wire);
    verticalResistor(d, 280, 42, 92, tone.amber);
    d.label('RD', 309, 67, tone.amber);
    d.path([[280, 92], [280, 131], [280, 181]], tone.wire);
    switchSymbol(d, 280, 149, m['channel'], tone.blue, 'NMOS');
    d.path([[261, 181], [299, 181]], tone.wire, 2);
    d.path([[267, 188], [293, 188]], tone.wire, 2);
    d.path([[273, 195], [287, 195]], tone.wire, 2);
    d.path([[140, 149], [264, 149]], tone.pink, 2);
    d.circle(140, 149, 5, tone.pink);
    d.path([[280, 111], [418, 111]], tone.green, 2);
    d.circle(280, 111, 5, tone.green);
    d.circle(418, 111, 5, tone.green);
    d.label('VG = ' + formatNumber(m['input']) + ' V', 107, 126, tone.pink);
    d.label('VD = ' + formatNumber(m['drain']) + ' V', 438, 86, tone.green);
    d.box(77, 169, 110, 9, tone.grid, 4);
    d.box(77, 169, 110 * fraction(m['gateRatio']), 9, tone.pink, 4);
    d.box(373, 131, 110, 9, tone.grid, 4);
    d.box(373, 131, 110 * m['drainRatio'], 9, tone.green, 4);
  },
  drude(d, { metrics: m }) {
    d.box(99, 66, 362, 95, '#33284a', 8);
    const current = m['currentRatio'];
    for (let i = 0; i < 18; i++) {
      d.circle(125 + (i % 6) * 57 - 19 * current, 86 + Math.floor(i / 6) * 27, 5, tone.blue);
    }
    const field = m['field'];
    if (Math.abs(field) > 0.04) d.arrow([280, 44], [280 + 126 * field, 44], tone.amber, 3);
    if (Math.abs(current) > 0.04) d.arrow([280, 185], [280 + 126 * current, 185], tone.green, 3);
    d.label('E/E₀ = ' + formatNumber(field), 280, 19, tone.amber);
    d.label('J/(σ₀E₀) = ' + formatNumber(current), 280, 213, tone.green);
  },
  'strain-bridge'(d, { metrics: m }) {
    d.label('VEX', 280, 17);
    d.path([[155, 53], [155, 35], [405, 35], [405, 53]], tone.wire, 2);
    d.path([[155, 178], [155, 201], [405, 201], [405, 178]], tone.wire, 2);
    d.path([[155, 90], [155, 141]], tone.wire, 2);
    d.path([[405, 90], [405, 119]], tone.wire, 2);
    d.path([[405, 119], [405, 141]], tone.wire, 2);
    verticalResistor(d, 155, 53, 90, tone.blue);
    verticalResistor(d, 405, 53, 90, tone.blue);
    verticalResistor(d, 155, 141, 178, tone.blue);
    verticalResistor(d, 405, 141, 178, tone.amber, 8 + 4 * m['strainRatio']);
    const color = m['bridgeOutput'] < 0 ? tone.pink : tone.green;
    d.path([[155, 119], [248, 119]], color, 2);
    d.path([[312, 119], [405, 119]], color, 2);
    d.circle(155, 119, 4, color);
    d.circle(405, 119, 4, color);
    d.circle(280, 119, 29, color, true);
    d.label('VOUT', 280, 119, color);
    d.label(formatNumber(m['bridgeOutput']) + ' mV', 280, 163, color);
    d.label(formatNumber(m['resistance']) + ' Ω', 475, 159, tone.amber);
    d.label('0 V', 280, 218);
  },
};

export function drawCircuit(diagram: Diagram, kind: CircuitKind, result: Result, time: number) {
  circuitDiagrams[kind](diagram, result, time);
}
