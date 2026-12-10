import java.util.LinkedHashMap;
import java.util.Map;
import java.util.StringJoiner;
import java.util.function.DoubleUnaryOperator;

final class DeviceModels {
    private static final double Q = 1.602176634e-19;
    private static final double K = 1.380649e-23;
    private static final double EPS_0 = 8.8541878128e-12;
    private static final double H = 6.62607015e-34;
    private static final double HBAR = H / (2 * Math.PI);
    private static final double C = 299792458;
    private static final double M_E = 9.1093837139e-31;
    private static final int SAMPLES = 241;
    private static final double MIN_JUNCTION_BIAS = -5;

    private DeviceModels() {}

    record Plot(double[] x, double[] y, double[] imaginary) {
        Plot(double[] x, double[] y) {
            this(x, y, null);
        }

        String json() {
            String complexPart = imaginary == null ? "" : ",\"imaginary\":" + arrayJson(imaginary);
            return "{\"x\":" + arrayJson(x) + ",\"y\":" + arrayJson(y) + complexPart + "}";
        }

        private static String arrayJson(double[] values) {
            var json = new StringJoiner(",", "[", "]");
            for (double value : values) json.add(Double.toString(value));
            return json.toString();
        }
    }

    record Simulation(Map<String, Double> metrics, Map<String, Plot> plots, String regime) {
        String json() {
            var values = new StringJoiner(",", "{", "}");
            metrics.forEach((name, value) -> values.add("\"" + name + "\":" + value));
            var curves = new StringJoiner(",", "{", "}");
            plots.forEach((name, plot) -> curves.add("\"" + name + "\":" + plot.json()));
            return "{\"metrics\":" + values + ",\"plots\":" + curves +
                    ",\"regime\":\"" + regime + "\"}";
        }
    }

    static Simulation simulate(String model, Map<String, String> parameters) {
        return switch (model) {
            case "pn" -> junction(parameters);
            case "mosfet" -> mosfet(parameters);
            case "well" -> well(parameters);
            case "diffusion" -> diffusion(parameters);
            case "tunneling" -> tunneling(parameters);
            case "moscap" -> mosCapacitor(parameters);
            case "bjt" -> bjt(parameters);
            case "schottky" -> schottky(parameters);
            case "photodiode" -> photodiode(parameters);
            case "oscillator" -> oscillator(parameters);
            case "inverter" -> inverter(parameters);
            default -> throw new IllegalArgumentException("Unknown model");
        };
    }

    private static Simulation junction(Map<String, String> p) {
        // Convert concentrations in cm⁻³ to m⁻³ for the electrostatics.
        double na = Math.pow(10, value(p, "na", 14, 18)) * 1e6;
        double nd = Math.pow(10, value(p, "nd", 14, 18)) * 1e6;
        double bias = value(p, "bias", MIN_JUNCTION_BIAS, 0.4);
        double temperature = value(p, "temperature", 250, 350);
        double thermalVoltage = K * temperature / Q;
        double gap = siliconGap(temperature);
        double gap300 = siliconGap(300);
        double ni = 1e16 * Math.pow(temperature / 300, 1.5)
            * Math.exp(gap300 / (2 * K * 300 / Q) - gap / (2 * thermalVoltage));
        double builtIn = thermalVoltage * Math.log(na * nd / (ni * ni));
        double drop = builtIn - bias;
        if (drop < 0.05) {
            throw new IllegalArgumentException("Reduce forward bias to leave at least 0.05 V across the depletion region.");
        }

        double eps = 11.7 * EPS_0;
        double width = Math.sqrt(2 * eps * drop / Q * (1 / na + 1 / nd));
        double xp = width * nd / (na + nd);
        double xn = width * na / (na + nd);
        double halfSpan = 1.2 * Math.max(xp, xn);
        // Hold the cross-section scale fixed during a bias sweep.
        double sectionSpan = halfSpan * Math.sqrt((builtIn - MIN_JUNCTION_BIAS) / drop);
        double[] x = junctionPositions(xp, xn, halfSpan);

        Plot field = evaluate(x, position -> {
            if (position < -xp || position > xn) return 0;
            double slope = position <= 0 ? na * (position + xp) : nd * (xn - position);
            return Q * slope / eps / 1e5; // V/m to kV/cm, plotted as magnitude.
        }, 1e6);
        Plot potential = evaluate(x, position -> {
            if (position <= -xp) return 0;
            if (position >= xn) return drop;
            if (position <= 0) return Q * na * Math.pow(position + xp, 2) / (2 * eps);
            return drop - Q * nd * Math.pow(xn - position, 2) / (2 * eps);
        }, 1e6);
        Plot charge = evaluate(x, position -> {
            if (position < -xp || position >= xn) return 0;
            return position < 0 ? -Q * na : Q * nd;
        }, 1e6);

        return new Simulation(
            Map.of("width", width * 1e6, "builtIn", builtIn, "peakField", 2 * drop / width / 1e5,
                   "xp", xp * 1e6, "xn", xn * 1e6, "drop", drop, "capacitance", eps / width * 1e5,
                   "sectionSpan", sectionSpan * 1e6),
            Map.of("field", field, "potential", potential, "charge", charge),
            bias < 0 ? "Reverse bias" : bias > 0 ? "Forward bias" : "Equilibrium");
    }

    private static double siliconGap(double temperature) {
        return 1.17 - 4.73e-4 * temperature * temperature / (temperature + 636);
    }

    private static double[] junctionPositions(double xp, double xn, double span) {
        // Refine each interval independently so highly asymmetric doping still resolves both sides.
        double[] edges = {-span, -xp, 0, xn, span};
        double[] positions = new double[SAMPLES];
        int segmentSize = (SAMPLES - 1) / 4;
        int index = 0;
        for (int segment = 0; segment < edges.length - 1; segment++) {
            for (int i = 0; i < segmentSize; i++) {
                positions[index++] = edges[segment] + (edges[segment + 1] - edges[segment]) * i / segmentSize;
            }
        }
        positions[index] = span;
        return positions;
    }

    private static Simulation mosfet(Map<String, String> p) {
        double vgs = value(p, "vgs", 0, 3);
        double vds = value(p, "vds", 0, 3);
        double threshold = value(p, "threshold", 0.2, 1.5);
        double ratio = value(p, "ratio", 1, 50);
        double overdrive = Math.max(0, vgs - threshold);
        double beta = 100e-6 * ratio; // μₙ Cₒₓ = 100 µA/V².
        double current = drainCurrent(vgs, vds, threshold, beta) * 1e3;
        double gm = beta * Math.min(overdrive, vds) * 1e3;
        double drainOverdrive = Math.max(0, overdrive - vds);
        // Treat round-off below the slider's precision as the pinch-off boundary.
        if (drainOverdrive < 1e-12) drainOverdrive = 0;
        String region = overdrive == 0 ? "Cutoff" : drainOverdrive > 0 ? "Triode" : "Saturation";
        double[] voltages = positions(0, 3);
        return new Simulation(Map.of("current", current, "overdrive", vgs - threshold, "gm", gm,
                                     "sourceInversion", overdrive, "drainInversion", drainOverdrive),
            Map.of("output", evaluate(voltages, v -> drainCurrent(vgs, v, threshold, beta) * 1e3, 1),
                   "transfer", evaluate(voltages, v -> drainCurrent(v, vds, threshold, beta) * 1e3, 1)),
            region);
    }

    private static double drainCurrent(double gate, double drain, double threshold, double beta) {
        double overdrive = Math.max(0, gate - threshold);
        double channelVoltage = Math.min(drain, overdrive);
        return beta * channelVoltage * (overdrive - channelVoltage / 2);
    }

    private static Simulation well(Map<String, String> p) {
        double width = value(p, "width", 2, 20);
        double mass = value(p, "mass", 0.05, 1);
        double n = value(p, "state", 1, 6);
        if (n != Math.rint(n)) throw new IllegalArgumentException("Choose an integer state from 1 to 6.");
        double ground = H * H / (8 * mass * M_E * Math.pow(width * 1e-9, 2)) / Q * 1e3;
        double[] x = positions(0, width);
        DoubleUnaryOperator psi = position -> {
            if (position == 0 || position == width) return 0;
            return Math.sqrt(2 / width) * Math.sin(n * Math.PI * position / width);
        };
        return new Simulation(Map.of("energy", n * n * ground, "spacing", (2 * n + 1) * ground, "nodes", n - 1,
                                     "regionWidth", width),
            Map.of("density", evaluate(x, position -> Math.pow(psi.applyAsDouble(position), 2), 1),
                   "wave", evaluate(x, psi, 1)),
            "State n = " + (int) n);
    }

    private static Simulation diffusion(Map<String, String> p) {
        double time = value(p, "time", 0, 10);
        double diffusivity = value(p, "coefficient", 1, 40);
        double lifetime = value(p, "lifetime", 0.5, 25);
        double initialWidth = value(p, "sigma", 0.5, 3);
        double diffusionInMicrons = 0.1 * diffusivity; // 1 cm²/s = 0.1 µm²/ns.
        double variance = initialWidth * initialWidth + 2 * diffusionInMicrons * time;
        double width = Math.sqrt(variance);
        double remaining = Math.exp(-time / lifetime);
        double peak = remaining * initialWidth / width;
        double span = 3.5 * Math.sqrt(initialWidth * initialWidth + 2 * diffusionInMicrons * 10);
        double[] x = positions(-span, span);
        DoubleUnaryOperator concentration = position -> peak * Math.exp(-position * position / (2 * variance));
        // Concentration is in 10¹⁵ cm⁻³, and the spatial derivative converts from µm⁻¹ to cm⁻¹.
        DoubleUnaryOperator flux = position -> diffusivity * position / variance * concentration.applyAsDouble(position) / 10;
        double fluxLimit = diffusivity * Math.exp(-0.5) / (10 * initialWidth);
        return new Simulation(Map.of("spread", width, "remaining", 100 * remaining, "peak", peak,
                                     "fluxLimit", fluxLimit, "time", time),
            Map.of("concentration", evaluate(x, concentration, 1), "flux", evaluate(x, flux, 1),
                   "initial", evaluate(x, position -> Math.exp(-0.5 * square(position / initialWidth)), 1)),
            time == 0 ? "Initial pulse" : "Diffusion and decay");
    }

    private static Simulation tunneling(Map<String, String> p) {
        double width = value(p, "barrierWidth", 0.5, 8);
        double height = value(p, "height", 0.1, 1);
        double energy = value(p, "energy", 0.02, 1.5);
        double mass = value(p, "mass", 0.05, 1);
        double waveScale = 2 * mass * M_E * Q / (HBAR * HBAR) * 1e-18; // nm⁻² per eV.
        double transmission = transmission(energy, height, width, waveScale);
        double k = Math.sqrt(waveScale * energy);
        double qSquared = waveScale * (energy - height);
        BarrierBasis boundary = barrierBasis(qSquared, width);
        double[] energies = positions(0, 1.5);
        double[] spatialSamples = positions(-5, 13);
        double[] real = new double[SAMPLES];
        double[] imaginary = new double[SAMPLES];
        double[] density = new double[SAMPLES];
        // Match ψ and ψ′ at the interfaces with a real, unit-amplitude incident wave.
        // The outgoing amplitude at x = L is the reciprocal of the incident coefficient.
        double transmittedReal = transmission * boundary.cosine();
        double transmittedImaginary = transmission * (k + qSquared / k) * boundary.sineOverK() / 2;
        for (int i = 0; i < spatialSamples.length; i++) {
            double x = spatialSamples[i];
            double relativeReal;
            double relativeImaginary;
            if (x >= width) {
                relativeReal = Math.cos(k * (x - width));
                relativeImaginary = Math.sin(k * (x - width));
            } else if (x >= 0) {
                BarrierBasis inside = barrierBasis(qSquared, width - x);
                relativeReal = inside.cosine();
                relativeImaginary = -k * inside.sineOverK();
            } else {
                double cosine = Math.cos(k * x);
                double sine = Math.sin(k * x);
                relativeReal = boundary.cosine() * cosine + qSquared * boundary.sineOverK() * sine / k;
                relativeImaginary = -k * boundary.sineOverK() * cosine + boundary.cosine() * sine;
            }
            real[i] = transmittedReal * relativeReal - transmittedImaginary * relativeImaginary;
            imaginary[i] = transmittedImaginary * relativeReal + transmittedReal * relativeImaginary;
            density[i] = square(real[i]) + square(imaginary[i]);
        }
        String regime = energy < height ? "Below barrier" : energy > height ? "Above barrier" : "At barrier";
        return new Simulation(Map.of("transmission", 100 * transmission, "reflection", 100 * (1 - transmission),
                                     "energyGap", energy - height, "regionWidth", width),
            Map.of("scattering", new Plot(spatialSamples, density),
                   "wave", new Plot(spatialSamples, real, imaginary),
                   "transmission", evaluate(energies, e -> 100 * transmission(e, height, width, waveScale), 1)),
            regime);
    }

    private static double transmission(double energy, double height, double width, double waveScale) {
        if (energy == 0) return 0;
        double sineOverK = barrierBasis(waveScale * (energy - height), width).sineOverK();
        return 1 / (1 + square(height * sineOverK) * waveScale / (4 * energy));
    }

    private record BarrierBasis(double cosine, double sineOverK) {}

    private static BarrierBasis barrierBasis(double waveNumberSquared, double distance) {
        double waveNumber = Math.sqrt(Math.abs(waveNumberSquared));
        double phase = waveNumber * distance;
        if (waveNumberSquared < 0) return new BarrierBasis(Math.cosh(phase), Math.sinh(phase) / waveNumber);
        if (waveNumberSquared > 0) return new BarrierBasis(Math.cos(phase), Math.sin(phase) / waveNumber);
        return new BarrierBasis(1, distance); // Limit at E = V₀.
    }

    private static double square(double value) {
        return value * value;
    }

    private static Simulation mosCapacitor(Map<String, String> p) {
        double gate = value(p, "gate", -2, 3);
        double oxideNm = value(p, "oxide", 2, 20);
        double doping = Math.pow(10, value(p, "substrate", 15, 18)) * 1e6;
        double flatBand = value(p, "flatBand", -1, 0.5);
        double oxideCap = 3.9 * EPS_0 / (oxideNm * 1e-9);
        double epsSi = 11.7 * EPS_0;
        double phiF = K * 300 / Q * Math.log(doping / 1e16);
        double depletionScale = Math.sqrt(2 * epsSi / (Q * doping));
        double bodyFactor = Math.sqrt(2 * epsSi * Q * doping) / oxideCap;
        double maxDepletion = depletionScale * Math.sqrt(2 * phiF);
        double threshold = flatBand + 2 * phiF + bodyFactor * Math.sqrt(2 * phiF);
        DoubleUnaryOperator width = v -> {
            double overFlatBand = Math.max(0, v - flatBand);
            // Solve Vg − Vfb = ψs + γ√ψs, capping the DC depletion width in strong inversion.
            double rootSurfacePotential = 2 * overFlatBand / (Math.sqrt(square(bodyFactor) + 4 * overFlatBand) + bodyFactor);
            return Math.min(maxDepletion, depletionScale * rootSurfacePotential);
        };
        DoubleUnaryOperator capacitance = v -> 1e3 / (1 / oxideCap + width.applyAsDouble(v) / epsSi);
        double[] voltage = positions(-2, 3);
        String state = gate < flatBand ? "Accumulation" : gate == flatBand ? "Flat band"
            : gate < threshold ? "Depletion" : "Inversion";
        return new Simulation(
            Map.of("cv", capacitance.applyAsDouble(gate), "oxideCap", oxideCap * 1e3,
                   "depletionWidth", width.applyAsDouble(gate) * 1e6, "threshold", threshold,
                   "maxDepletion", maxDepletion * 1e6, "oxideNm", oxideNm),
            Map.of("capacitance", evaluate(voltage, capacitance, 1),
                   "depletionWidth", evaluate(voltage, v -> width.applyAsDouble(v) * 1e6, 1)),
            state);
    }

    private static Simulation bjt(Map<String, String> p) {
        double vbe = value(p, "vbe", -0.15, 0.8);
        double vce = value(p, "vce", 0, 2);
        double betaF = value(p, "betaF", 25, 300);
        double betaR = value(p, "betaR", 1, 20);
        double vbc = vbe - vce;
        double thermalVoltage = K * 300 / Q;
        double saturationCurrent = 1e-15;
        double reverse = saturationCurrent * Math.expm1(vbc / thermalVoltage);
        double forward = saturationCurrent * Math.expm1(vbe / thermalVoltage);
        double base = forward / betaF + reverse / betaR;
        double collector = collectorCurrent(vbe, vce, betaR, thermalVoltage, saturationCurrent);
        String state = vbe <= 0 ? "Cutoff bias" : vbc > 0 ? "Saturation bias" : "Forward-active bias";
        // Add schematic geometry data without changing the Ebers–Moll current calculation.
        // These nominal built-in potentials set the depletion widths relative to zero bias.
        double beDepletion = relativeDepletionWidth(0.90, vbe);
        double bcDepletion = relativeDepletionWidth(0.80, vbc);
        return new Simulation(Map.of(
                "collector", collector * 1e3, "base", base * 1e6, "vbe", vbe, "vbc", vbc,
                "beDepletionRatio", beDepletion, "bcDepletionRatio", bcDepletion,
                "emitterExcess", Math.max(0, forward / saturationCurrent),
                "collectorExcess", Math.max(0, reverse / saturationCurrent)),
            Map.of("bjtOutput", evaluate(positions(0, 2),
                       v -> collectorCurrent(vbe, v, betaR, thermalVoltage, saturationCurrent) * 1e3, 1),
                   "bjtTransfer", evaluate(positions(-0.15, 0.8),
                       v -> collectorCurrent(v, vce, betaR, thermalVoltage, saturationCurrent) * 1e3, 1)),
            state);
    }

    private static double relativeDepletionWidth(double builtIn, double bias) {
        return Math.sqrt(Math.max(0, 1 - bias / builtIn));
    }

    private static Simulation schottky(Map<String, String> p) {
        double bias = value(p, "bias", -3, 0.2);
        double barrier = value(p, "barrier", 0.55, 0.85);
        double doping = Math.pow(10, value(p, "donors", 15, 18)) * 1e6;
        double thermalVoltage = K * 300 / Q;
        double eps = 11.7 * EPS_0;
        double builtIn = barrier - thermalVoltage * Math.log(2.8e25 / doping);
        double drop = builtIn - bias;
        double depletion = Math.sqrt(2 * eps * drop / (Q * doping));
        double maxDepletion = Math.sqrt(2 * eps * (builtIn + 3) / (Q * doping));
        double[] x = positions(0, 1.15 * maxDepletion);
        return new Simulation(Map.of(
                "width", depletion * 1e6, "builtIn", builtIn, "capacitance", eps / depletion * 1e3,
                "crossSectionRatio", depletion * 1e6 / 2.4),
            Map.of("field", evaluate(x, point -> Q * doping * Math.max(0, depletion - point) / eps / 1e5, 1e6),
                   "potential", evaluate(x, point -> drop - Q * doping * square(Math.max(0, depletion - point)) / (2 * eps), 1e6)),
            bias < 0 ? "Reverse bias" : bias > 0 ? "Forward bias" : "Equilibrium");
    }

    private static Simulation photodiode(Map<String, String> p) {
        double power = value(p, "light", 0, 100);
        double wavelength = value(p, "wavelength", 400, 1050);
        double length = value(p, "absorption", 0.5, 30);
        double bias = value(p, "bias", -3, 0.55);
        double thickness = 12;
        double efficiency = -Math.expm1(-thickness / length);
        double responsivity = Q * wavelength * 1e-9 * efficiency / (H * C);
        double photocurrent = responsivity * power;
        DoubleUnaryOperator diode = v -> 0.00001 * Math.expm1(v / (1.5 * K * 300 / Q)) - photocurrent;
        return new Simulation(Map.of(
                "current", diode.applyAsDouble(bias), "efficiency", 100 * efficiency,
                "responsivity", responsivity, "power", power, "wavelength", wavelength,
                "absorptionRatio", thickness / length, "absorbed", power * efficiency),
            Map.of("photoCurrent", evaluate(positions(-3, 0.55), diode, 1),
                   "opticalPower", evaluate(positions(0, thickness), x -> power * Math.exp(-x / length), 1)),
            power == 0 ? "Dark" : "Illuminated");
    }

    private static Simulation oscillator(Map<String, String> p) {
        double spacing = value(p, "spacing", 20, 120);
        double mass = value(p, "mass", 0.1, 1);
        double state = value(p, "state", 0, 5);
        if (state != Math.rint(state)) throw new IllegalArgumentException("Choose an integer state from 0 to 5.");
        int n = (int) state;
        double length = HBAR / Math.sqrt(mass * M_E * spacing * 1e-3 * Q) * 1e9;
        double turningPoint = Math.sqrt(2 * n + 1) * length;
        DoubleUnaryOperator psi = x -> oscillatorWave(n, length, x);
        double[] x = positions(-5.4 * length, 5.4 * length);
        return new Simulation(Map.of(
                "energy", (n + 0.5) * spacing, "length", length, "nodes", state, "regionWidth", 2 * turningPoint),
            Map.of("wave", evaluate(x, psi, 1), "density", evaluate(x, point -> square(psi.applyAsDouble(point)), 1)),
            "State n = " + n);
    }

    private static double oscillatorWave(int n, double length, double x) {
        double u = x / length;
        double previous = Math.exp(-0.5 * square(u)) / (Math.pow(Math.PI, 0.25) * Math.sqrt(length));
        if (n == 0) return previous;
        double current = Math.sqrt(2) * u * previous;
        for (int index = 1; index < n; index++) {
            double next = Math.sqrt(2.0 / (index + 1)) * u * current
                - Math.sqrt((double) index / (index + 1)) * previous;
            previous = current;
            current = next;
        }
        return current;
    }

    private static Simulation inverter(Map<String, String> p) {
        double level = value(p, "level", 0, 100);
        double supply = value(p, "supply", 1.5, 5);
        double threshold = value(p, "threshold", 0.25, 0.7);
        double ratio = value(p, "ratio", 0.4, 2.5);
        double input = level * supply / 100;
        double output = inverterOutput(input, supply, threshold, ratio);
        double nOverdrive = Math.max(0, input - threshold);
        double pOverdrive = Math.max(0, supply - input - threshold);
        double current = 1e3 * inverterDrain(input, output, threshold, 100e-6);
        double[] inputs = positions(0, supply);
        return new Simulation(Map.of(
                "input", input, "output", output, "current", current, "outputRatio", output / supply,
                "nStrength", nOverdrive / supply, "pStrength", pOverdrive / supply),
            Map.of("inverterOutput", evaluate(inputs, v -> inverterOutput(v, supply, threshold, ratio), 1),
                   "inverterSupply", evaluate(inputs, v -> 1e3 * inverterDrain(v,
                       inverterOutput(v, supply, threshold, ratio), threshold, 100e-6), 1)),
            nOverdrive == 0 ? "Pull-up on" : pOverdrive == 0 ? "Pull-down on" : "Both on");
    }

    private static double inverterOutput(double input, double supply, double threshold, double ratio) {
        if (input <= threshold) return supply;
        if (supply - input <= threshold) return 0;
        double low = 0;
        double high = supply;
        for (int i = 0; i < 42; i++) {
            double middle = (low + high) / 2;
            double nCurrent = inverterDrain(input, middle, threshold, 100e-6);
            double pCurrent = inverterDrain(supply - input, supply - middle, threshold, ratio * 100e-6);
            if (nCurrent > pCurrent) high = middle;
            else low = middle;
        }
        return (low + high) / 2;
    }

    private static double inverterDrain(double gate, double drain, double threshold, double beta) {
        return drainCurrent(gate, drain, threshold, beta) * (1 + 0.06 * drain);
    }

    private static double collectorCurrent(double vbe, double vce, double betaR, double thermalVoltage, double is) {
        double forward = Math.expm1(vbe / thermalVoltage);
        double reverse = Math.expm1((vbe - vce) / thermalVoltage);
        return is * (forward - (1 + 1 / betaR) * reverse);
    }

    private static double[] positions(double min, double max) {
        double[] x = new double[SAMPLES];
        for (int i = 0; i < x.length; i++) {
            x[i] = min + (max - min) * i / (x.length - 1);
        }
        x[x.length - 1] = max;
        return x;
    }

    private static Plot evaluate(double[] positions, DoubleUnaryOperator function, double xScale) {
        double[] x = new double[positions.length];
        double[] y = new double[positions.length];
        for (int i = 0; i < positions.length; i++) {
            x[i] = positions[i] * xScale;
            y[i] = function.applyAsDouble(positions[i]);
        }
        return new Plot(x, y);
    }

    private static double value(Map<String, String> parameters, String key, double min, double max) {
        if (!parameters.containsKey(key)) throw new IllegalArgumentException("Missing parameter: " + key);
        double result;
        try {
            result = Double.parseDouble(parameters.get(key));
        } catch (NumberFormatException exception) {
            throw new IllegalArgumentException("Invalid numeric parameter: " + key);
        }
        if (!Double.isFinite(result) || result < min || result > max) {
            throw new IllegalArgumentException("Parameter " + key + " must be between " + min + " and " + max + ".");
        }
        return result;
    }
}
