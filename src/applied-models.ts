import type { AppliedKind } from './device-geometry';
import type { ChartView, Model, Parameter } from './models';

type AppliedModel = Model & {
  scene: { title: string; note: string; keys: string[][] };
};

function slider(key: string, name: string, min: number, max: number, step: number, initial: number, unit = ''): Parameter {
  return { key, name, min, max, step, initial, unit };
}

function metric(key: string, name: string, unit = '') {
  return { key, name, unit };
}

function plot(id: string, label: string, title: string, x: string, y: string, marker?: ChartView['marker']): ChartView {
  return { id, label, title, x, y, marker };
}

export const appliedModels: Record<AppliedKind, AppliedModel> = {
  zener: {
    id: 'zener', title: 'Zener diode', symbol: 'Z', category: 'Device physics',
    description: 'Sweep the supply through reverse breakdown and see how a series resistor limits current while the diode clamps voltage.',
    approximation: 'Piecewise-linear diode', playback: { key: 'supply', label: 'Supply voltage sweep' },
    parameters: [
      slider('supply', 'Supply voltage', -12, 2, 0.05, -7.5, 'V'),
      slider('breakdown', 'Breakdown voltage magnitude', 2.4, 9.1, 0.1, 5.1, 'V'),
      slider('series', 'Series resistance', 100, 1000, 10, 330, 'Ω'),
      slider('dynamic', 'Breakdown resistance', 5, 80, 1, 20, 'Ω'),
    ],
    presets: [
      { label: 'Below breakdown', values: { supply: -3 } },
      { label: 'Clamping', values: { supply: -9 } },
      { label: 'Forward', values: { supply: 1.6 } },
    ],
    views: [
      plot('zenerClamp', 'Clamp voltage', 'Diode voltage vs. supply voltage', 'Supply voltage (V)', 'Diode voltage (V)', { x: 'supply', y: 'terminal' }),
      plot('zenerCurrent', 'Current', 'Diode current with a series resistor', 'Supply voltage (V)', 'Diode current (mA)', { x: 'supply', y: 'current' }),
    ],
    metrics: [metric('terminal', 'Diode voltage', 'V'), metric('current', 'Diode current', 'mA'), metric('power', 'Diode dissipation', 'mW')],
    exercise: 'Sweep past breakdown, then increase series resistance and compare the current at the same supply voltage.',
    equation: 'Vᴅ = Vₛ − IRₛ     I ≈ (Vₛ + Vᴢ)/(Rₛ + rᴢ) in reverse breakdown',
    notes: 'The diode uses a sharp reverse knee and a 0.7 V forward knee. Leakage, temperature changes and the gradual onset of breakdown are omitted.',
    source: { title: 'University of Kentucky · Piecewise-linear Zener model', url: 'https://web.engr.uky.edu/~dllau/page0/ee461/demos/pwl_zener_tutorial.html' },
    scene: { title: 'Zener junction', note: 'The junction stays dark while the diode is off. Moving markers and a brighter junction indicate increasing conduction.', keys: [['#ad80da', 'p-type layer'], ['#577abf', 'n-type layer'], ['#f7c18a', 'Breakdown region']] },
  },
  varactor: {
    id: 'varactor', title: 'Varactor diode', symbol: '∥', category: 'Device physics',
    description: 'Tune a junction capacitance with reverse bias and see how it changes the resonance of an LC circuit.',
    approximation: 'Depletion capacitance', playback: { key: 'reverse', label: 'Reverse voltage sweep' },
    parameters: [
      slider('reverse', 'Reverse bias magnitude', 0, 16, 0.1, 4, 'V'),
      slider('atZero', 'Zero-bias capacitance', 4, 40, 0.5, 20, 'pF'),
      slider('grading', 'Junction grading exponent', 0.33, 0.6, 0.01, 0.5),
    ],
    presets: [{ label: 'Zero bias', values: { reverse: 0 } }, { label: 'Strong reverse bias', values: { reverse: 14 } }],
    views: [
      plot('varactorCap', 'Capacitance', 'Junction capacitance vs. reverse bias', 'Reverse bias (V)', 'Capacitance (pF)', { x: 'reverse', y: 'capacitance' }),
      plot('varactorTune', 'Tuning', 'Resonance with a 100 nH inductor', 'Reverse bias (V)', 'Resonant frequency (MHz)', { x: 'reverse', y: 'resonance' }),
    ],
    metrics: [metric('capacitance', 'Junction capacitance', 'pF'), metric('width', 'Depletion width', 'µm'), metric('resonance', 'LC resonance', 'MHz')],
    exercise: 'Raise the reverse bias and compare the changes in capacitance, depletion width, and resonant frequency.',
    equation: 'Cⱼ = C₀(1 + Vᵣ/Vᵦ)⁻ᵐ     f₀ = 1/(2π√LCⱼ)',
    notes: 'The model uses a built-in potential of 0.7 V and a 100 nH inductor. The effective depletion width is scaled from 0.25 µm at zero bias.',
    source: { title: 'Georgia State University · Varactor capacitance', url: 'https://hyperphysics.phy-astr.gsu.edu/hbase/Electronic/varactor.html' },
    scene: { title: 'Varactor cross-section', note: 'Reverse bias widens the pale depletion region. The glow pulses at a slowed rate that follows LC resonance.', keys: [['#ad80da', 'p-type side'], ['#577abf', 'n-type side'], ['#c7a9f4', 'Depletion region']] },
  },
  solar: {
    id: 'solar', title: 'Solar cell', symbol: '☀', category: 'Optoelectronics',
    description: 'Vary light and operating voltage to see how a photovoltaic cell generates current and where it delivers the most power.',
    approximation: 'Ideal one-diode cell', playback: { key: 'operatingPoint', label: 'Operating voltage sweep' },
    parameters: [
      slider('irradiance', 'Irradiance', 0, 1200, 10, 900, 'W/m²'),
      slider('operatingPoint', 'Terminal voltage as a share of open circuit', 0, 100, 0.5, 75, '%'),
      slider('temperature', 'Cell temperature', 265, 340, 1, 300, 'K'),
    ],
    presets: [
      { label: 'Short circuit', values: { operatingPoint: 0 } },
      { label: 'Open circuit', values: { operatingPoint: 100 } },
      { label: 'Dim light', values: { irradiance: 160, operatingPoint: 75 } },
    ],
    views: [
      plot('solarPower', 'Power', 'Delivered power vs. terminal voltage', 'Terminal voltage (V)', 'Output power (mW)', { x: 'voltage', y: 'power', fromMetric: true }),
      plot('solarCurrent', 'Current', 'Illuminated current–voltage curve', 'Terminal voltage (V)', 'Output current (mA)', { x: 'voltage', y: 'current', fromMetric: true }),
    ],
    metrics: [metric('current', 'Output current', 'mA'), metric('power', 'Output power', 'mW'), metric('maximumPower', 'Maximum power', 'mW')],
    exercise: 'Sweep terminal voltage from short circuit to open circuit. Find the peak of the power curve and compare it under dim light.',
    equation: 'I = Iₚₕ − I₀[exp(V/nVₜ) − 1]     P = VI',
    notes: 'The active area is 1 cm². Only the power-generating quadrant is shown. The model omits series and shunt losses and uses a temperature-dependent saturation current.',
    source: { title: 'PV Education · Solar cell I–V curve', url: 'https://www.beta.pvcdrom.org/pvcdrom/solar-cell-operation/iv-curve.html' },
    scene: { title: 'Photovoltaic cell', note: 'Photon markers follow irradiance. The front contact brightens with current delivered to the load.', keys: [['#f7db91', 'Incident light'], ['#587bbf', 'Active silicon'], ['#aee9cd', 'Collected current']] },
  },
  jfet: {
    id: 'jfet', title: 'N-channel JFET', symbol: 'J', category: 'Device physics',
    description: 'Change the gate or drain voltage to see where depletion narrows the conducting channel and where it pinches off.',
    approximation: 'Square-law JFET', playback: { key: 'drain', label: 'Drain voltage sweep' },
    parameters: [
      slider('gate', 'Gate–source voltage', -8, 0, 0.05, -1.3, 'V'),
      slider('drain', 'Drain–source voltage', 0, 10, 0.05, 1.4, 'V'),
      slider('pinch', 'Pinch-off voltage magnitude', 1.5, 7, 0.1, 4, 'V'),
      slider('idss', 'Zero-gate saturation current', 1, 15, 0.1, 8, 'mA'),
    ],
    presets: [
      { label: 'Ohmic', values: { gate: -0.5, drain: 0.6 } },
      { label: 'Pinch-off', values: { gate: -1, drain: 7 } },
      { label: 'Cutoff', values: { gate: -8 } },
    ],
    views: [
      plot('jfetOutput', 'Output', 'Drain current vs. drain voltage', 'Drain–source voltage (V)', 'Drain current (mA)', { x: 'drain', y: 'current' }),
      plot('jfetTransfer', 'Transfer', 'Drain current vs. gate voltage', 'Gate–source voltage (V)', 'Drain current (mA)', { x: 'gate', y: 'current' }),
    ],
    metrics: [metric('current', 'Drain current', 'mA'), metric('knee', 'Saturation knee', 'V'), metric('gm', 'Transconductance', 'mS')],
    exercise: 'Increase drain voltage at a fixed gate voltage. Compare the curve before and after pinch-off.',
    equation: 'Iᴅₛₐₜ = Iᴅₛₛ(1 − Vɢₛ/Vₚ)²',
    notes: 'The gradual-channel square-law model omits channel-length modulation. The 3D channel width follows local overdrive schematically. Current continues through the pinch-off region in saturation.',
    source: { title: 'Georgia Tech · The JFET', url: 'https://leachlegacy.ece.gatech.edu/ece3050/notes/jfet/thejfet.pdf#page=2' },
    scene: { title: 'JFET channel', note: 'The p-type gates flank the channel. Depletion squeezes it first at the drain end, while the carrier markers follow drain current.', keys: [['#a67ccf', 'p-type gate'], ['#8bc8fc', 'Open channel'], ['#d6a3ef', 'Depletion']] },
  },
  thermistor: {
    id: 'thermistor', title: 'NTC thermistor', symbol: 'θ', category: 'Materials',
    description: 'Heat or cool a thermistor bead and see how temperature changes its resistance and sense voltage.',
    approximation: 'Constant beta model', playback: { key: 'temperature', label: 'Temperature sweep' },
    parameters: [
      slider('temperature', 'Temperature', -25, 130, 1, 25, '°C'),
      slider('r25', 'Resistance at 25 °C', 0.5, 20, 0.1, 10, 'kΩ'),
      slider('beta', 'Beta constant', 2000, 5000, 25, 3950, 'K'),
      slider('sense', 'Sense current', 5, 100, 1, 35, 'µA'),
    ],
    presets: [{ label: 'Cold', values: { temperature: -10 } }, { label: 'Room temperature', values: { temperature: 25 } }, { label: 'Hot', values: { temperature: 95 } }],
    views: [
      plot('thermResistance', 'Resistance', 'Thermistor resistance vs. temperature', 'Temperature (°C)', 'Resistance (kΩ)', { x: 'temperature', y: 'resistance' }),
      plot('thermVoltage', 'Sense voltage', 'Sense voltage at fixed current', 'Temperature (°C)', 'Voltage (V)', { x: 'temperature', y: 'voltage' }),
    ],
    metrics: [metric('resistance', 'Resistance', 'kΩ'), metric('voltage', 'Sense voltage', 'V'), metric('coefficient', 'Temperature coefficient', '%/K')],
    exercise: 'Compare the resistance changes from 0 to 25 °C and from 75 to 100 °C.',
    equation: 'R(T) = R₂₅ exp[β(1/T − 1/298.15 K)]',
    notes: 'Temperatures in the equation are in kelvin. The bead is held at the chosen temperature. Sense-current self-heating and temperature variations in β are omitted.',
    source: { title: 'Penn State · Thermistor beta equation', url: 'https://www.me.psu.edu/sommer/me445/n11_thermistors.pdf#page=9' },
    scene: { title: 'Thermistor bead', note: 'The bead and its halo change from cool blue to warm orange as temperature rises.', keys: [['#87bbf4', 'Cooler bead'], ['#f2a37e', 'Warmer bead'], ['#adb6ca', 'Sense leads']] },
  },
  'four-probe': {
    id: 'four-probe', title: 'Four-point probe', symbol: '⠿', category: 'Characterization',
    description: 'Drive current through the outer probes and see how the inner probes measure the sheet resistance of a thin film.',
    approximation: 'Infinite thin sheet', playback: { key: 'probeCurrent', label: 'Test current sweep' },
    parameters: [
      slider('probeCurrent', 'Test current', -2, 2, 0.025, 1.25, 'mA'),
      slider('resistivity', 'Bulk resistivity', 2, 200, 1, 42, 'µΩ·cm'),
      slider('filmThickness', 'Film thickness', 10, 400, 5, 40, 'nm'),
      slider('spacing', 'Equal probe spacing', 0.25, 2, 0.05, 1, 'mm'),
    ],
    presets: [{ label: 'Thin film', values: { filmThickness: 25 } }, { label: 'Thick film', values: { filmThickness: 200 } }, { label: 'Reverse current', values: { probeCurrent: -1.25 } }],
    views: [
      plot('probeVoltage', 'Measured voltage', 'Inner-probe voltage vs. test current', 'Test current (mA)', 'Sensed voltage (mV)', { x: 'probeCurrent', y: 'sensed' }),
      plot('probeProfile', 'Potential profile', 'Potential along the probe line', 'Position (mm)', 'Film potential (mV)'),
    ],
    metrics: [metric('sheet', 'Sheet resistance', 'Ω/□'), metric('sensed', 'Sensed voltage', 'mV'), metric('resistivity', 'Bulk resistivity', 'µΩ·cm')],
    exercise: 'Change probe spacing at a fixed current. Then change film thickness and compare the sensed voltage.',
    equation: 'R□ = ρ/t     ΔV = IR□ ln(2)/π',
    notes: 'The sheet extends far beyond equal-spaced probes and is much thinner than their spacing. A small finite contact radius avoids the point-source singularity in the potential plot.',
    source: { title: 'University of Alabama · Four-point transport measurement', url: 'https://pleclair.ua.edu/IETS/didv_manual.pdf#page=21' },
    scene: { title: 'Thin-film probe station', note: 'The outer probes carry current. The inner probes sense voltage. Sweeping spacing moves all four tips at equal intervals.', keys: [['#ef9db7', 'Positive terminal'], ['#85baff', 'Negative terminal'], ['#c0a6ec', 'Conducting film']] },
  },
  'thin-film': {
    id: 'thin-film', title: 'Thin-film interference', symbol: '≈', category: 'Nano-optics',
    description: 'Tune film thickness and refractive index to see the reflected and transmitted fractions of incident light.',
    approximation: 'Lossless film at normal incidence', playback: { key: 'filmThickness', label: 'Film thickness sweep' },
    parameters: [
      slider('filmThickness', 'Film thickness', 0, 800, 1, 110, 'nm'),
      slider('filmIndex', 'Film refractive index', 1.2, 2.5, 0.001, 1.414),
      slider('substrateIndex', 'Substrate refractive index', 1.5, 3.5, 0.01, 2),
      slider('wavelength', 'Wavelength in air', 400, 700, 1, 620, 'nm'),
    ],
    presets: [{ label: 'Bare substrate', values: { filmThickness: 0 } }, { label: 'Quarter-wave coating', values: { filmThickness: 110, wavelength: 622, filmIndex: 1.414, substrateIndex: 2 } }, { label: 'Thick film', values: { filmThickness: 600 } }],
    views: [
      plot('filmSpectrum', 'Spectrum', 'Reflectance vs. wavelength', 'Wavelength (nm)', 'Reflectance (%)', { x: 'wavelength', y: 'reflection' }),
      plot('filmSweep', 'Thickness', 'Reflectance vs. film thickness', 'Film thickness (nm)', 'Reflectance (%)', { x: 'filmThickness', y: 'reflection' }),
    ],
    metrics: [metric('reflection', 'Reflectance', '%'), metric('transmission', 'Transmittance', '%'), metric('opticalThickness', 'Optical thickness', 'nm')],
    exercise: 'Compare the bare substrate with the quarter-wave coating, then vary wavelength and look for a reflection minimum.',
    equation: 'δ = 4πnᶠd/λ     r = (r₀₁ + r₁₂eⁱᵟ)/(1 + r₀₁r₁₂eⁱᵟ)     R = |r|²',
    notes: 'A monochromatic plane wave illuminates a single lossless film from air. The substrate is semi-infinite. The drawn beams are separated sideways so their intensities can be compared.',
    source: { title: 'OpenStax · Interference in thin films', url: 'https://openstax.org/books/university-physics-volume-3/pages/3-4-interference-in-thin-films' },
    scene: { title: 'Coated substrate', note: 'Light enters the layered stack. The returning and transmitted streams show the relative reflected and transmitted intensities.', keys: [['#b4a1ee', 'Coating'], ['#547196', 'Substrate'], ['#f2db9e', 'Light (color varies)']] },
  },
  'quantum-dot': {
    id: 'quantum-dot', title: 'Spherical quantum dot', symbol: '⊙', category: 'Quantum mechanics',
    description: 'Change the size, effective mass, or radial state to explore electron confinement in a spherical quantum dot.',
    approximation: 'Infinite spherical well', playback: { key: 'radius', label: 'Dot radius sweep' },
    parameters: [
      slider('radius', 'Dot radius', 1.5, 15, 0.1, 5, 'nm'),
      slider('mass', 'Effective mass', 0.05, 1, 0.01, 0.19, 'mₑ'),
      slider('mode', 'Radial level (s states)', 1, 3, 1, 1),
    ],
    presets: [{ label: 'Tight confinement', values: { radius: 2 } }, { label: 'One radial node', values: { mode: 2 } }, { label: 'Two radial nodes', values: { mode: 3 } }],
    views: [
      plot('dotProbability', 'Probability', 'Radial probability distribution', 'Radius r (nm)', 'Probability per radius (nm⁻¹)'),
      plot('dotWave', 'Wavefunction', 'Spherically symmetric wavefunction', 'Radius r (nm)', 'ψ(r) (nm⁻³⁄²)'),
    ],
    metrics: [metric('energy', 'Confinement energy', 'eV'), metric('radius', 'Dot radius', 'nm'), metric('nodes', 'Interior radial nodes')],
    exercise: 'Double the radius at a fixed state and compare energies. Then increase the radial level and look for gaps in the cloud.',
    equation: 'Eₙ = ℏ²(πn/R)²/(2m*)     P(r) = (2/R) sin²(πnr/R)',
    notes: 'The model includes only spherically symmetric states and an impenetrable outer boundary. The rotating dots sample radial probability and do not trace electron trajectories.',
    source: { title: 'University of Texas · Infinite spherical potential well', url: 'https://farside.ph.utexas.edu/teaching/qmech/lectures/node81.html' },
    scene: { title: 'Quantum-dot probability cloud', note: 'The sphere bounds the well. Denser dots mark regions where the electron is more likely to be found.', keys: [['#c9b1f4', 'Well boundary'], ['#a4e2fa', 'Probability samples']] },
  },
  'rc-filter': {
    id: 'rc-filter', title: 'RC low-pass filter', symbol: '∿', category: 'Analog circuits',
    description: 'Sweep frequency to see how a resistor and capacitor attenuate and delay a sinusoidal signal.',
    approximation: 'First-order linear RC circuit', playback: { key: 'frequency', label: 'Frequency sweep' },
    parameters: [
      { ...slider('frequency', 'Input frequency', 1, 6, 0.01, 3.3, 'Hz'), logarithmic: true },
      slider('resistance', 'Resistance', 0.5, 20, 0.1, 3.3, 'kΩ'),
      slider('capacitance', 'Capacitance', 1, 100, 1, 22, 'nF'),
      slider('amplitude', 'Input amplitude', 0.5, 5, 0.1, 2, 'V'),
    ],
    presets: [{ label: 'Passband', values: { frequency: 2 } }, { label: 'Near cutoff', values: { frequency: 3.34, resistance: 3.3, capacitance: 22 } }, { label: 'Stopband', values: { frequency: 5 } }],
    views: [
      plot('rcGain', 'Magnitude', 'Bode magnitude', 'log₁₀(f / Hz)', 'Gain (dB)', { x: 'frequency', y: 'gainDb' }),
      plot('rcPhase', 'Phase', 'Bode phase', 'log₁₀(f / Hz)', 'Phase (°)', { x: 'frequency', y: 'phaseDegrees' }),
      plot('rcSignal', 'Output cycle', 'Output voltage over two cycles', 'Time (ms)', 'Output voltage (V)'),
    ],
    metrics: [metric('cutoff', 'Cutoff frequency', 'kHz'), metric('gainDb', 'Voltage gain', 'dB'), metric('phaseDegrees', 'Phase shift', '°')],
    exercise: 'Choose Near cutoff and compare the gain and phase. Then double capacitance and find the new cutoff frequency.',
    equation: 'H(jω) = 1/(1 + jωRC)     f꜀ = 1/(2πRC)',
    notes: 'The output is measured across the capacitor. An ideal source and an unloaded output are assumed. The 3D traces play at a slowed display speed.',
    source: { title: 'University of Colorado Boulder · RC filter response', url: 'https://physicslabs.colorado.edu/courses/phys-3330/lab-guides/lab3/' },
    scene: { title: 'RC circuit and signals', note: 'Compare the input and output traces at the same instant. Output amplitude falls and phase lag grows as frequency rises.', keys: [['#e8acd7', 'Input signal'], ['#8ce2db', 'Output signal'], ['#e8bd84', 'Resistor']] },
  },
  nand: {
    id: 'nand', title: 'CMOS NAND gate', symbol: '⊼', category: 'CMOS circuits',
    description: 'Set two input voltages and watch parallel PMOS devices and a series NMOS stack control the NAND output.',
    approximation: 'Static long-channel CMOS', playback: { key: 'inputA', label: 'Input A sweep' },
    parameters: [
      slider('inputA', 'Input A', 0, 100, 0.5, 40, '% of supply'),
      slider('inputB', 'Input B', 0, 100, 0.5, 100, '% of supply'),
      slider('supply', 'Supply voltage', 1.5, 5, 0.05, 3.3, 'V'),
      slider('threshold', 'Threshold magnitude', 0.3, 0.7, 0.025, 0.5, 'V'),
    ],
    presets: [
      { label: '0 · 0', values: { inputA: 0, inputB: 0 } },
      { label: '0 · 1', values: { inputA: 0, inputB: 100 } },
      { label: '1 · 0', values: { inputA: 100, inputB: 0 } },
      { label: '1 · 1', values: { inputA: 100, inputB: 100 } },
    ],
    views: [
      plot('nandA', 'Sweep A', 'NAND transfer as input A varies', 'Input A voltage (V)', 'Output voltage (V)', { x: 'inputA', y: 'output', fromMetric: true }),
      plot('nandB', 'Sweep B', 'NAND transfer as input B varies', 'Input B voltage (V)', 'Output voltage (V)', { x: 'inputB', y: 'output', fromMetric: true }),
    ],
    metrics: [metric('output', 'Output voltage', 'V'), metric('current', 'DC supply current', 'mA'), metric('inputB', 'Input B voltage', 'V')],
    exercise: 'Try all four logic presets. Then hold B high and sweep A to compare the transfer with a CMOS inverter.',
    equation: 'Y = ¬(A ∧ B)     Iₚₐ + Iₚᵦ = Iₙₐ = Iₙᵦ',
    notes: 'The DC solver balances both PMOS currents against the current through the NMOS stack, including its internal node. Body effect and capacitive switching are omitted.',
    source: { title: 'MIT · Static CMOS NAND networks', url: 'https://web.mit.edu/course/6/6.012/SPR98/www/lectures/S98_Lecture13.pdf#page=10' },
    scene: { title: 'NAND transistor network', note: 'Two pink pull-up devices sit in parallel. Both blue pull-down devices must conduct to pull the green output to ground.', keys: [['#efa4c9', 'Parallel PMOS'], ['#7cbefa', 'Series NMOS'], ['#a7efd3', 'Output voltage']] },
  },
  mems: {
    id: 'mems', title: 'Capacitive MEMS accelerometer', symbol: '↔', category: 'MEMS sensors',
    description: 'Accelerate the sensor and watch the suspended proof mass change the gaps at two capacitive electrodes.',
    approximation: 'Quasi-static mass–spring model', playback: { key: 'acceleration', label: 'Acceleration sweep' },
    parameters: [
      slider('acceleration', 'Case acceleration', -25, 25, 0.25, 10, 'g'),
      slider('proofMass', 'Proof mass', 0.5, 8, 0.1, 4, 'µg'),
      slider('stiffness', 'Spring stiffness', 0.25, 6, 0.05, 0.5, 'N/m'),
      slider('gap', 'Rest gap', 0.8, 5, 0.1, 2.5, 'µm'),
    ],
    presets: [
      { label: 'At rest', values: { acceleration: 0 } },
      { label: 'Reverse acceleration', values: { acceleration: -10 } },
      { label: 'Travel limit', values: { acceleration: 25, proofMass: 8, stiffness: 0.25, gap: 1 } },
    ],
    views: [
      plot('memsDisplacement', 'Displacement', 'Proof-mass displacement vs acceleration', 'Case acceleration (g)', 'Displacement (µm)',
        { x: 'acceleration', y: 'displacement', fromMetric: true }),
      plot('memsCapacitance', 'Differential capacitance', 'Differential capacitance vs acceleration', 'Case acceleration (g)', 'Differential capacitance (fF)',
        { x: 'acceleration', y: 'differential', fromMetric: true }),
    ],
    metrics: [metric('displacement', 'Displacement', 'µm'), metric('differential', 'Differential capacitance', 'fF'),
      metric('resonance', 'Natural frequency', 'kHz')],
    exercise: 'Reverse the acceleration and compare the signs of displacement and differential capacitance. Then lower the stiffness and find where the travel stop flattens the curves.',
    equation: 'x = clamp(−ma/k, −0.7d, +0.7d)     ΔC = ε₀A/(d − x) − ε₀A/(d + x)     f₀ = √(k/m)/(2π)',
    notes: 'The model uses one axis and identical 0.01 mm² air-gap electrodes. Each travel stop sits 70% of a rest gap from the center. The views scale the motion for visibility. The static response omits damping, fringe fields, and readout electronics.',
    source: { title: 'Dartmouth · The physics of a proof mass', url: 'https://engs28book.thayer.dartmouth.edu/subsec-day13x-physics' },
    scene: { title: 'Suspended proof mass', note: 'The proof mass moves opposite the case acceleration. The closer electrode gains capacitance while the farther electrode loses it.',
      keys: [['#b4a1ee', 'Proof mass'], ['#8bc8fc', 'Fixed electrodes'], ['#f7c18a', 'Suspension springs']] },
  },
};
