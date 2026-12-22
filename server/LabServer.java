import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.StringJoiner;
import java.util.concurrent.Executors;

public final class LabServer {
    private static final int DEFAULT_PORT = 8080;
    private static final Set<String> MODELS = Set.of(
        "pn", "mosfet", "well", "diffusion", "tunneling", "moscap", "bjt",
        "schottky", "photodiode", "oscillator", "inverter", "led", "hall", "single-electron", "ring",
        "zener", "varactor", "solar", "jfet", "thermistor", "four-probe", "thin-film", "quantum-dot", "rc-filter", "nand", "mems",
        "sram", "common-source", "drude", "strain-bridge");
    private static final Path FRONTEND = Path.of("dist", "nanolab", "browser").toAbsolutePath().normalize();

    public static void main(String[] args) throws IOException {
        boolean embedded = args.length > 0 && args[0].equals("--embedded");
        int port = embedded ? 0 : args.length == 0 ? DEFAULT_PORT : Integer.parseInt(args[0]);
        if (embedded && LabServer.class.getResource("/web/index.html") == null) {
            throw new IOException("The embedded NanoLab frontend is missing.");
        }
        HttpServer server = start(port, embedded);
        System.out.println("NanoLab is listening at http://127.0.0.1:" + server.getAddress().getPort() + "/");
        if (embedded) {
            // The desktop host keeps stdin open for the lifetime of its window.
            try {
                while (System.in.read() != -1) {
                    // An EOF requests shutdown even when the desktop host exits unexpectedly.
                }
            } finally {
                server.stop(0);
                System.exit(0);
            }
        }
    }

    static HttpServer start(int port, boolean embeddedFrontend) throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.createContext("/api/simulations/", LabServer::simulate);
        server.createContext("/api/sweeps/", LabServer::sweep);
        server.createContext("/api/grids/", LabServer::grid);
        for (boolean experiments : new boolean[]{false, true}) {
            var store = new NotebookStore(experiments);
            server.createContext(store.route(), store::handle);
        }
        server.createContext("/", exchange -> serveFrontend(exchange, embeddedFrontend));
        server.setExecutor(Executors.newFixedThreadPool(4));
        server.start();
        return server;
    }

    private static void sweep(HttpExchange exchange) throws IOException {
        try (exchange) {
            if (!exchange.getRequestMethod().equals("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET");
                error(exchange, 405, "Use GET to run a sweep.");
                return;
            }
            String model = exchange.getRequestURI().getPath().substring("/api/sweeps/".length());
            if (!MODELS.contains(model)) {
                error(exchange, 404, "Unknown model.");
                return;
            }
            try {
                var parameters = parseQuery(exchange.getRequestURI().getRawQuery());
                String key = parameters.remove("sweepParameter");
                if (key == null || !parameters.containsKey(key)) throw new IllegalArgumentException("Choose a model parameter to sweep.");
                BigDecimal start = sweepNumber(parameters.remove("sweepStart"));
                BigDecimal end = sweepNumber(parameters.remove("sweepEnd"));
                BigDecimal step = sweepNumber(parameters.remove("sweepStep"));
                if (step.signum() <= 0) throw new IllegalArgumentException("Sweep step must be greater than zero.");
                BigDecimal distance = end.subtract(start);
                BigDecimal intervals = distance.abs().divideToIntegralValue(step);
                if (intervals.compareTo(BigDecimal.valueOf(200)) > 0) throw new IllegalArgumentException("A sweep is limited to 201 readings.");

                // Check that the solver reads the swept key without duplicating its model parameter definitions.
                class SweepParameters extends HashMap<String, String> {
                    boolean keyUsed;
                    SweepParameters() { super(parameters); }
                    @Override public String get(Object name) {
                        if (key.equals(name)) keyUsed = true;
                        return super.get(name);
                    }
                }
                var rowParameters = new SweepParameters();
                var rows = new StringJoiner(",", "[", "]");
                BigDecimal increment = distance.signum() < 0 ? step.negate() : step;
                if (distance.abs().remainder(step).signum() != 0) {
                    rowParameters.put(key, end.toPlainString());
                    DeviceModels.simulate(model, rowParameters);
                }
                for (int index = 0; index <= intervals.intValueExact(); index++) {
                    BigDecimal value = start.add(increment.multiply(BigDecimal.valueOf(index)));
                    rowParameters.put(key, value.toPlainString());
                    var result = DeviceModels.simulate(model, rowParameters);
                    if (!rowParameters.keyUsed) throw new IllegalArgumentException("Choose a model parameter to sweep.");
                    rows.add("{\"value\":" + value.toPlainString() + ",\"metrics\":" + result.metricsJson() + "}");
                }
                exchange.getResponseHeaders().set("Cache-Control", "no-store");
                respond(exchange, 200, "application/json", rows.toString().getBytes(StandardCharsets.UTF_8));
            } catch (IllegalArgumentException exception) {
                error(exchange, 400, exception.getMessage());
            }
        }
    }

    private static void grid(HttpExchange exchange) throws IOException {
        try (exchange) {
            if (!exchange.getRequestMethod().equals("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET");
                error(exchange, 405, "Use GET to run a two-parameter sweep.");
                return;
            }
            String model = exchange.getRequestURI().getPath().substring("/api/grids/".length());
            if (!MODELS.contains(model)) {
                error(exchange, 404, "Unknown model.");
                return;
            }
            try {
                var base = parseQuery(exchange.getRequestURI().getRawQuery());
                String xKey = base.remove("gridX");
                String yKey = base.remove("gridY");
                String metric = base.remove("gridMetric");
                var xValues = gridAxis(base.remove("gridXValues"));
                var yValues = gridAxis(base.remove("gridYValues"));
                if (xKey == null || yKey == null || xKey.equals(yKey) || !base.containsKey(xKey) || !base.containsKey(yKey)) {
                    throw new IllegalArgumentException("Choose two different model parameters.");
                }
                var used = new HashSet<String>();
                var parameters = new HashMap<String, String>(base) {
                    @Override public String get(Object key) {
                        if (key instanceof String name) used.add(name);
                        return super.get(key);
                    }
                };
                var output = new StringJoiner(",", "[", "]");
                boolean hasMetric = false;
                for (String y : yValues) {
                    parameters.put(yKey, y);
                    var row = new StringJoiner(",", "[", "]");
                    for (String x : xValues) {
                        parameters.put(xKey, x);
                        DeviceModels.Simulation simulation;
                        try {
                            simulation = DeviceModels.simulate(model, parameters);
                        } catch (IllegalArgumentException exception) {
                            // A physical constraint can make some combinations invalid.
                            row.add("null");
                            continue;
                        }
                        if (!used.contains(xKey) || !used.contains(yKey)) throw new IllegalArgumentException("Choose two model parameters.");
                        if (metric == null || !simulation.metrics().containsKey(metric)) throw new IllegalArgumentException("Choose an output quantity.");
                        hasMetric = true;
                        Double value = simulation.metrics().get(metric);
                        row.add(value != null && Double.isFinite(value) ? value.toString() : "null");
                    }
                    output.add(row.toString());
                }
                if (!hasMetric) throw new IllegalArgumentException("No readings. Check the ranges and output quantity.");
                exchange.getResponseHeaders().set("Cache-Control", "no-store");
                respond(exchange, 200, "application/json", output.toString().getBytes(StandardCharsets.UTF_8));
            } catch (IllegalArgumentException exception) {
                error(exchange, 400, exception.getMessage());
            }
        }
    }

    private static String[] gridAxis(String input) {
        String[] values = input == null ? new String[0] : input.split(",", -1);
        if (values.length < 2 || values.length > 15) throw new IllegalArgumentException("Use 2 to 15 values per axis.");
        BigDecimal previous = null;
        for (String value : values) {
            BigDecimal point = sweepNumber(value);
            if (previous != null && previous.compareTo(point) >= 0) throw new IllegalArgumentException("Grid values must increase.");
            previous = point;
        }
        return values;
    }

    private static BigDecimal sweepNumber(String input) {
        if (input != null && input.matches("[+-]?(?:\\d{1,16}(?:\\.\\d{0,16})?|\\.\\d{1,16})(?:[eE][+-]?\\d{1,2})?")) {
            BigDecimal value = new BigDecimal(input);
            if (Math.abs(value.scale()) <= 40) return value;
        }
        throw new IllegalArgumentException("Use finite decimal values for the sweep.");
    }

    private static void simulate(HttpExchange exchange) throws IOException {
        try (exchange) {
            if (!exchange.getRequestMethod().equals("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET");
                error(exchange, 405, "Use GET to run a simulation.");
                return;
            }
            String model = exchange.getRequestURI().getPath().substring("/api/simulations/".length());
            if (!MODELS.contains(model)) {
                error(exchange, 404, "Unknown model.");
                return;
            }
            try {
                var result = DeviceModels.simulate(model, parseQuery(exchange.getRequestURI().getRawQuery()));
                exchange.getResponseHeaders().set("Cache-Control", "no-store");
                respond(exchange, 200, "application/json", result.json().getBytes(StandardCharsets.UTF_8));
            } catch (IllegalArgumentException exception) {
                error(exchange, 400, exception.getMessage());
            }
        }
    }

    static Map<String, String> parseQuery(String query) {
        Map<String, String> parameters = new HashMap<>();
        if (query == null) return parameters;
        if (query.length() > 1024) throw new IllegalArgumentException("Parameter query is too long.");
        for (String item : query.split("&")) {
            String[] pair = item.split("=", 2);
            if (pair.length != 2) throw new IllegalArgumentException("Use name=value for each parameter.");
            String key = URLDecoder.decode(pair[0], StandardCharsets.UTF_8);
            String value = URLDecoder.decode(pair[1], StandardCharsets.UTF_8);
            parameters.put(key, value);
        }
        return parameters;
    }

    private static void serveFrontend(HttpExchange exchange, boolean embeddedFrontend) throws IOException {
        try (exchange) {
            if (!exchange.getRequestMethod().equals("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET");
                error(exchange, 405, "Use GET.");
                return;
            }
            String request = exchange.getRequestURI().getPath();
            if (request.equals("/")) request = "/index.html";
            if (embeddedFrontend) {
                serveEmbedded(exchange, request);
                return;
            }
            Path file;
            try {
                file = FRONTEND.resolve(request.substring(1)).normalize();
            } catch (IllegalArgumentException exception) {
                error(exchange, 400, "Invalid path.");
                return;
            }
            if (!file.startsWith(FRONTEND) || !Files.isRegularFile(file) ||
                    !file.toRealPath().startsWith(FRONTEND.toRealPath())) {
                error(exchange, 404, "File not found. Run npm run build to build the Angular UI.");
                return;
            }
            serveAsset(exchange, file.getFileName().toString(), Files.readAllBytes(file));
        }
    }

    private static void serveEmbedded(HttpExchange exchange, String request) throws IOException {
        if (!request.matches("/[a-zA-Z0-9][a-zA-Z0-9._-]*")) {
            error(exchange, 404, "Asset not found.");
            return;
        }
        try (var resource = LabServer.class.getResourceAsStream("/web" + request)) {
            if (resource == null) error(exchange, 404, "Asset not found.");
            else serveAsset(exchange, request, resource.readAllBytes());
        }
    }

    private static void serveAsset(HttpExchange exchange, String name, byte[] content) throws IOException {
        String type = name.endsWith(".js") ? "text/javascript; charset=utf-8"
            : name.endsWith(".css") ? "text/css; charset=utf-8"
            : name.endsWith(".html") ? "text/html; charset=utf-8"
            : "application/octet-stream";
        exchange.getResponseHeaders().set("Cache-Control", "no-cache");
        respond(exchange, 200, type, content);
    }

    static void error(HttpExchange exchange, int status, String message) throws IOException {
        String safeMessage = message.replace("\\", "\\\\").replace("\"", "\\\"")
            .replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t");
        respond(exchange, status, "application/json",
            ("{\"error\":\"" + safeMessage + "\"}").getBytes(StandardCharsets.UTF_8));
    }

    static void respond(HttpExchange exchange, int status, String type, byte[] bytes) throws IOException {
        exchange.getResponseHeaders().set("Content-Type", type);
        exchange.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }
}
