import type { ModelId } from './models';

type Definition = readonly [symbol: string, meaning: string];

const drainCurrent = ['Iᴅ', 'Current flowing through the channel from drain to source.'] as const;
const transconductance = ['gₘ', 'How much drain current changes per volt of gate voltage at this operating point.'] as const;
const carrierDepletion = ['W', 'Total width of the region near the junction depleted of mobile carriers.'] as const;
const oscillationFrequency = ['f', 'Number of complete oscillation cycles per second.'] as const;
const interiorNodes = ['N', 'Number of zeros of the wavefunction between its boundaries.'] as const;
const stateEnergy = ['Eₙ', 'Energy of the selected quantum state.'] as const;
const outputVoltage = ['Vₒᵤₜ', 'Steady voltage at the output for the selected inputs.'] as const;
const supplyCurrent = ['Iᴅᴅ', 'Steady current drawn from the supply at the selected inputs.'] as const;

export const metricDefinitions: Record<ModelId, Record<string, Definition>> = {
  pn: {
    width: carrierDepletion,
    builtIn: ['Vᵦᵢ', 'Voltage that forms across the junction even when no external bias is applied.'],
    peakField: ['|E|ₘₐₓ', 'Largest electric field magnitude in the depletion region.'],
  },
  mosfet: {
    current: drainCurrent,
    overdrive: ['Vₒᵥ = Vɢₛ − Vₜ', 'Gate–source voltage minus the threshold voltage. A positive value means the channel can conduct.'],
    gm: transconductance,
  },
  well: {
    energy: stateEnergy,
    spacing: ['ΔE = Eₙ₊₁ − Eₙ', 'Energy needed to reach the next higher state.'],
    nodes: interiorNodes,
  },
  diffusion: {
    spread: ['σ', 'Standard deviation of the carrier cloud. A larger value means the pulse has spread farther.'],
    remaining: ['N / N₀', 'Fraction of the original excess carriers still present after recombination.'],
    peak: ['Δnₘₐₓ', 'Largest excess carrier concentration in the pulse at the selected time.'],
  },
  tunneling: {
    transmission: ['T', 'Fraction of incoming particle flux that passes through the barrier.'],
    reflection: ['R', 'Fraction of incoming particle flux that returns from the barrier.'],
    energyGap: ['E − V₀', 'Particle energy minus the barrier height. A negative value places the energy below the barrier.'],
  },
  moscap: {
    cv: ['C/A', 'High-frequency gate capacitance per unit area at the selected gate voltage.'],
    depletionWidth: ['Wᴅ', 'Depth of the silicon region depleted of mobile carriers below the gate.'],
    threshold: ['Vₜ', 'Gate voltage at the onset of strong inversion in this model.'],
  },
  bjt: {
    collector: ['I꜀', 'Current at the collector terminal for the selected base and collector biases.'],
    base: ['Iᵦ', 'Current at the base terminal for the selected biases.'],
    vbc: ['Vᵦ꜀', 'Base voltage minus collector voltage. A positive value forward-biases this junction.'],
  },
  schottky: {
    width: ['Wᴅ', 'Depth of the depleted region on the silicon side of the metal contact.'],
    builtIn: ['Vᵦᵢ', 'Voltage across the depleted silicon at zero applied bias.'],
    capacitance: ['C/A', 'Depletion capacitance per unit area at the selected bias.'],
  },
  photodiode: {
    current: ['Iᴅ', 'Net diode current at the selected bias and incident optical power.'],
    efficiency: ['η', 'Fraction of incident photons that produce a collected charge carrier.'],
    responsivity: ['ℛ', 'Photocurrent produced per watt of incident optical power.'],
  },
  oscillator: {
    energy: stateEnergy,
    length: ['ℓ₀', 'Characteristic length that sets the spatial scale of the oscillator wavefunction.'],
    nodes: interiorNodes,
  },
  inverter: {
    input: ['Vᵢₙ', 'Voltage applied to the joined gates of the inverter transistors.'],
    output: outputVoltage,
    current: supplyCurrent,
  },
  led: {
    wavelength: ['λₚ', 'Wavelength at the peak of the emitted spectrum.'],
    power: ['Pₒₚₜ', 'Total optical power emitted at the selected drive current.'],
    photonRate: ['Φ', 'Number of photons emitted per second.'],
  },
  hall: {
    hallVoltage: ['Vₕ', 'Voltage difference across the Hall bar produced by the magnetic field.'],
    hallField: ['Eₕ', 'Electric field across the bar associated with the Hall voltage.'],
    drift: ['|vᴅ|', 'Average speed of the moving charge carriers along the bar.'],
  },
  'single-electron': {
    conductance: ['G/Gₚ', 'Island conductance as a fraction of the value at a conductance peak.'],
    charging: ['E꜀', 'Electrostatic energy scale for charging the island by one electron.'],
    detuning: ['|ΔE|', 'Energy difference between the two neighboring charge states of the island.'],
  },
  ring: {
    frequency: oscillationFrequency,
    period: ['T', 'Time needed for one complete oscillator cycle.'],
    delay: ['tₚ', 'Propagation delay through one inverter stage.'],
  },
  zener: {
    terminal: ['Vᴅ', 'Voltage across the diode at the selected circuit operating point.'],
    current: ['Iᴅ', 'Current through the diode and series resistor.'],
    power: ['Pᴅ = Vᴅ Iᴅ', 'Electrical power dissipated by the diode.'],
  },
  varactor: {
    capacitance: ['Cⱼ', 'Junction capacitance at the selected reverse bias.'],
    width: carrierDepletion,
    resonance: ['f₀', 'Resonant frequency when the junction capacitance is paired with the lab inductor.'],
  },
  solar: {
    current: ['I', 'Current delivered by the cell at the selected terminal voltage.'],
    power: ['P = VI', 'Electrical power delivered at the selected terminal voltage.'],
    maximumPower: ['Pₘₚₚ', 'Highest electrical power the cell can deliver across the voltage sweep.'],
  },
  jfet: {
    current: drainCurrent,
    knee: ['Vᴅₛ,ₛₐₜ', 'Drain–source voltage where the output curve enters saturation.'],
    gm: transconductance,
  },
  thermistor: {
    resistance: ['R', 'Resistance of the thermistor at the selected temperature.'],
    voltage: ['Vₛ = IR', 'Voltage produced by the sensing current through the thermistor.'],
    coefficient: ['α', 'Percent change in resistance per kelvin near the selected temperature.'],
  },
  'four-probe': {
    sheet: ['Rₛ', 'Electrical resistance of a square of the film, measured in ohms per square.'],
    sensed: ['Vₛ', 'Voltage between the two inner probes while current flows through the outer probes.'],
    resistivity: ['ρ', 'Material resistivity inferred from the sheet resistance and film thickness.'],
  },
  'thin-film': {
    reflection: ['R', 'Fraction of incident optical power reflected by the film stack.'],
    transmission: ['T', 'Fraction of incident optical power transmitted through the film stack.'],
    opticalThickness: ['nd', 'Film thickness multiplied by the film refractive index.'],
  },
  'quantum-dot': {
    energy: ['E', 'Energy of the selected confined state in the spherical dot.'],
    radius: ['R', 'Distance from the center to the confining wall.'],
    nodes: ['Nᵣ', 'Number of zeros of the radial wavefunction inside the dot.'],
  },
  'rc-filter': {
    cutoff: ['f꜀', 'Frequency where the output amplitude is about 71% of the low-frequency amplitude.'],
    gainDb: ['20 log₁₀ |H|', 'Ratio of output amplitude to input amplitude, expressed in decibels.'],
    phaseDegrees: ['∠H', 'Phase of the output relative to the input. Negative values indicate lag.'],
  },
  nand: {
    output: outputVoltage,
    current: supplyCurrent,
    inputB: ['Vᵦ', 'Voltage on the second input of the NAND gate.'],
  },
  mems: {
    displacement: ['x', 'Signed movement of the suspended mass away from its centered position.'],
    differential: ['ΔC', 'Difference between the capacitances on the two sides of the moving mass.'],
    resonance: ['f₀', 'Natural oscillation frequency of the suspended mass and springs.'],
  },
  sram: {
    q: ['VQ', 'Voltage at the storage node that represents the stored bit.'],
    qb: ['VQ̅', 'Voltage at the complementary storage node.'],
    bitline: ['ΔVᴮᴸ', 'Voltage difference between the two bitlines at the selected time.'],
  },
  'common-source': {
    drain: ['Vᴅ', 'Instantaneous output voltage at the drain at the selected signal phase.'],
    quiescent: ['Vᴅ,Q', 'Drain voltage set by the DC gate bias with the input signal centered.'],
    gain: ['Aᵥ', 'Change in drain voltage per volt of small gate-voltage change near the bias point.'],
  },
  drude: {
    real: ['Re σ', 'Part of the conductivity that produces current in phase with the applied field.'],
    quadrature: ['Im σ', 'Conductivity component associated with current a quarter cycle out of phase with the applied field.'],
    lag: ['φ', 'Angle by which the current response lags the electric field.'],
  },
  'strain-bridge': {
    bridgeOutput: ['Vᵦᵣ', 'Voltage difference between the two output nodes of the bridge.'],
    resistance: ['Rɢ', 'Resistance of the strain gauge at the selected strain.'],
    ratio: ['Vᵦᵣ / Vₑₓ', 'Bridge output voltage divided by the excitation voltage.'],
  },
};
