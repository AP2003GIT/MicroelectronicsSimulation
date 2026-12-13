import { additionalModels } from './additional-models';
import { experimentModels } from './experiment-models';
import { appliedModels } from './applied-models';
import type { AppliedKind } from './device-geometry';

export type ModelId = 'pn' | 'mosfet' | 'well' | 'diffusion' | 'tunneling' | 'moscap' | 'bjt'
  | 'schottky' | 'photodiode' | 'oscillator' | 'inverter' | 'led' | 'hall' | 'single-electron' | 'ring' | AppliedKind;

export interface Samples {
  x: number[];
  y: number[];
  imaginary?: number[];
}

export interface Result {
  metrics: Record<string, number>;
  plots: Record<string, Samples>;
  regime: string;
}

export interface ChartView {
  id: string;
  label: string;
  title: string;
  x: string;
  y: string;
  xRange?: readonly [number, number];
  yRange?: readonly [number, number];
  marker?: { x: string; y: string; fromMetric?: boolean };
}

export interface Parameter {
  key: string;
  name: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  unit: string;
  logarithmic?: boolean;
  choices?: readonly string[];
}

export interface Model {
  id: ModelId;
  title: string;
  symbol: string;
  category: string;
  description: string;
  approximation: string;
  parameters: Parameter[];
  presets: { label: string; values: Record<string, number> }[];
  views: ChartView[];
  metrics: { key: string; name: string; unit: string }[];
  exercise: string;
  equation: string;
  notes: string;
  source: { title: string; url: string };
  playback: { key: string; label: string; end?: number };
}

export const models: Model[] = [
  {
    id: 'pn', title: 'PN junction', symbol: '±', category: 'Device physics',
    description: 'Explore how doping and applied bias shape the depletion region in a silicon diode.',
    approximation: 'Abrupt junction',
    playback: { key: 'bias', label: 'Bias sweep', end: 0 },
    parameters: [
      { key: 'na', name: 'Acceptor doping', min: 14, max: 18, step: 0.1, initial: 16, unit: 'cm⁻³', logarithmic: true },
      { key: 'nd', name: 'Donor doping', min: 14, max: 18, step: 0.1, initial: 16.7, unit: 'cm⁻³', logarithmic: true },
      { key: 'bias', name: 'Applied bias', min: -5, max: 0.4, step: 0.05, initial: -1, unit: 'V' },
      { key: 'temperature', name: 'Temperature', min: 250, max: 350, step: 1, initial: 300, unit: 'K' },
    ],
    presets: [
      { label: 'Equilibrium', values: { bias: 0 } },
      { label: 'Reverse bias', values: { bias: -3 } },
      { label: 'One-sided', values: { na: 15, nd: 17, bias: -1 } },
    ],
    views: [
      { id: 'field', label: 'Field', title: 'Electric field magnitude', x: 'Position x (µm)', y: '|E| (kV/cm)' },
      { id: 'potential', label: 'Potential', title: 'Electrostatic potential', x: 'Position x (µm)', y: 'φ (V)' },
      { id: 'charge', label: 'Charge', title: 'Space charge density', x: 'Position x (µm)', y: 'ρ (C/m³)' },
    ],
    metrics: [
      { key: 'width', name: 'Depletion width', unit: 'µm' },
      { key: 'builtIn', name: 'Built-in potential', unit: 'V' },
      { key: 'peakField', name: 'Peak electric field', unit: 'kV/cm' },
    ],
    exercise: 'Try equal doping on both sides. Then lower the acceptor doping by a decade and watch which side takes up more of the depletion region.',
    equation: 'W = √[(2εₛ/q)(1/Nₐ + 1/Nᴅ)(Vᵦᵢ − Vₐ)]',
    notes: 'This one-dimensional silicon model treats the doping profile as a step and the depletion region as fully depleted. The p-side is at x < 0, and positive applied bias means forward bias. The electric field points from n-type to p-type. The potential is defined relative to the neutral p-side. Avalanche breakdown, high injection and current transport are outside the model.',
    source: { title: 'Utah State University · PN junctions', url: 'https://left.engr.usu.edu/courses/5420/PN%20Junctions.html' },
  },
  {
    id: 'mosfet', title: 'NMOS transistor', symbol: '⊤', category: 'Device physics',
    description: 'Sweep a long-channel NMOS and connect terminal voltages to drain current and operating region.',
    approximation: 'Square-law model',
    playback: { key: 'vds', label: 'Drain voltage sweep' },
    parameters: [
      { key: 'vgs', name: 'Gate–source voltage', min: 0, max: 3, step: 0.05, initial: 1.8, unit: 'V' },
      { key: 'vds', name: 'Drain–source voltage', min: 0, max: 3, step: 0.05, initial: 1.5, unit: 'V' },
      { key: 'threshold', name: 'Threshold voltage', min: 0.2, max: 1.5, step: 0.05, initial: 0.6, unit: 'V' },
      { key: 'ratio', name: 'Channel ratio W/L', min: 1, max: 50, step: 1, initial: 10, unit: '' },
    ],
    presets: [
      { label: 'Cutoff', values: { vgs: 0.3 } },
      { label: 'Triode', values: { vds: 0.4 } },
      { label: 'Saturation', values: { vds: 2.4 } },
    ],
    views: [
      { id: 'output', label: 'Output', title: 'Output characteristic', x: 'Vᴅₛ (V)', y: 'Iᴅ (mA)' },
      { id: 'transfer', label: 'Transfer', title: 'Transfer characteristic', x: 'Vɢₛ (V)', y: 'Iᴅ (mA)' },
    ],
    metrics: [
      { key: 'current', name: 'Drain current', unit: 'mA' },
      { key: 'overdrive', name: 'Gate overdrive', unit: 'V' },
      { key: 'gm', name: 'Transconductance', unit: 'mS' },
    ],
    exercise: 'With the gate voltage above threshold, increase the drain voltage until the output curve flattens. Compare that voltage with the displayed gate overdrive.',
    equation: 'Iᴅ = βV*(Vₒᵥ − V*/2), where V* = min(Vᴅₛ, max(Vₒᵥ, 0))',
    notes: 'The body and source share a potential. The model uses constant μₙCₒₓ = 100 µA/V² and β = μₙCₒₓ(W/L). Gate overdrive Vₒᵥ is Vɢₛ − Vₜ. The model omits subthreshold conduction, channel-length modulation, body effect and short-channel effects.',
    source: { title: 'MIT OpenCourseWare · Gradual channel approximation', url: 'https://live.ocw.mit.edu/courses/6-012-microelectronic-devices-and-circuits-fall-2009/eeb94eab00ebb62a3fde0eec1484bc08_MIT6_012F09_lec11_gradual.pdf' },
  },
  {
    id: 'well', title: 'Quantum well', symbol: 'ψ', category: 'Quantum mechanics',
    description: 'Investigate energy quantization and wavefunctions for a particle confined to a one-dimensional well.',
    approximation: 'Infinite barriers',
    playback: { key: 'width', label: 'Well width sweep' },
    parameters: [
      { key: 'width', name: 'Well width', min: 2, max: 20, step: 0.1, initial: 8, unit: 'nm' },
      { key: 'mass', name: 'Effective mass', min: 0.05, max: 1, step: 0.01, initial: 0.19, unit: 'mₑ' },
      { key: 'state', name: 'Quantum number n', min: 1, max: 6, step: 1, initial: 2, unit: '' },
    ],
    presets: [
      { label: 'Ground state', values: { state: 1 } },
      { label: 'Narrow well', values: { width: 4 } },
      { label: 'Third state', values: { state: 3 } },
    ],
    views: [
      { id: 'density', label: 'Probability', title: 'Probability density', x: 'Position x (nm)', y: '|ψ|² (nm⁻¹)', xRange: [0, 20], yRange: [0, 1] },
      { id: 'wave', label: 'Wavefunction', title: 'Stationary wavefunction', x: 'Position x (nm)', y: 'ψ (nm⁻½)', xRange: [0, 20], yRange: [-1, 1] },
    ],
    metrics: [
      { key: 'energy', name: 'State energy', unit: 'meV' },
      { key: 'spacing', name: 'Gap to next state', unit: 'meV' },
      { key: 'nodes', name: 'Interior nodes', unit: '' },
    ],
    exercise: 'Halve the well width while keeping mass and quantum number fixed. Compare the new state energy with the original value.',
    equation: 'Eₙ = n²h² / (8m*L²)    ψₙ(x) = √(2/L) sin(nπx/L)',
    notes: 'The well has zero potential inside and infinitely high barriers at x = 0 and x = L. Energies are measured from the well bottom. The wavefunction is normalized over the well. This model uses a constant effective mass and omits barrier penetration.',
    source: { title: 'Oregon State University · Infinite square well', url: 'https://paradigms.physics.oregonstate.edu/act/handout/2213' },
  },
  {
    id: 'diffusion', title: 'Carrier diffusion', symbol: '∿', category: 'Carrier transport',
    description: 'Follow a cloud of excess carriers as it spreads by diffusion and decays by recombination.',
    approximation: 'Gaussian pulse',
    playback: { key: 'time', label: 'Time evolution' },
    parameters: [
      { key: 'time', name: 'Elapsed time', min: 0, max: 10, step: 0.05, initial: 0, unit: 'ns' },
      { key: 'coefficient', name: 'Diffusion coefficient', min: 1, max: 40, step: 1, initial: 10, unit: 'cm²/s' },
      { key: 'lifetime', name: 'Carrier lifetime', min: 0.5, max: 25, step: 0.5, initial: 8, unit: 'ns' },
      { key: 'sigma', name: 'Initial pulse width σ₀', min: 0.5, max: 3, step: 0.1, initial: 1, unit: 'µm' },
    ],
    presets: [
      { label: 'Fast diffusion', values: { coefficient: 30 } },
      { label: 'Short lifetime', values: { lifetime: 2 } },
      { label: 'Wide pulse', values: { sigma: 2.5 } },
    ],
    views: [
      { id: 'concentration', label: 'Concentration', title: 'Excess carrier concentration', x: 'Position x (µm)', y: 'Δn (10¹⁵ cm⁻³)', yRange: [0, 1] },
      { id: 'flux', label: 'Flux', title: 'Diffusive particle flux', x: 'Position x (µm)', y: 'Γ (10²⁰ cm⁻² s⁻¹)' },
    ],
    metrics: [
      { key: 'spread', name: 'Pulse width σ', unit: 'µm' },
      { key: 'remaining', name: 'Carriers remaining', unit: '%' },
      { key: 'peak', name: 'Peak Δn', unit: '10¹⁵ cm⁻³' },
    ],
    exercise: 'Play the pulse with a short carrier lifetime. Rewind, increase the lifetime, and play again. Compare how much the pulse spreads and how many carriers remain at the same time.',
    equation: '∂Δn/∂t = D ∂²Δn/∂x² − Δn/τ     σ²(t) = σ₀² + 2Dt',
    notes: 'The initial Gaussian has a peak excess density of 10¹⁵ cm⁻³, and its width is one standard deviation. The semiconductor extends indefinitely in x. The model uses constant diffusivity and lifetime with no drift or further generation. The plotted flux is particle flux, Γ = −D ∂Δn/∂x. Playback maps wall-clock time to nanoseconds.',
    source: { title: 'Georgia Tech · Diffusion and recombination', url: 'https://learnqm.gatech.edu/Semiconductor-Physics-Visualization/ch14/index.html' },
  },
  {
    id: 'tunneling', title: 'Quantum tunneling', symbol: '⇥', category: 'Quantum mechanics',
    description: 'Sweep the energy of an electron incident on a rectangular barrier and inspect how much of the wave is transmitted.',
    approximation: 'Finite barrier',
    playback: { key: 'energy', label: 'Incident energy sweep' },
    parameters: [
      { key: 'energy', name: 'Incident energy', min: 0.02, max: 1.5, step: 0.01, initial: 0.12, unit: 'eV' },
      { key: 'height', name: 'Barrier height', min: 0.1, max: 1, step: 0.01, initial: 0.3, unit: 'eV' },
      { key: 'barrierWidth', name: 'Barrier width', min: 0.5, max: 8, step: 0.1, initial: 1.5, unit: 'nm' },
      { key: 'mass', name: 'Effective mass', min: 0.05, max: 1, step: 0.01, initial: 0.19, unit: 'mₑ' },
    ],
    presets: [
      { label: 'Thin barrier', values: { barrierWidth: 0.6 } },
      { label: 'Thick barrier', values: { barrierWidth: 4 } },
      { label: 'Above barrier', values: { energy: 0.55 } },
    ],
    views: [
      { id: 'scattering', label: 'Density profile', title: 'Stationary scattering density', x: 'Position x (nm)', y: '|ψ|² / |ψᵢₙ|²', yRange: [0, 4] },
      { id: 'transmission', label: 'Transmission', title: 'Transmission spectrum', x: 'Incident energy (eV)', y: 'T (%)', yRange: [0, 100] },
    ],
    metrics: [
      { key: 'transmission', name: 'Transmission', unit: '%' },
      { key: 'reflection', name: 'Reflection', unit: '%' },
      { key: 'energyGap', name: 'Energy relative to barrier', unit: 'eV' },
    ],
    exercise: 'Keep the incident energy below the barrier. Compare the thin and thick barrier presets. Then sweep the energy and look for transmission peaks above the barrier.',
    equation: 'T = [1 + V₀² sinh²(κL) / (4E(V₀ − E))]⁻¹    for E < V₀',
    notes: 'The one-dimensional barrier spans 0 ≤ x ≤ L with zero potential on both sides and a constant effective mass. The incident amplitude is one. The profile shows a stationary scattering state at each energy. Playback sweeps energy across those states. The model matches both the wavefunction and its derivative at the barrier edges.',
    source: { title: 'Rutgers University · The rectangular potential barrier', url: 'https://web.physics.rutgers.edu/grad/601/QM2020/L0.pdf#page=5' },
  },
  {
    id: 'moscap', title: 'MOS capacitor', symbol: '∥', category: 'Device physics',
    description: 'Sweep the gate voltage of a p-type MOS capacitor and compare capacitance with the depletion depth.',
    approximation: 'High-frequency C–V',
    playback: { key: 'gate', label: 'Gate voltage sweep' },
    parameters: [
      { key: 'gate', name: 'Gate voltage', min: -2, max: 3, step: 0.025, initial: 0.25, unit: 'V' },
      { key: 'oxide', name: 'Oxide thickness', min: 2, max: 20, step: 0.25, initial: 8, unit: 'nm' },
      { key: 'substrate', name: 'Substrate doping', min: 15, max: 18, step: 0.1, initial: 16, unit: 'cm⁻³', logarithmic: true },
      { key: 'flatBand', name: 'Flat-band voltage', min: -1, max: 0.5, step: 0.05, initial: -0.2, unit: 'V' },
    ],
    presets: [
      { label: 'Accumulation', values: { gate: -1.5 } },
      { label: 'Depletion', values: { gate: 0.35 } },
      { label: 'Inversion', values: { gate: 2 } },
    ],
    views: [
      { id: 'capacitance', label: 'Capacitance', title: 'High-frequency C–V curve', x: 'Gate voltage (V)', y: 'C/area (fF/µm²)' },
      { id: 'depletionWidth', label: 'Depletion width', title: 'Depletion depth vs. gate voltage', x: 'Gate voltage (V)', y: 'Depletion depth (µm)' },
    ],
    metrics: [
      { key: 'cv', name: 'Gate capacitance / area', unit: 'fF/µm²' },
      { key: 'depletionWidth', name: 'Depletion depth', unit: 'µm' },
      { key: 'threshold', name: 'Threshold voltage', unit: 'V' },
    ],
    exercise: 'Play the gate sweep and watch the depletion layer grow. Try a thicker oxide and compare both the threshold and accumulation capacitance.',
    equation: 'Cᴴᶠ/A = [1/(Cₒₓ/A) + W/εₛ]⁻¹',
    notes: 'This ideal 300 K p-type MOS capacitor uses the depletion approximation. Accumulation capacitance is approximated by the oxide capacitance. In strong inversion the DC depletion width is capped, and inversion carriers do not follow the high-frequency small-signal excitation. The 3D layer heights use schematic scales.',
    source: { title: 'MIT OpenCourseWare · MOS capacitors and gate capacitance', url: 'https://ocw.mit.edu/courses/6-012-microelectronic-devices-and-circuits-fall-2009/2a94c4436b68993a04ad47bda22eb067_MIT6_012F09_lec10.pdf' },
  },
  {
    id: 'bjt', title: 'NPN transistor', symbol: '↗', category: 'Device physics',
    description: 'Use a bipolar transistor model to compare saturation bias and forward-active operation.',
    approximation: 'Ebers–Moll model',
    playback: { key: 'vce', label: 'Collector voltage sweep' },
    parameters: [
      { key: 'vbe', name: 'Base–emitter voltage', min: -0.15, max: 0.8, step: 0.005, initial: 0.7, unit: 'V' },
      { key: 'vce', name: 'Collector–emitter voltage', min: 0, max: 2, step: 0.01, initial: 1, unit: 'V' },
      { key: 'betaF', name: 'Forward current gain βꜰ', min: 25, max: 300, step: 1, initial: 100, unit: '' },
      { key: 'betaR', name: 'Reverse current gain βʀ', min: 1, max: 20, step: 1, initial: 3, unit: '' },
    ],
    presets: [
      { label: 'Cutoff', values: { vbe: -0.05 } },
      { label: 'Forward active', values: { vce: 1.5 } },
      { label: 'Saturation', values: { vce: 0.05 } },
    ],
    views: [
      { id: 'bjtOutput', label: 'Output', title: 'Collector output characteristic', x: 'V꜀ₑ (V)', y: 'I꜀ (mA)' },
      { id: 'bjtTransfer', label: 'Transfer', title: 'Base–emitter transfer characteristic', x: 'Vᵦₑ (V)', y: 'I꜀ (mA)' },
    ],
    metrics: [
      { key: 'collector', name: 'Collector current', unit: 'mA' },
      { key: 'base', name: 'Base current', unit: 'µA' },
      { key: 'vbc', name: 'Base–collector bias', unit: 'V' },
    ],
    exercise: 'Start with the saturation preset, then raise the collector–emitter voltage. Watch the base–collector depletion band widen and electron injection from the collector fall away.',
    equation: 'I꜀ = Iₛ[exp(Vᵦₑ/Vₜ) − 1] − (Iₛ/αʀ)[exp(Vᵦ꜀/Vₜ) − 1]',
    notes: 'This ideal NPN model uses T = 300 K and Iₛ = 10⁻¹⁵ A. Current is signed positive into the collector and base. A negative collector current can occur when both junctions are strongly forward biased. The model omits the Early effect, series resistance and high injection. The schematic uses nominal built-in potentials of 0.90 V and 0.80 V for the base–emitter and base–collector junctions and an ideal linear thin-base excess-carrier profile.',
    source: { title: 'University of Washington · Ebers–Moll model', url: 'https://dunham.ece.uw.edu/ee482/Fall02/BJT.pdf#page=15' },
  },
  ...additionalModels,
  ...experimentModels,
  ...Object.values(appliedModels),
];

export function defaults(model: Model): Record<string, number> {
  return Object.fromEntries(model.parameters.map(parameter => [parameter.key, parameter.initial]));
}

export function formatNumber(value: number | null | undefined) {
  if (value == null) return '–';
  if (value !== 0 && Math.abs(value) < 0.001) return value.toExponential(2);
  return value.toLocaleString('en', { maximumFractionDigits: 3 });
}
