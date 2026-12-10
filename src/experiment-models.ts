import type { Model } from './models';

export const experimentModels: Model[] = [
  {
    id: 'led', title: 'Light-emitting diode', symbol: '✦', category: 'Optoelectronics',
    description: 'Watch photons leave the active layer as you change drive current, bandgap energy, or efficiency.',
    approximation: 'Direct-gap emission',
    playback: { key: 'current', label: 'Drive current sweep' },
    parameters: [
      { key: 'current', name: 'Drive current', min: 0, max: 50, step: 0.5, initial: 18, unit: 'mA' },
      { key: 'gap', name: 'Bandgap energy', min: 1.65, max: 3.25, step: 0.01, initial: 1.98, unit: 'eV' },
      { key: 'efficiency', name: 'External quantum efficiency', min: 0, max: 80, step: 1, initial: 32, unit: '%' },
    ],
    presets: [
      { label: 'Off', values: { current: 0 } },
      { label: 'Red', values: { current: 18, gap: 1.98 } },
      { label: 'Blue', values: { current: 18, gap: 2.72 } },
    ],
    views: [
      { id: 'spectrum', label: 'Spectrum', title: 'Emitted optical spectrum', x: 'Wavelength (nm)', y: 'Optical power density (µW/nm)' },
      { id: 'ledPower', label: 'Light output', title: 'Optical power vs. drive current', x: 'Drive current (mA)', y: 'Optical power (mW)' },
    ],
    metrics: [
      { key: 'wavelength', name: 'Peak wavelength', unit: 'nm' },
      { key: 'power', name: 'Optical power', unit: 'mW' },
      { key: 'photonRate', name: 'Photon rate', unit: '×10¹⁶ s⁻¹' },
    ],
    exercise: 'Compare the Red and Blue presets. Then sweep current and watch how the spectrum changes at fixed bandgap.',
    equation: 'λₚ ≈ hc/Eɢ    P ≈ ηₑₓₜ(I/q)Eɢ',
    notes: 'The model approximates photon energy by the direct bandgap and holds external quantum efficiency fixed during each current sweep. The spectrum uses a Gaussian with a 25 nm full width at half maximum. The 3D colors and photon motion are schematic.',
    source: { title: 'IET · Photon energy and external quantum efficiency in LEDs', url: 'https://doi.org/10.1049/ote2.12083' },
  },
  {
    id: 'hall', title: 'Hall effect', symbol: '⊥', category: 'Carrier transport',
    description: 'Reverse the magnetic field or change the carrier type to see the transverse voltage change sign.',
    approximation: 'Single-carrier Hall bar',
    playback: { key: 'field', label: 'Magnetic field sweep' },
    parameters: [
      { key: 'field', name: 'Magnetic field', min: -2, max: 2, step: 0.05, initial: 1, unit: 'T' },
      { key: 'current', name: 'Current through bar', min: 0, max: 5, step: 0.05, initial: 2, unit: 'mA' },
      { key: 'density', name: 'Carrier density', min: 16, max: 19, step: 0.1, initial: 17, unit: 'cm⁻³', logarithmic: true },
      { key: 'thickness', name: 'Bar thickness', min: 5, max: 40, step: 0.5, initial: 10, unit: 'µm' },
      { key: 'carrier', name: 'Carrier charge', min: -1, max: 1, step: 2, initial: -1, unit: 'e' },
    ],
    presets: [
      { label: 'Electrons', values: { carrier: -1, field: 1 } },
      { label: 'Holes', values: { carrier: 1, field: 1 } },
      { label: 'No field', values: { field: 0 } },
    ],
    views: [
      { id: 'hallSweep', label: 'Hall voltage', title: 'Hall voltage vs. magnetic field', x: 'Magnetic field (T)', y: 'Hall voltage (mV)' },
      { id: 'hallPotential', label: 'Across the bar', title: 'Transverse potential profile', x: 'Position across bar (µm)', y: 'Potential (mV)' },
    ],
    metrics: [
      { key: 'hallVoltage', name: 'Hall voltage', unit: 'mV' },
      { key: 'hallField', name: 'Transverse electric field', unit: 'V/m' },
      { key: 'drift', name: 'Drift speed', unit: 'm/s' },
    ],
    exercise: 'Compare Electrons and Holes at the same field. Double the bar thickness and check the new voltage.',
    equation: 'Vʜ = IB/(nqₛt)    E⊥ = −Vʜ/w',
    notes: 'The bar is 120 µm wide and contains one uniform carrier species. The signed carrier charge is qₛ. The voltage is the potential at the front contact minus the potential at the back contact. The view exaggerates the edge accumulation for visibility.',
    source: { title: 'OpenStax · The Hall effect', url: 'https://openstax.org/books/university-physics-volume-2/pages/11-6-the-hall-effect' },
  },
  {
    id: 'single-electron', title: 'Single-electron transistor', symbol: '•', category: 'Nanoelectronics',
    description: 'Tune the gate to align two charge states and watch tunneling become possible through a small island.',
    approximation: 'Linear-response Coulomb blockade',
    playback: { key: 'gateCharge', label: 'Gate charge sweep' },
    parameters: [
      { key: 'gateCharge', name: 'Induced gate charge', min: 0, max: 3, step: 0.0025, initial: 0.52, unit: 'e' },
      { key: 'capacitance', name: 'Total island capacitance', min: 6, max: 30, step: 0.5, initial: 16, unit: 'aF' },
      { key: 'temperature', name: 'Temperature', min: 0.8, max: 4, step: 0.05, initial: 1.5, unit: 'K' },
    ],
    presets: [
      { label: 'Blocked', values: { gateCharge: 0.25 } },
      { label: 'Charge degeneracy', values: { gateCharge: 0.5 } },
      { label: 'Thermal broadening', values: { gateCharge: 0.55, temperature: 4 } },
    ],
    views: [
      { id: 'conductance', label: 'Conductance', title: 'Coulomb-blockade conductance peaks', x: 'Induced gate charge (e)', y: 'Conductance (% of peak)', yRange: [0, 100] },
      { id: 'islandCharge', label: 'Island charge', title: 'Mean excess electron number on the island', x: 'Induced gate charge (e)', y: 'Mean excess electrons' },
    ],
    metrics: [
      { key: 'conductance', name: 'Conductance', unit: '% of peak' },
      { key: 'charging', name: 'Charging energy', unit: 'meV' },
      { key: 'detuning', name: 'Charge-state energy gap', unit: 'meV' },
    ],
    exercise: 'Find a conductance peak, then raise the temperature and compare the width of the peak.',
    equation: 'E꜀ = q²/(2CΣ)    G/Gₘₐₓ ≈ sech²[Δ/(2kʙT)]',
    notes: 'The constant-interaction model keeps the two nearest charge states and approximates a nondegenerate resonance in the weak-tunneling limit. The probe bias is infinitesimal. Particle motion shows possible tunneling events with a slowed display rate.',
    source: { title: 'Beenakker · Coulomb-blockade oscillations in a quantum dot', url: 'https://doi.org/10.1103/PhysRevB.44.1646' },
  },
  {
    id: 'ring', title: 'CMOS ring oscillator', symbol: '⟳', category: 'CMOS circuits',
    description: 'Follow switching around an odd loop of inverters and see how load and stage count change its frequency.',
    approximation: 'Equal-delay RC stages',
    playback: { key: 'load', label: 'Load capacitance sweep' },
    parameters: [
      { key: 'load', name: 'Load per stage', min: 1, max: 60, step: 1, initial: 15, unit: 'fF' },
      { key: 'resistance', name: 'Effective resistance', min: 1, max: 20, step: 0.25, initial: 6, unit: 'kΩ' },
      { key: 'stages', name: 'Inverter stages', min: 3, max: 11, step: 2, initial: 5, unit: '' },
      { key: 'supply', name: 'Supply voltage', min: 0.8, max: 3.3, step: 0.05, initial: 1.8, unit: 'V' },
    ],
    presets: [
      { label: 'Three stages', values: { stages: 3 } },
      { label: 'Nine stages', values: { stages: 9 } },
      { label: 'Heavy load', values: { load: 50 } },
    ],
    views: [
      { id: 'stageOne', label: 'Stage 1', title: 'First inverter output over two cycles', x: 'Time (ns)', y: 'Output voltage (V)' },
      { id: 'stageTwo', label: 'Stage 2', title: 'Second inverter output over two cycles', x: 'Time (ns)', y: 'Output voltage (V)' },
    ],
    metrics: [
      { key: 'frequency', name: 'Frequency', unit: 'GHz' },
      { key: 'period', name: 'Period', unit: 'ns' },
      { key: 'delay', name: 'Delay per stage', unit: 'ps' },
    ],
    exercise: 'Switch from three to nine stages. Compare the period, then increase load at fixed stage count.',
    equation: 'tₚ ≈ RC ln(2)    T = 2Ntₚ    f = 1/T',
    notes: 'Identical inverters have symmetric RC delays and idealized transitions. Supply voltage sets the swing at fixed effective resistance. The 3D timing is slowed for display.',
    source: { title: 'Texas A&M · CMOS inverter ring oscillators', url: 'https://people.engr.tamu.edu/spalermo/ecen620/lecture07_ee620_vcos.pdf#page=14' },
  },
];
