import type { Model } from './models';

export const additionalModels: Model[] = [
  {
    id: 'schottky', title: 'Schottky diode', symbol: '│', category: 'Device physics',
    description: 'See how a metal contact depletes the silicon next to it as you change bias or donor doping.',
    approximation: 'Metal–silicon depletion',
    playback: { key: 'bias', label: 'Bias sweep' },
    parameters: [
      { key: 'bias', name: 'Applied bias', min: -3, max: 0.2, step: 0.025, initial: -0.75, unit: 'V' },
      { key: 'barrier', name: 'Barrier height', min: 0.55, max: 0.85, step: 0.01, initial: 0.7, unit: 'eV' },
      { key: 'donors', name: 'Donor doping', min: 15, max: 18, step: 0.1, initial: 16, unit: 'cm⁻³', logarithmic: true },
    ],
    presets: [
      { label: 'Equilibrium', values: { bias: 0 } },
      { label: 'Reverse bias', values: { bias: -2.5 } },
      { label: 'Higher doping', values: { donors: 17.5 } },
    ],
    views: [
      { id: 'field', label: 'Field', title: 'Electric field in silicon', x: 'Depth from contact (µm)', y: '|E| (kV/cm)' },
      { id: 'potential', label: 'Potential', title: 'Electrostatic potential', x: 'Depth from contact (µm)', y: 'φ (V)' },
    ],
    metrics: [
      { key: 'width', name: 'Depletion depth', unit: 'µm' },
      { key: 'builtIn', name: 'Built-in potential', unit: 'V' },
      { key: 'capacitance', name: 'Capacitance / area', unit: 'fF/µm²' },
    ],
    exercise: 'Switch from equilibrium to reverse bias. Compare the depletion depth and capacitance.',
    equation: 'W = √[2εₛ(Vᵦᵢ − Vₐ)/(qNᴅ)]',
    notes: 'An ideal metal contact meets uniformly doped n-type silicon at 300 K. The model treats the depletion region as fully ionized and omits current transport, tunneling and barrier lowering.',
    source: { title: 'MIT OpenCourseWare · Metal–semiconductor junctions', url: 'https://live.ocw.mit.edu/courses/6-720j-integrated-microelectronic-devices-spring-2007/890975f8ac0c23564d100ddea3072937_lecture17.pdf' },
  },
  {
    id: 'photodiode', title: 'Photodiode', symbol: '☉', category: 'Optoelectronics',
    description: 'Change the illumination to see optical absorption through silicon and the resulting photocurrent.',
    approximation: 'Optical absorption model',
    playback: { key: 'light', label: 'Light power sweep' },
    parameters: [
      { key: 'light', name: 'Incident optical power', min: 0, max: 100, step: 1, initial: 30, unit: 'µW' },
      { key: 'wavelength', name: 'Wavelength', min: 400, max: 1050, step: 5, initial: 650, unit: 'nm' },
      { key: 'absorption', name: 'Absorption length', min: 0.5, max: 30, step: 0.25, initial: 4, unit: 'µm' },
      { key: 'bias', name: 'Junction bias', min: -3, max: 0.55, step: 0.025, initial: -1, unit: 'V' },
    ],
    presets: [
      { label: 'Dark', values: { light: 0 } },
      { label: 'Bright', values: { light: 85 } },
      { label: 'Deep penetration', values: { absorption: 20 } },
    ],
    views: [
      { id: 'photoCurrent', label: 'Current', title: 'Illuminated I–V characteristic', x: 'Junction bias (V)', y: 'Diode current (µA)' },
      { id: 'opticalPower', label: 'Absorption', title: 'Optical power inside silicon', x: 'Depth (µm)', y: 'Remaining optical power (µW)' },
    ],
    metrics: [
      { key: 'current', name: 'Diode current', unit: 'µA' },
      { key: 'efficiency', name: 'Quantum efficiency', unit: '%' },
      { key: 'responsivity', name: 'Responsivity', unit: 'A/W' },
    ],
    exercise: 'Increase absorption length at fixed power and wavelength. Look for deeper illumination and a smaller photocurrent.',
    equation: 'P(x) = P₀e⁻ˣ⁄ᴸ    R = ηqλ/(hc)',
    notes: 'The active silicon layer is 12 µm thick, and every absorbed photon contributes one collected electron. Wavelength and effective absorption length are independent controls. The beam uses a schematic color above the visible range.',
    source: { title: 'University of Colorado Boulder · Photodiode response', url: 'https://physicslabs.colorado.edu/courses/phys-3330/lab-guides/lab6/' },
  },
  {
    id: 'oscillator', title: 'Quantum harmonic oscillator', symbol: '∪', category: 'Quantum mechanics',
    description: 'Explore stationary wavefunctions in a parabolic potential and see how stronger confinement changes their shape.',
    approximation: 'Parabolic confinement',
    playback: { key: 'spacing', label: 'Confinement sweep' },
    parameters: [
      { key: 'spacing', name: 'Energy spacing ℏω', min: 20, max: 120, step: 1, initial: 42, unit: 'meV' },
      { key: 'mass', name: 'Effective mass', min: 0.1, max: 1, step: 0.01, initial: 0.19, unit: 'mₑ' },
      { key: 'state', name: 'Quantum number n', min: 0, max: 5, step: 1, initial: 1, unit: '' },
    ],
    presets: [
      { label: 'Ground state', values: { state: 0 } },
      { label: 'Higher state', values: { state: 4 } },
      { label: 'Tight confinement', values: { spacing: 100 } },
    ],
    views: [
      { id: 'density', label: 'Probability', title: 'Oscillator probability density', x: 'Position x (nm)', y: '|ψ|² (nm⁻¹)' },
      { id: 'wave', label: 'Wavefunction', title: 'Oscillator wavefunction', x: 'Position x (nm)', y: 'ψ (nm⁻½)' },
    ],
    metrics: [
      { key: 'energy', name: 'State energy', unit: 'meV' },
      { key: 'length', name: 'Oscillator length', unit: 'nm' },
      { key: 'nodes', name: 'Interior nodes', unit: '' },
    ],
    exercise: 'Increase the energy spacing at fixed mass and state. Then change the state and count the nodes.',
    equation: 'Eₙ = ℏω(n + ½)    ℓ = √[ℏ/(m*ω)]',
    notes: 'The 1D wavefunction is normalized and uses Hermite functions with a constant effective mass. The 3D planes mark classical turning points. The quantum wavefunction can extend past them.',
    source: { title: 'University of Texas · Harmonic oscillator', url: 'https://farside.ph.utexas.edu/teaching/sm1/Thermalhtml/node147.html' },
  },
  {
    id: 'inverter', title: 'CMOS inverter', symbol: '¬', category: 'CMOS circuits',
    description: 'Sweep the input to watch the pull-up and pull-down trade control while the output switches between the rails.',
    approximation: 'DC transfer model',
    playback: { key: 'level', label: 'Input level sweep' },
    parameters: [
      { key: 'level', name: 'Input level', min: 0, max: 100, step: 0.5, initial: 45, unit: '% of supply' },
      { key: 'supply', name: 'Supply voltage', min: 1.5, max: 5, step: 0.05, initial: 3.3, unit: 'V' },
      { key: 'threshold', name: 'Threshold magnitude', min: 0.25, max: 0.7, step: 0.025, initial: 0.5, unit: 'V' },
      { key: 'ratio', name: 'PMOS / NMOS strength', min: 0.4, max: 2.5, step: 0.05, initial: 1, unit: '' },
    ],
    presets: [
      { label: 'Logic low', values: { level: 0 } },
      { label: 'Switching point', values: { level: 50 } },
      { label: 'Logic high', values: { level: 100 } },
    ],
    views: [
      { id: 'inverterOutput', label: 'Transfer', title: 'Inverter voltage transfer', x: 'Input voltage (V)', y: 'Output voltage (V)' },
      { id: 'inverterSupply', label: 'Supply current', title: 'DC supply current', x: 'Input voltage (V)', y: 'Supply current (mA)' },
    ],
    metrics: [
      { key: 'input', name: 'Input voltage', unit: 'V' },
      { key: 'output', name: 'Output voltage', unit: 'V' },
      { key: 'current', name: 'Supply current', unit: 'mA' },
    ],
    exercise: 'Play the input sweep, then increase PMOS strength and compare where the output switches.',
    equation: 'Iₙ(Vᵢₙ, Vₒᵤₜ) = Iₚ(Vᴅᴅ − Vᵢₙ, Vᴅᴅ − Vₒᵤₜ)',
    notes: 'The DC solution balances long-channel NMOS and PMOS currents with a small fixed channel-length modulation term. The view shows gate overdrive and the settled output level. It does not model propagation delay or capacitive loading.',
    source: { title: 'USC · CMOS inverter voltage transfer', url: 'https://khan.usc.edu/assets/textbook/ee105/ee105-lecture-10-devices-2.pdf#page=27' },
  },
];
