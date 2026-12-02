package lab;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;

public final class Workshop {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Semaphore SLOT = new Semaphore(1);
    private static final Map<String,String> ASSETS = Map.of(
        "/index.html", "text/html", "/ui.js", "text/javascript", "/lab.css", "text/css",
        "/viewer.js", "text/javascript", "/bpmn-js.css", "text/css", "/diagram-js.css", "text/css",
        "/LICENSE-bpmn-js.txt", "text/plain", "/booking.bpmn", "application/xml");

    private static void reply(HttpExchange exchange, int status, String mime, byte[] bytes) throws IOException {
        exchange.getResponseHeaders().set("Content-Type", mime + "; charset=utf-8");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }

    private static void error(HttpExchange exchange, int status, String message) throws IOException {
        reply(exchange, status, "application/json", JSON.writeValueAsBytes(Map.of("error", message)));
    }

    private static void run(HttpExchange exchange) throws IOException {
        if (!"POST".equals(exchange.getRequestMethod()) ||
            !"application/json".equalsIgnoreCase(exchange.getRequestHeaders().getFirst("Content-Type"))) {
            error(exchange, 405, "Для запуска нужен POST с JSON.");
            return;
        }
        byte[] body = exchange.getRequestBody().readNBytes(1025);
        if (body.length > 1024) {
            error(exchange, 413, "Слишком большой запрос.");
            return;
        }
        BookingRun.Scenario scenario;
        try {
            var input = JSON.readTree(body);
            scenario = BookingRun.Scenario.parse(input == null ? "" : input.path("scenario").asText());
        } catch (IllegalArgumentException | com.fasterxml.jackson.core.JsonProcessingException e) {
            error(exchange, 400, "Выбери один из сценариев лаборатории.");
            return;
        }
        if (!SLOT.tryAcquire()) {
            error(exchange, 409, "Движок выполняет другой опыт. Повтори запуск через несколько секунд.");
            return;
        }
        try {
            var result = BookingRun.execute(scenario);
            reply(exchange, 200, "application/json", JSON.writeValueAsBytes(result));
        } catch (Exception e) {
            e.printStackTrace();
            error(exchange, 503, "Движок не завершил опыт. Запусти его заново.");
        } finally {
            SLOT.release();
        }
    }

    private static void serve(HttpExchange exchange) throws IOException {
        try (exchange) {
            String path = exchange.getRequestURI().getPath();
            if (path.equals("/api/run")) {
                run(exchange);
                return;
            }
            if (!exchange.getRequestMethod().equals("GET")) {
                error(exchange, 405, "Для чтения страницы нужен GET.");
                return;
            }
            if (path.equals("/health")) {
                reply(exchange, 200, "application/json", JSON.writeValueAsBytes(Map.of("ready", true)));
                return;
            }
            if (path.equals("/")) path = "/index.html";
            var mime = ASSETS.get(path);
            if (mime != null) {
                String resource = path.equals("/booking.bpmn") ? path : "/ui" + path;
                try (var stream = Workshop.class.getResourceAsStream(resource)) {
                    if (stream != null) {
                        reply(exchange, 200, mime, stream.readAllBytes());
                        return;
                    }
                }
            }
            error(exchange, 404, "Страница не найдена.");
        }
    }

    public static void main(String[] args) throws IOException {
        var server = HttpServer.create(new InetSocketAddress(8080), 16);
        server.createContext("/", Workshop::serve);
        server.setExecutor(Executors.newFixedThreadPool(3));
        server.start();
    }
}
