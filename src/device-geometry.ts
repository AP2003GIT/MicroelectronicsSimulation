export type DeviceKind = 'pn' | 'mosfet' | 'moscap' | 'bjt';
export type QuantumKind = 'well' | 'tunneling' | 'oscillator';
export type StaticCircuitKind = 'schottky' | 'photodiode' | 'inverter';
export type AnimatedCircuitKind = 'led' | 'hall' | 'single-electron' | 'ring';
const appliedKinds = [
  'zener', 'varactor', 'solar', 'jfet', 'thermistor', 'four-probe', 'thin-film', 'quantum-dot', 'rc-filter', 'nand', 'mems',
  'sram', 'common-source', 'drude', 'strain-bridge',
] as const;
export type AppliedKind = typeof appliedKinds[number];
export type CircuitKind = StaticCircuitKind | AnimatedCircuitKind | AppliedKind;
export type SceneKind = DeviceKind | QuantumKind | CircuitKind | 'diffusion';
export const DIFFUSION_WINDOW_UM = 22;

export function isQuantumKind(kind: SceneKind): kind is QuantumKind {
  return kind === 'well' || kind === 'tunneling' || kind === 'oscillator';
}

export function isAnimatedCircuitKind(kind: string): kind is AnimatedCircuitKind {
  return kind === 'led' || kind === 'hall' || kind === 'single-electron' || kind === 'ring';
}

export function isAppliedKind(kind: string): kind is AppliedKind {
  return appliedKinds.some(id => id === kind);
}

export function isCircuitKind(kind: string): kind is CircuitKind {
  return kind === 'schottky' || kind === 'photodiode' || kind === 'inverter' || isAnimatedCircuitKind(kind) || isAppliedKind(kind);
}
export const BASE_PROFILE_SAMPLES = 7;

export function inversionProfile(source: number, drain: number) {
  // The long-channel gradual-channel model makes |Qinv|² linear in x/L.
  return Array.from({ length: 17 }, (_, index) => {
    const x = index / 16;
    return Math.sqrt((1 - x) * source * source + x * drain * drain) / 3;
  });
}

export function baseCarrierProfile(emitterExcess: number, collectorExcess: number) {
  // Sample the ideal thin-base excess profile, then compress its range for legible markers.
  return Array.from({ length: BASE_PROFILE_SAMPLES }, (_, index) => {
    const fraction = index / (BASE_PROFILE_SAMPLES - 1);
    const excess = (1 - fraction) * emitterExcess + fraction * collectorExcess;
    return Math.min(1, Math.log1p(excess / 1e7) / 15);
  });
}
