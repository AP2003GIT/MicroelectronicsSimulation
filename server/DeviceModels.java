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
        String metricsJson() {
            var values = new StringJoiner(",", "{", "}");
            metrics.forEach((name, value) -> values.add("\"" + name + "\":" + value));
            return values.toString();
        }

        String json() {
            var curves = new StringJoiner(",", "{", "}");
            plots.forEach((name, plot) -> curves.add("\"" + name + "\":" + plot.json()));
            return "{\"metrics\":" + metricsJson() + ",\"plots\":" + curves +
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
            case "led" -> led(parameters);
            case "hall" -> hall(parameters);
            case "single-electron" -> singleElectron(parameters);
            case "ring" -> ringOscillator(parameters);
            case "zener" -> zener(parameters);
            case "varactor" -> varactor(parameters);
            case "solar" -> solarCell(parameters);
            case "jfet" -> jfet(parameters);
            case "thermistor" -> thermistor(parameters);
            case "four-probe" -> fourPointProbe(parameters);
            case "thin-film" -> thinFilm(parameters);
            case "quantum-dot" -> quantumDot(parameters);
            case "rc-filter" -> rcFilter(parameters);
            case "nand" -> nand(parameters);
            case "mems" -> accelerometer(parameters);
            case "sram" -> sram(parameters);
            case "common-source" -> commonSource(parameters);
            case "drude" -> drude(parameters);
            case "strain-bridge" -> strainBridge(parameters);
            default -> throw new IllegalArgumentException("Unknown model");
        };
    }

    private static Simulation sram(Map<String, String> p) {
        double supply = value(p, "supply", 0.8, 1.5);
        double operation = value(p, "operation", 0, 2);
        double initial = value(p, "initialBit", 0, 1);
        double data = value(p, "writeBit", 0, 1);
        double strength = value(p, "access", 0.1, 2);
        double time = value(p, "time", 0, 12);
        if (operation != Math.rint(operation) || initial != Math.rint(initial) || data != Math.rint(data)) {
            throw new IllegalArgumentException("Choose a whole-number SRAM mode and bit value.");
        }
        boolean read = operation == 1;
        boolean write = operation == 2;
        double conductance = operation == 0 ? 0 : 3 * strength; // µA/V
        double q = initial * supply, qb = (1 - initial) * supply;
        double bl = write ? data * supply : supply;
        double blb = write ? (1 - data) * supply : supply;
        double[] times = positions(0, 12);
        double[] qTrace = new double[times.length], qbTrace = new double[times.length], difference = new double[times.length];
        double sampleStep = times[1] - times[0];
        double step = sampleStep / 5;
        // Integrate both storage nodes and the bitlines between plot samples.
        for (int i = 0; i < times.length; i++) {
            qTrace[i] = q;
            qbTrace[i] = qb;
            difference[i] = bl - blb;
            if (i == times.length - 1) break;
            for (int substep = 0; substep < 5; substep++) {
                double leftAccess = conductance * (bl - q);
                double rightAccess = conductance * (blb - qb);
                double qCurrent = inverterNetCurrent(q, qb, supply) + leftAccess;
                double qbCurrent = inverterNetCurrent(qb, q, supply) + rightAccess;
                q = Math.max(0, Math.min(supply, q + step * qCurrent / 1.5));
                qb = Math.max(0, Math.min(supply, qb + step * qbCurrent / 1.5));
                if (read) {
                    bl -= step * leftAccess / 12;
                    blb -= step * rightAccess / 12;
                }
            }
        }
        // The elapsed-time slider uses samples on the same 0.05 ns grid.
        double sample = time / sampleStep;
        int left = Math.min((int) sample, times.length - 2);
        double offset = Math.max(0, Math.min(1, sample - left));
        q = qTrace[left] + offset * (qTrace[left + 1] - qTrace[left]);
        qb = qbTrace[left] + offset * (qbTrace[left + 1] - qbTrace[left]);
        double bitline = difference[left] + offset * (difference[left + 1] - difference[left]);
        return new Simulation(Map.of("q", q, "qb", qb, "bitline", bitline,
                                     "qRatio", q / supply, "qbRatio", qb / supply, "wordLine", operation == 0 ? 0.0 : 1.0,
                                     "bitlineRatio", bitline / supply),
            Map.of("sramQ", new Plot(times, qTrace), "sramQb", new Plot(times, qbTrace),
                   "sramBitline", new Plot(times, difference)),
            write ? "Write" : read ? "Read" : "Hold");
    }

    private static double inverterNetCurrent(double output, double input, double supply) {
        return drainCurrent(supply - input, supply - output, 0.3, 12)
             - drainCurrent(input, output, 0.3, 12);
    }

    private static Simulation commonSource(Map<String, String> p) {
        double supply = value(p, "supply", 1.8, 8);
        double bias = value(p, "gateBias", 0.2, 2.4);
        double resistance = value(p, "drainLoad", 1, 24); // kΩ
        double amplitude = value(p, "swing", 0, 0.8);
        double phase = value(p, "phase", 0, 360);
        double threshold = 0.55;
        double beta = 0.8; // mA/V²; mA × kΩ = V.
        DoubleUnaryOperator gate = angle -> bias + amplitude * Math.sin(Math.toRadians(angle));
        DoubleUnaryOperator output = input -> {
            double low = 0, high = supply;
            for (int i = 0; i < 42; i++) {
                double drain = (low + high) / 2;
                if (resistance * drainCurrent(input, drain, threshold, beta) + drain > supply) high = drain;
                else low = drain;
            }
            return (low + high) / 2;
        };
        double input = gate.applyAsDouble(phase);
        double drain = output.applyAsDouble(input);
        double quiescent = output.applyAsDouble(bias);
        double overdrive = Math.max(0, bias - threshold);
        double gain = -resistance * beta * Math.min(overdrive, quiescent)
            / (1 + resistance * beta * Math.max(0, overdrive - quiescent));
        double[] angles = positions(0, 360);
        return new Simulation(Map.of("drain", drain, "input", input, "quiescent", quiescent, "gain", gain,
                                     "drainRatio", drain / supply, "gateRatio", input / 3.2,
                                     "channel", Math.min(1, Math.max(0, input - threshold) / 2.65)),
            Map.of("amplifierOutput", evaluate(angles, angle -> output.applyAsDouble(gate.applyAsDouble(angle)), 1),
                   "amplifierInput", evaluate(angles, gate, 1),
                   "amplifierTransfer", evaluate(positions(-0.6, 3.2), output, 1)),
            input <= threshold ? "Cutoff" : drain < input - threshold ? "Triode" : "Saturation");
    }

    private static Simulation drude(Map<String, String> p) {
        double frequency = value(p, "frequency", 0, 60);
        double tau = value(p, "relaxation", 1, 80) * 1e-15;
        double density = value(p, "carrierDensity", 0.05, 8) * 1e28;
        double mass = value(p, "mass", 0.1, 3) * M_E;
        double phase = value(p, "phase", 0, 360);
        double dc = density * Q * Q * tau / mass / 1e6; // MS/m
        double frequencyScale = 2 * Math.PI * 1e12 * tau;
        DoubleUnaryOperator real = f -> dc / (1 + square(f * frequencyScale));
        DoubleUnaryOperator quadrature = f -> real.applyAsDouble(f) * f * frequencyScale;
        double lag = Math.atan(frequencyScale * frequency);
        double response = Math.cos(lag);
        double[] frequencies = positions(0, 60), angles = positions(0, 360);
        DoubleUnaryOperator current = angle -> response * Math.cos(Math.toRadians(angle) - lag);
        return new Simulation(Map.of("real", real.applyAsDouble(frequency), "quadrature", quadrature.applyAsDouble(frequency),
                                     "lag", Math.toDegrees(lag), "field", Math.cos(Math.toRadians(phase)),
                                     "currentRatio", current.applyAsDouble(phase), "response", response),
            Map.of("drudeReal", evaluate(frequencies, real, 1), "drudeQuadrature", evaluate(frequencies, quadrature, 1),
                   "drudeCycle", evaluate(angles, current, 1),
                   "drudeField", evaluate(angles, angle -> Math.cos(Math.toRadians(angle)), 1)),
            frequency * frequencyScale < 1 ? "Scattering-dominated" : "Inertia-dominated");
    }

    private static Simulation strainBridge(Map<String, String> p) {
        double strain = value(p, "strain", -3000, 3000);
        double excitation = value(p, "excitation", 0.5, 10);
        double gauge = value(p, "gaugeResistance", 100, 1000);
        double factor = value(p, "gaugeFactor", 1, 5);
        double left = excitation / 2;
        DoubleUnaryOperator resistance = microstrain -> gauge * (1 + factor * microstrain * 1e-6);
        DoubleUnaryOperator right = microstrain -> excitation * resistance.applyAsDouble(microstrain)
            / (gauge + resistance.applyAsDouble(microstrain));
        DoubleUnaryOperator output = microstrain -> 1000 * (right.applyAsDouble(microstrain) - left);
        double[] strains = positions(-3000, 3000);
        return new Simulation(Map.of("resistance", resistance.applyAsDouble(strain), "bridgeOutput", output.applyAsDouble(strain),
                                     "ratio", output.applyAsDouble(strain) / excitation,
                                     "strainRatio", strain / 3000, "right", right.applyAsDouble(strain), "left", left),
            Map.of("strainOutput", evaluate(strains, output, 1), "strainResistance", evaluate(strains, resistance, 1)),
            strain > 0 ? "Tension" : strain < 0 ? "Compression" : "Balanced");
    }

    private static Simulation accelerometer(Map<String, String> p) {
        double acceleration = value(p, "acceleration", -25, 25);
        double mass = value(p, "proofMass", 0.5, 8) * 1e-9;
        double stiffness = value(p, "stiffness", 0.25, 6);
        double gap = value(p, "gap", 0.8, 5);
        double stop = 0.7 * gap;
        double displacementPerG = -mass * 9.80665 / stiffness * 1e6;
        double freeDisplacement = displacementPerG * acceleration;
        DoubleUnaryOperator displacement = g -> Math.max(-stop, Math.min(stop, displacementPerG * g));
        double x = displacement.applyAsDouble(acceleration);
        // 0.01 mm² plates, air permittivity, gaps in µm and capacitances in fF.
        double capacitanceScale = EPS_0 * 1e13;
        DoubleUnaryOperator differential = offset -> capacitanceScale / (gap - offset) - capacitanceScale / (gap + offset);
        double[] sweep = positions(-25, 25);
        return new Simulation(
            Map.of("acceleration", acceleration, "displacement", x, "differential", differential.applyAsDouble(x),
                "resonance", Math.sqrt(stiffness / mass) / (2 * Math.PI * 1000),
                "offsetRatio", x / gap, "gap", gap, "leftGap", gap + x, "rightGap", gap - x),
            Map.of("memsDisplacement", evaluate(sweep, displacement, 1),
                "memsCapacitance", evaluate(sweep, g -> differential.applyAsDouble(displacement.applyAsDouble(g)), 1)),
            Math.abs(freeDisplacement) >= stop ? "At travel stop" : "Free travel");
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

    private static Simulation led(Map<String, String> p) {
        double current = value(p, "current", 0, 50);
        double gap = value(p, "gap", 1.65, 3.25);
        double efficiency = value(p, "efficiency", 0, 80) / 100;
        double wavelength = 1e9 * H * C / (Q * gap);
        double power = efficiency * current * gap;
        double sigma = 25 / Math.sqrt(8 * Math.log(2));
        double peakDensity = 1e3 * power / (sigma * Math.sqrt(2 * Math.PI));
        return new Simulation(Map.of(
                "wavelength", wavelength, "power", power, "photonRate", efficiency * current * 1e-19 / Q),
            Map.of("spectrum", evaluate(positions(330, 810),
                       nm -> peakDensity * Math.exp(-0.5 * square((nm - wavelength) / sigma)), 1),
                   "ledPower", evaluate(positions(0, 50), mA -> efficiency * mA * gap, 1)),
            power > 0 ? "Emitting" : "Dark");
    }

    private static Simulation hall(Map<String, String> p) {
        double current = value(p, "current", 0, 5);
        double field = value(p, "field", -2, 2);
        double density = Math.pow(10, value(p, "density", 16, 19)) * 1e6;
        double thickness = value(p, "thickness", 5, 40);
        double sign = value(p, "carrier", -1, 1);
        if (Math.abs(sign) != 1) throw new IllegalArgumentException("Choose electrons (-1) or holes (+1).");
        double width = 120;
        double hallCoefficient = 1 / (sign * Q * density);
        double slope = hallCoefficient * current / (thickness * 1e-6);
        double voltage = slope * field;
        double drift = 1e-3 * current / (Q * density * thickness * width * 1e-12);
        return new Simulation(Map.of(
                "hallVoltage", voltage, "hallField", -1e3 * voltage / width, "drift", drift,
                "hallRatio", Math.tanh(voltage / 70), "fieldRatio", field / 2,
                "currentRatio", current / 5, "carrierSign", sign, "thicknessRatio", thickness / 40),
            Map.of("hallSweep", evaluate(positions(-2, 2), b -> slope * b, 1),
                   "hallPotential", evaluate(positions(-width / 2, width / 2), x -> voltage * x / width, 1)),
            sign < 0 ? "Electron conduction" : "Hole conduction");
    }

    private static Simulation singleElectron(Map<String, String> p) {
        double gate = value(p, "gateCharge", 0, 3);
        double capacitance = value(p, "capacitance", 6, 30);
        double temperature = value(p, "temperature", 0.8, 4);
        double charging = 1e21 * Q / (2 * capacitance);
        double thermal = 1e3 * K * temperature / Q;
        DoubleUnaryOperator detuning = charge -> charging * (1 - 2 * (charge - Math.floor(charge)));
        DoubleUnaryOperator conductance = charge -> 1 / square(Math.cosh(detuning.applyAsDouble(charge) / (2 * thermal)));
        DoubleUnaryOperator averageCharge = charge -> Math.floor(charge) + 1 / (1 + Math.exp(detuning.applyAsDouble(charge) / thermal));
        double peakFraction = conductance.applyAsDouble(gate);
        double[] charges = positions(0, 3, 1201);
        return new Simulation(Map.of(
                "charging", charging, "detuning", Math.abs(detuning.applyAsDouble(gate)),
                "conductance", 100 * peakFraction, "gateCharge", gate),
            Map.of("conductance", evaluate(charges, charge -> 100 * conductance.applyAsDouble(charge), 1),
                   "islandCharge", evaluate(charges, averageCharge, 1)),
            peakFraction >= 0.5 ? "Near charge degeneracy" : "Coulomb blockade");
    }

    private static Simulation ringOscillator(Map<String, String> p) {
        double stageCount = value(p, "stages", 3, 11);
        if (stageCount % 2 != 1) throw new IllegalArgumentException("Choose an odd number of stages from 3 to 11.");
        int stages = (int) stageCount;
        double capacitance = value(p, "load", 1, 60);
        double resistance = value(p, "resistance", 1, 20);
        double supply = value(p, "supply", 0.8, 3.3);
        double delay = Math.log(2) * resistance * capacitance;
        double period = 2 * stages * delay / 1e3;
        double[] times = positions(0, 2 * period);
        return new Simulation(Map.of(
                "delay", delay, "period", period, "frequency", 1 / period, "stages", stageCount, "supply", supply),
            Map.of("stageOne", evaluate(times, ns -> supply * ringLevel(ns / period, 0, stages), 1),
                   "stageTwo", evaluate(times, ns -> supply * ringLevel(ns / period, 1, stages), 1)),
            stages + " inverting stages");
    }

    private static double ringLevel(double cycles, int stage, int stages) {
        double phase = cycles - (double) stage / (2 * stages) + (stage % 2) * 0.5;
        return 0.5 + 0.5 * Math.tanh(0.8 * stages * Math.sin(2 * Math.PI * phase));
    }

    private static Simulation zener(Map<String, String> p) {
        double supply = value(p, "supply", -12, 2);
        double breakdown = value(p, "breakdown", 2.4, 9.1);
        double series = value(p, "series", 100, 1000);
        double dynamic = value(p, "dynamic", 5, 80);
        DoubleUnaryOperator current = v -> v < -breakdown ? 1e3 * (v + breakdown) / (series + dynamic)
            : 1e3 * Math.max(0, v - 0.7) / (series + 12);
        double i = current.applyAsDouble(supply);
        double terminal = supply - series * i * 1e-3;
        double[] supplies = positions(-12, 2);
        return new Simulation(Map.of("terminal", terminal, "current", i, "power", terminal * i),
            Map.of("zenerClamp", evaluate(supplies, v -> v - series * current.applyAsDouble(v) * 1e-3, 1),
                   "zenerCurrent", evaluate(supplies, current, 1)),
            i < 0 ? "Reverse breakdown" : i > 0 ? "Forward conduction" : "Off");
    }

    private static Simulation varactor(Map<String, String> p) {
        double reverse = value(p, "reverse", 0, 16);
        double atZero = value(p, "atZero", 4, 40);
        double grading = value(p, "grading", 0.33, 0.6);
        DoubleUnaryOperator capacitance = v -> atZero / Math.pow(1 + v / 0.7, grading);
        DoubleUnaryOperator resonance = v -> 1e-6 / (2 * Math.PI * Math.sqrt(100e-9 * capacitance.applyAsDouble(v) * 1e-12));
        double currentCap = capacitance.applyAsDouble(reverse);
        double width = 0.25 * atZero / currentCap;
        double[] volts = positions(0, 16);
        return new Simulation(Map.of("capacitance", currentCap, "width", width, "resonance", resonance.applyAsDouble(reverse)),
            Map.of("varactorCap", evaluate(volts, capacitance, 1), "varactorTune", evaluate(volts, resonance, 1)),
            reverse > 0 ? "Reverse bias" : "Zero bias");
    }

    private static Simulation solarCell(Map<String, String> p) {
        double irradiance = value(p, "irradiance", 0, 1200);
        double temperature = value(p, "temperature", 265, 340);
        double load = value(p, "operatingPoint", 0, 100) / 100;
        double voltageScale = 1.2 * K * temperature / Q;
        double saturation = 1e-7 * Math.pow(temperature / 300, 3)
            * Math.exp(1.12 * Q / (1.2 * K) * (1.0 / 300 - 1 / temperature));
        double photo = 0.036 * irradiance;
        double open = voltageScale * Math.log1p(photo / saturation);
        DoubleUnaryOperator current = v -> Math.max(0, photo - saturation * Math.expm1(v / voltageScale));
        double low = 0;
        double high = open;
        for (int i = 0; i < 36; i++) {
            double middle = (low + high) / 2;
            double derivative = current.applyAsDouble(middle) - middle * saturation * Math.exp(middle / voltageScale) / voltageScale;
            if (derivative > 0) low = middle;
            else high = middle;
        }
        double optimal = (low + high) / 2;
        double terminal = load * open;
        double output = current.applyAsDouble(terminal);
        double[] operating = positions(0, Math.max(0.05, open));
        return new Simulation(Map.of("voltage", terminal, "current", output, "power", terminal * output,
                "maximumPower", optimal * current.applyAsDouble(optimal), "openVoltage", open, "lightFraction", irradiance / 1200),
            Map.of("solarPower", evaluate(operating, v -> v * current.applyAsDouble(v), 1),
                   "solarCurrent", evaluate(operating, current, 1)),
            photo == 0 ? "Dark" : load == 0 ? "Short circuit" : load == 1 ? "Open circuit" : "Delivering power");
    }

    private static Simulation jfet(Map<String, String> p) {
        double gate = value(p, "gate", -8, 0);
        double drain = value(p, "drain", 0, 10);
        double pinch = value(p, "pinch", 1.5, 7);
        double idss = value(p, "idss", 1, 15);
        double opening = Math.max(0, gate + pinch);
        double current = jfetCurrent(gate, drain, pinch, idss);
        return new Simulation(Map.of("current", current, "knee", opening,
                "gm", 2 * idss * Math.min(opening, drain) / square(pinch),
                "sourceOpening", opening / pinch, "drainOpening", Math.max(0, opening - drain) / pinch),
            Map.of("jfetOutput", evaluate(positions(0, 10), v -> jfetCurrent(gate, v, pinch, idss), 1),
                   "jfetTransfer", evaluate(positions(-8, 0), v -> jfetCurrent(v, drain, pinch, idss), 1)),
            opening == 0 ? "Cutoff" : drain >= opening ? "Pinch-off saturation" : "Ohmic region");
    }

    private static double jfetCurrent(double gate, double drain, double pinch, double idss) {
        double opening = Math.max(0, gate + pinch);
        double channel = Math.min(opening, drain);
        return idss * channel * (2 * opening - channel) / square(pinch);
    }

    private static Simulation thermistor(Map<String, String> p) {
        double temperature = value(p, "temperature", -25, 130);
        double r25 = value(p, "r25", 0.5, 20);
        double beta = value(p, "beta", 2000, 5000);
        double current = value(p, "sense", 5, 100);
        DoubleUnaryOperator resistance = t -> r25 * Math.exp(beta * (1 / (t + 273.15) - 1 / 298.15));
        double r = resistance.applyAsDouble(temperature);
        double[] temperatures = positions(-25, 130);
        return new Simulation(Map.of("resistance", r, "voltage", r * current * 1e-3,
                "coefficient", -100 * beta / square(temperature + 273.15), "temperature", temperature),
            Map.of("thermResistance", evaluate(temperatures, resistance, 1),
                   "thermVoltage", evaluate(temperatures, t -> current * resistance.applyAsDouble(t) * 1e-3, 1)),
            temperature < 25 ? "Below reference" : temperature > 25 ? "Above reference" : "25 °C reference");
    }

    private static Simulation fourPointProbe(Map<String, String> p) {
        double current = value(p, "probeCurrent", -2, 2);
        double resistivity = value(p, "resistivity", 2, 200);
        double thickness = value(p, "filmThickness", 10, 400);
        double spacing = value(p, "spacing", 0.25, 2);
        double sheet = 10 * resistivity / thickness;
        double slope = sheet * Math.log(2) / Math.PI;
        return new Simulation(Map.of("sheet", sheet, "sensed", slope * current, "resistivity", resistivity,
                "spacing", spacing, "probeCurrent", current, "filmThickness", thickness),
            Map.of("probeVoltage", evaluate(positions(-2, 2), i -> slope * i, 1),
                   "probeProfile", evaluate(positions(-2.25 * spacing, 2.25 * spacing), x ->
                       sheet * current / (2 * Math.PI) * Math.log(
                           Math.max(0.025 * spacing, Math.abs(x - 1.5 * spacing)) /
                           Math.max(0.025 * spacing, Math.abs(x + 1.5 * spacing))), 1)),
            current == 0 ? "No test current" : current > 0 ? "Forward test current" : "Reversed test current");
    }

    private static Simulation thinFilm(Map<String, String> p) {
        double thickness = value(p, "filmThickness", 0, 800);
        double film = value(p, "filmIndex", 1.2, 2.5);
        double substrate = value(p, "substrateIndex", 1.5, 3.5);
        double wavelength = value(p, "wavelength", 400, 700);
        double reflection = filmReflection(thickness, film, substrate, wavelength);
        return new Simulation(Map.of("reflection", 100 * reflection, "transmission", 100 * (1 - reflection),
                "opticalThickness", film * thickness, "filmThickness", thickness, "wavelength", wavelength),
            Map.of("filmSpectrum", evaluate(positions(400, 700), nm -> 100 * filmReflection(thickness, film, substrate, nm), 1),
                   "filmSweep", evaluate(positions(0, 800), d -> 100 * filmReflection(d, film, substrate, wavelength), 1)),
            thickness == 0 ? "Bare substrate" : reflection < 0.01 ? "Low reflection" : "Coherent interference");
    }

    private static double filmReflection(double thickness, double film, double substrate, double wavelength) {
        double front = (1 - film) / (1 + film);
        double back = (film - substrate) / (film + substrate);
        double cross = 2 * front * back * Math.cos(4 * Math.PI * film * thickness / wavelength);
        return Math.max(0, (square(front) + square(back) + cross) / (1 + square(front * back) + cross));
    }

    private static Simulation quantumDot(Map<String, String> p) {
        double radius = value(p, "radius", 1.5, 15);
        double mass = value(p, "mass", 0.05, 1);
        double mode = value(p, "mode", 1, 3);
        if (mode != Math.rint(mode)) throw new IllegalArgumentException("Choose radial level 1, 2, or 3.");
        double energy = square(HBAR * mode * Math.PI / (radius * 1e-9)) / (2 * M_E * mass * Q);
        DoubleUnaryOperator radial = r -> Math.sin(Math.PI * mode * r / radius);
        return new Simulation(Map.of("energy", energy, "radius", radius, "nodes", mode - 1, "mode", mode),
            Map.of("dotProbability", evaluate(positions(0, radius), r -> 2 * square(radial.applyAsDouble(r)) / radius, 1),
                   "dotWave", evaluate(positions(0, radius), r -> Math.sqrt(1 / (2 * Math.PI * radius))
                       * (r == 0 ? Math.PI * mode / radius : radial.applyAsDouble(r) / r), 1)),
            mode == 1 ? "Ground state" : "Excited s state");
    }

    private static Simulation rcFilter(Map<String, String> p) {
        double resistance = value(p, "resistance", 0.5, 20);
        double capacitance = value(p, "capacitance", 1, 100);
        double exponent = value(p, "frequency", 1, 6);
        double amplitude = value(p, "amplitude", 0.5, 5);
        double cutoff = 1 / (2 * Math.PI * 1e-6 * resistance * capacitance);
        double frequency = Math.pow(10, exponent);
        double ratio = frequency / cutoff;
        double gain = 1 / Math.hypot(1, ratio);
        double phase = -Math.atan(ratio);
        double[] frequencies = positions(1, 6);
        return new Simulation(Map.of("cutoff", cutoff / 1000, "gainDb", 20 * Math.log10(gain),
                "phaseDegrees", Math.toDegrees(phase), "linearGain", gain, "phase", phase,
                "frequencyExponent", exponent, "amplitude", amplitude),
            Map.of("rcGain", evaluate(frequencies, f -> -10 * Math.log10(1 + square(Math.pow(10, f) / cutoff)), 1),
                   "rcPhase", evaluate(frequencies, f -> -Math.toDegrees(Math.atan(Math.pow(10, f) / cutoff)), 1),
                   "rcSignal", evaluate(positions(0, 2e3 / frequency),
                       ms -> amplitude * gain * Math.sin(2 * Math.PI * frequency * ms * 1e-3 + phase), 1)),
            ratio < 1 ? "Below cutoff" : "At or above cutoff");
    }

    private static Simulation nand(Map<String, String> p) {
        double supply = value(p, "supply", 1.5, 5);
        double a = supply * value(p, "inputA", 0, 100) / 100;
        double b = supply * value(p, "inputB", 0, 100) / 100;
        double threshold = value(p, "threshold", 0.3, 0.7);
        double output = nandOutput(a, b, supply, threshold);
        double[] voltages = positions(0, supply);
        return new Simulation(Map.of("inputA", a, "inputB", b, "output", output,
                "current", 1e3 * nandPullUp(a, b, supply, output, threshold), "outputRatio", output / supply,
                "pA", Math.max(0, supply - a - threshold) / supply, "pB", Math.max(0, supply - b - threshold) / supply,
                "nA", Math.max(0, a - threshold) / supply, "nB", Math.max(0, b - threshold) / supply),
            Map.of("nandA", evaluate(voltages, v -> nandOutput(v, b, supply, threshold), 1),
                   "nandB", evaluate(voltages, v -> nandOutput(a, v, supply, threshold), 1)),
            output <= 0.1 * supply ? "Output low" : output >= 0.9 * supply ? "Output high" : "Switching region");
    }

    private static double nandOutput(double a, double b, double supply, double threshold) {
        if (Math.min(a, b) <= threshold) return supply;
        if (Math.min(a, b) >= supply - threshold) return 0;
        double low = 0;
        double high = supply;
        for (int i = 0; i < 32; i++) {
            double mid = (low + high) / 2;
            if (nandPullDown(a, b, mid, threshold) > nandPullUp(a, b, supply, mid, threshold)) high = mid;
            else low = mid;
        }
        return (low + high) / 2;
    }

    private static double nandPullUp(double a, double b, double supply, double output, double threshold) {
        return inverterDrain(supply - a, supply - output, threshold, 80e-6)
            + inverterDrain(supply - b, supply - output, threshold, 80e-6);
    }

    private static double nandPullDown(double a, double b, double output, double threshold) {
        double low = 0;
        double high = output;
        for (int i = 0; i < 24; i++) {
            double node = (low + high) / 2;
            double upper = inverterDrain(a - node, output - node, threshold, 100e-6);
            double lower = inverterDrain(b, node, threshold, 100e-6);
            if (upper > lower) low = node;
            else high = node;
        }
        return inverterDrain(b, (low + high) / 2, threshold, 100e-6);
    }

    private static double collectorCurrent(double vbe, double vce, double betaR, double thermalVoltage, double is) {
        double forward = Math.expm1(vbe / thermalVoltage);
        double reverse = Math.expm1((vbe - vce) / thermalVoltage);
        return is * (forward - (1 + 1 / betaR) * reverse);
    }

    private static double[] positions(double min, double max) {
        return positions(min, max, SAMPLES);
    }

    private static double[] positions(double min, double max, int samples) {
        double[] x = new double[samples];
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
