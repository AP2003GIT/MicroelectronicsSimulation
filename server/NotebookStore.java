import com.sun.net.httpserver.HttpExchange;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

final class NotebookStore {
    private static final Pattern ID = Pattern.compile("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");
    private static final Pattern LOCAL_HOST = Pattern.compile("(?:127\\.0\\.0\\.1|localhost)(?::[0-9]{1,5})?");

    private final boolean experiments;
    private final String route;
    private final String extension;
    private final String item;
    private final int maxBytes;
    private final Path directory;

    NotebookStore(boolean experiments) {
        this.experiments = experiments;
        route = experiments ? "/api/experiments" : "/api/notebook";
        extension = experiments ? ".experiment" : ".paper";
        item = experiments ? "experiment" : "paper";
        maxBytes = experiments ? 32 * 1024 : 12 * 1024 * 1024;
        directory = libraryDirectory(experiments);
    }

    String route() { return route; }

    private record PaperInfo(String id, String title, long updatedAt, String revision) {
        String json() {
            String escaped = title.replace("\\", "\\\\").replace("\"", "\\\"");
            return "{\"id\":\"" + id + "\",\"title\":\"" + escaped + "\",\"updatedAt\":" + updatedAt + "}";
        }

        String etag() {
            return "\"" + revision + "\"";
        }
    }

    private static Path libraryDirectory(boolean experiments) {
        String override = System.getenv(experiments ? "NANOLAB_EXPERIMENTS_DIR" : "NANOLAB_NOTEBOOK_DIR");
        if (override != null && !override.isBlank()) return Path.of(override).toAbsolutePath().normalize();
        String local = System.getenv("LOCALAPPDATA");
        String folder = experiments ? "Experiments" : "Notebook";
        return local == null || local.isBlank()
            ? Path.of(System.getProperty("user.home"), ".nanolab", folder)
            : Path.of(local, "NanoLab", folder);
    }

    void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            exchange.getResponseHeaders().set("Cache-Control", "no-store");
            if (!fromLocalApp(exchange)) {
                LabServer.error(exchange, 403, experiments ? "Open Saved experiments from the NanoLab app." : "Open Notebook from the NanoLab app.");
                return;
            }
            try {
                String path = exchange.getRequestURI().getPath();
                String method = exchange.getRequestMethod();
                if (path.equals(route)) {
                    if (method.equals("GET")) list(exchange);
                    else methodNotAllowed(exchange, "GET");
                    return;
                }
                if (!path.startsWith(route + "/")) {
                    notFound(exchange);
                    return;
                }
                String id = path.substring(route.length() + 1);
                if (!ID.matcher(id).matches()) {
                    notFound(exchange);
                    return;
                }
                Path file = directory.resolve(id + extension);
                switch (method) {
                    case "GET" -> read(exchange, id, file);
                    case "PUT" -> save(exchange, id, file);
                    case "DELETE" -> change(exchange, id, file, null, null);
                    default -> methodNotAllowed(exchange, "GET, PUT, DELETE");
                }
            } catch (NoSuchFileException exception) {
                notFound(exchange);
            } catch (IllegalArgumentException exception) {
                LabServer.error(exchange, 400, "The " + item + " request is invalid.");
            } catch (IOException exception) {
                LabServer.error(exchange, 500, experiments ? "NanoLab could not access saved experiments." : "NanoLab could not access the notebook on this device.");
            }
        }
    }

    private void notFound(HttpExchange exchange) throws IOException {
        LabServer.error(exchange, 404, experiments ? "Experiment not found." : "Paper not found.");
    }

    private static boolean fromLocalApp(HttpExchange exchange) {
        var headers = exchange.getRequestHeaders();
        String host = headers.getFirst("Host");
        String origin = headers.getFirst("Origin");
        String site = headers.getFirst("Sec-Fetch-Site");
        return host != null && LOCAL_HOST.matcher(host).matches()
            && (site == null || site.equals("same-origin") || site.equals("none"))
            && (origin == null || origin.equals("http://" + host));
    }

    private void list(HttpExchange exchange) throws IOException {
        Files.createDirectories(directory);
        var papers = new ArrayList<PaperInfo>();
        try (var entries = Files.newDirectoryStream(directory, "*" + extension)) {
            for (Path file : entries) {
                String name = file.getFileName().toString();
                String id = name.substring(0, name.length() - extension.length());
                if (!ID.matcher(id).matches() || !Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) continue;
                try (var input = new DataInputStream(Files.newInputStream(file))) {
                    papers.add(readInfo(input, id));
                } catch (NoSuchFileException exception) {
                    // Another window can remove a paper while the list is reading.
                }
            }
        }
        papers.sort(Comparator.comparingLong(PaperInfo::updatedAt).reversed());
        json(exchange, 200, papers.stream().map(PaperInfo::json).collect(Collectors.joining(",", "[", "]")));
    }

    private static PaperInfo readInfo(DataInputStream input, String id) throws IOException {
        return new PaperInfo(id, input.readUTF(), input.readLong(), input.readUTF());
    }

    private void read(HttpExchange exchange, String id, Path file) throws IOException {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) throw new NoSuchFileException(id);
        try (var input = new DataInputStream(Files.newInputStream(file))) {
            PaperInfo paper = readInfo(input, id);
            byte[] content = input.readNBytes(maxBytes + 1);
            if (content.length > maxBytes) throw new IOException("Saved document is too large");
            exchange.getResponseHeaders().set("ETag", paper.etag());
            LabServer.respond(exchange, 200, "application/json; charset=utf-8", content);
        }
    }

    private void save(HttpExchange exchange, String id, Path file) throws IOException {
        String type = exchange.getRequestHeaders().getFirst("Content-Type");
        if (type == null || !type.matches("(?i)application/json(?:;.*)?")) {
            LabServer.error(exchange, 415, "Send the " + item + " as JSON.");
            return;
        }
        String title = LabServer.parseQuery(exchange.getRequestURI().getRawQuery())
            .getOrDefault("title", "").replaceAll("\\p{Cntrl}", "").strip();
        if (title.isEmpty()) title = "Untitled " + item;
        if (title.length() > 80) {
            LabServer.error(exchange, 400, "Use a title of 80 characters or fewer.");
            return;
        }
        byte[] content = exchange.getRequestBody().readNBytes(maxBytes + 1);
        if (content.length > maxBytes) {
            LabServer.error(exchange, 413, experiments ? "This experiment is too large." : "This paper is full. Try removing an image or creating another paper.");
            return;
        }
        if (content.length < 2 || content[0] != '{' || content[content.length - 1] != '}') {
            LabServer.error(exchange, 400, "The " + item + " payload must be a JSON object.");
            return;
        }
        change(exchange, id, file, title, content);
    }

    private synchronized void change(HttpExchange exchange, String id, Path file, String title, byte[] content) throws IOException {
        Files.createDirectories(directory);
        try (var channel = FileChannel.open(directory.resolve(".lock"), StandardOpenOption.CREATE, StandardOpenOption.WRITE);
             var lock = channel.lock()) {
            PaperInfo existing = null;
            if (Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
                try (var input = new DataInputStream(Files.newInputStream(file))) {
                    existing = readInfo(input, id);
                }
            }
            var headers = exchange.getRequestHeaders();
            boolean matches = existing == null ? content != null && "*".equals(headers.getFirst("If-None-Match"))
                : existing.etag().equals(headers.getFirst("If-Match"));
            if (!matches) {
                LabServer.error(exchange, 412, experiments ? "This experiment changed in another window."
                    : "This paper changed in another window. Save your edits as a copy to keep them.");
                return;
            }
            if (content == null) {
                Files.delete(file);
                exchange.sendResponseHeaders(204, -1);
                return;
            }
            PaperInfo next = new PaperInfo(id, title, System.currentTimeMillis(), UUID.randomUUID().toString());
            write(file, next, content);
            exchange.getResponseHeaders().set("ETag", next.etag());
            json(exchange, existing == null ? 201 : 200, next.json());
        }
    }

    private void write(Path file, PaperInfo paper, byte[] content) throws IOException {
        Path temporary = Files.createTempFile(directory, "paper-", ".tmp");
        try {
            try (var output = new DataOutputStream(Files.newOutputStream(temporary))) {
                output.writeUTF(paper.title());
                output.writeLong(paper.updatedAt());
                output.writeUTF(paper.revision());
                output.write(content);
            }
            try {
                Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException exception) {
                Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    private void methodNotAllowed(HttpExchange exchange, String allow) throws IOException {
        exchange.getResponseHeaders().set("Allow", allow);
        LabServer.error(exchange, 405, "Choose a supported " + (experiments ? "experiment" : "notebook") + " action.");
    }

    private static void json(HttpExchange exchange, int status, String body) throws IOException {
        LabServer.respond(exchange, status, "application/json; charset=utf-8", body.getBytes(StandardCharsets.UTF_8));
    }
}
