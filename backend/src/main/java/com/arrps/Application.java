package com.arrps;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * Main entry point for the AR Rock Paper Scissors Arena backend server.
 * Hosts the Java REST API (/api/*) and serves the 3D AR web frontend from disk or embedded JAR resources.
 */
public class Application {

    private static final int DEFAULT_PORT = 8080;

    private static final Map<String, String> MIME_TYPES = Map.ofEntries(
            Map.entry(".html", "text/html; charset=utf-8"),
            Map.entry(".css", "text/css; charset=utf-8"),
            Map.entry(".js", "application/javascript; charset=utf-8"),
            Map.entry(".json", "application/json; charset=utf-8"),
            Map.entry(".svg", "image/svg+xml"),
            Map.entry(".png", "image/png"),
            Map.entry(".jpg", "image/jpeg"),
            Map.entry(".ico", "image/x-icon")
    );

    public static void main(String[] args) throws IOException {
        int port = resolvePort(args);
        Path frontendDir = locateFrontendDir();

        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", port), 0);
        GameController controller = new GameController();

        server.createContext("/api/", controller);
        server.createContext("/", new StaticAssetHandler(frontendDir));
        server.setExecutor(Executors.newFixedThreadPool(8));
        server.start();

        System.out.println("====================================================");
        System.out.println("   AR ROCK PAPER SCISSORS ARENA - JAVA BACKEND");
        System.out.println("====================================================");
        System.out.println("Server running at : http://localhost:" + port);
        System.out.println("Frontend source   : " + (frontendDir != null ? frontendDir.toAbsolutePath() : "Embedded JAR (/static)"));
        System.out.println("Java runtime      : " + System.getProperty("java.version"));
        System.out.println("Press Ctrl+C to stop the server.");

        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            System.out.println("Shutting down AR Rock Paper Scissors Arena server...");
            server.stop(1);
        }));
    }

    private static int resolvePort(String[] args) {
        for (String arg : args) {
            if (arg.startsWith("--port=")) {
                return parsePortOrDefault(arg.substring("--port=".length()), DEFAULT_PORT);
            }
        }
        String envPort = System.getenv("PORT");
        if (envPort != null && !envPort.isBlank()) {
            return parsePortOrDefault(envPort, DEFAULT_PORT);
        }
        return DEFAULT_PORT;
    }

    private static int parsePortOrDefault(String raw, int fallback) {
        try {
            int parsed = Integer.parseInt(raw.trim());
            return (parsed > 0 && parsed <= 65535) ? parsed : fallback;
        } catch (NumberFormatException ignored) {
            return fallback;
        }
    }

    private static Path locateFrontendDir() {
        Path[] candidates = {
                Paths.get("frontend"),
                Paths.get("..", "frontend"),
                Paths.get("ar-rps-arena", "frontend")
        };
        for (Path candidate : candidates) {
            if (Files.isDirectory(candidate) && Files.exists(candidate.resolve("index.html"))) {
                return candidate.normalize();
            }
        }
        return null;
    }

    /**
     * Serves static frontend files from disk during development, or from /static inside the JAR.
     */
    private static class StaticAssetHandler implements HttpHandler {
        private final Path frontendDir;

        StaticAssetHandler(Path frontendDir) {
            this.frontendDir = frontendDir;
        }

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"GET".equalsIgnoreCase(exchange.getRequestMethod())) {
                byte[] msg = "Method Not Allowed".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(405, msg.length);
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write(msg);
                }
                return;
            }

            String rawPath = exchange.getRequestURI().getPath();
            String relativePath = ("/".equals(rawPath) || rawPath.isBlank()) ? "index.html" : rawPath.substring(1);

            if (relativePath.contains("..") || relativePath.contains("\\")) {
                sendNotFound(exchange);
                return;
            }

            byte[] content = readFromDisk(relativePath);
            if (content == null) {
                content = readFromClasspath(relativePath);
            }

            if (content == null) {
                sendNotFound(exchange);
                return;
            }

            exchange.getResponseHeaders().set("Content-Type", detectMimeType(relativePath));
            exchange.getResponseHeaders().set("Cache-Control", "no-store");
            exchange.sendResponseHeaders(200, content.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(content);
            }
        }

        private byte[] readFromDisk(String relativePath) throws IOException {
            if (frontendDir == null) {
                return null;
            }
            Path resolved = frontendDir.resolve(relativePath).normalize();
            if (!resolved.startsWith(frontendDir) || !Files.isRegularFile(resolved)) {
                return null;
            }
            return Files.readAllBytes(resolved);
        }

        private byte[] readFromClasspath(String relativePath) throws IOException {
            String resourcePath = "/static/" + relativePath;
            try (InputStream stream = Application.class.getResourceAsStream(resourcePath)) {
                if (stream == null) {
                    return null;
                }
                return stream.readAllBytes();
            }
        }

        private void sendNotFound(HttpExchange exchange) throws IOException {
            byte[] msg = "404 - Resource Not Found".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
            exchange.sendResponseHeaders(404, msg.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(msg);
            }
        }

        private static String detectMimeType(String path) {
            int dotIndex = path.lastIndexOf('.');
            if (dotIndex < 0) {
                return "application/octet-stream";
            }
            String ext = path.substring(dotIndex).toLowerCase();
            return MIME_TYPES.getOrDefault(ext, "application/octet-stream");
        }
    }
}
