import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executors;

public final class LabServer {
    private static final int DEFAULT_PORT = 8080;
    private static final Set<String> MODELS = Set.of("pn", "mosfet", "well", "diffusion", "tunneling", "moscap", "bjt");
    private static final Path FRONTEND = Path.of("dist", "nanolab", "browser").toAbsolutePath().normalize();

    public static void main(String[] args) throws IOException {
        int port = args.length == 0 ? DEFAULT_PORT : Integer.parseInt(args[0]);
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.createContext("/api/simulations/", LabServer::simulate);
        server.createContext("/", LabServer::serveFrontend);
        server.setExecutor(Executors.newFixedThreadPool(4));
        server.start();
        System.out.println("NanoLab is listening at http://127.0.0.1:" + server.getAddress().getPort() + "/");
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

    private static Map<String, String> parseQuery(String query) {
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

    private static void serveFrontend(HttpExchange exchange) throws IOException {
        try (exchange) {
            if (!exchange.getRequestMethod().equals("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET");
                error(exchange, 405, "Use GET.");
                return;
            }
            String request = exchange.getRequestURI().getPath();
            if (request.equals("/")) request = "/index.html";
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
            String name = file.getFileName().toString();
            String type = name.endsWith(".js") ? "text/javascript; charset=utf-8"
                : name.endsWith(".css") ? "text/css; charset=utf-8"
                : name.endsWith(".html") ? "text/html; charset=utf-8"
                : "application/octet-stream";
            exchange.getResponseHeaders().set("Cache-Control", "no-cache");
            respond(exchange, 200, type, Files.readAllBytes(file));
        }
    }

    private static void error(HttpExchange exchange, int status, String message) throws IOException {
        String safeMessage = message.replace("\\", "\\\\").replace("\"", "\\\"")
            .replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t");
        respond(exchange, status, "application/json",
            ("{\"error\":\"" + safeMessage + "\"}").getBytes(StandardCharsets.UTF_8));
    }

    private static void respond(HttpExchange exchange, int status, String type, byte[] bytes) throws IOException {
        exchange.getResponseHeaders().set("Content-Type", type);
        exchange.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }
}
