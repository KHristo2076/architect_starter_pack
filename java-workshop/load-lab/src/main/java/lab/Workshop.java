package lab;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.util.Map;
import java.util.Set;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;

public final class Workshop {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Semaphore SLOT = new Semaphore(1);
    private static final Map<String,String> ASSETS = Map.of(
        "/index.html", "text/html", "/ui.js", "text/javascript", "/lab.css", "text/css");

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
        String scenario;
        int afterSlots = 4;
        try {
            var input = JSON.readTree(body);
            scenario = input == null ? "" : input.path("scenario").asText();
            if (!Set.of("pool", "breaker", "profile", "k6").contains(scenario)) throw new IllegalArgumentException();
            if (scenario.equals("pool") && input.has("afterSlots")) {
                var size = input.get("afterSlots");
                if (!size.isInt() || !Set.of(2, 3, 4, 6).contains(size.intValue()))
                    throw new IllegalArgumentException();
                afterSlots = size.intValue();
            }
        } catch (IllegalArgumentException | com.fasterxml.jackson.core.JsonProcessingException e) {
            error(exchange, 400, "Выбери один из сценариев лаборатории.");
            return;
        }
        if (!SLOT.tryAcquire()) {
            error(exchange, 409, "Касса выполняет другой опыт. Повтори запуск через несколько секунд.");
            return;
        }
        try {
            var result = scenario.equals("k6") ? K6Run.run() : LoadExperiments.run(scenario, afterSlots);
            reply(exchange, 200, "application/json", JSON.writeValueAsBytes(result));
        } catch (Exception e) {
            e.printStackTrace();
            error(exchange, 503, "Касса не завершила опыт. Запусти его заново.");
        } finally {
            SLOT.release();
        }
    }

    private static void customRun(HttpExchange exchange) throws IOException {
        if (!"POST".equals(exchange.getRequestMethod()) ||
            !"application/json".equalsIgnoreCase(exchange.getRequestHeaders().getFirst("Content-Type"))) {
            error(exchange, 405, "Для запуска профиля нужен POST с JSON.");
            return;
        }
        byte[] body = exchange.getRequestBody().readNBytes(20001);
        if (body.length > 20000) {
            error(exchange, 413, "Профиль должен быть объёмом до 20 000 байт.");
            return;
        }
        String script;
        try {
            script = JSON.readTree(body).required("script").asText();
            if (script.isBlank()) throw new IllegalArgumentException();
        } catch (IllegalArgumentException | com.fasterxml.jackson.core.JsonProcessingException e) {
            error(exchange, 400, "Передай поле script с текстом профиля k6.");
            return;
        }
        if (!SLOT.tryAcquire()) {
            error(exchange, 409, "Касса выполняет другой опыт. Повтори запуск через несколько секунд.");
            return;
        }
        try {
            reply(exchange, 200, "application/json", JSON.writeValueAsBytes(K6Run.custom(script)));
        } catch (Exception e) {
            e.printStackTrace();
            error(exchange, 503, "Касса не завершила профиль. Проверь сценарий и запусти заново.");
        } finally {
            SLOT.release();
        }
    }

    private static void serve(HttpExchange exchange) throws IOException {
        try (exchange) {
            String path = exchange.getRequestURI().getPath();
            if (path.startsWith("/bench/")) {
                try {
                    int status = K6Run.handle(exchange);
                    reply(exchange, status, "application/json", JSON.writeValueAsBytes(Map.of("ok", status == 200)));
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    error(exchange, 503, "Обработка прервана.");
                }
                return;
            }
            if (path.equals("/api/run")) {
                run(exchange);
                return;
            }
            if (path.equals("/k6/custom")) {
                customRun(exchange);
                return;
            }
            if (!exchange.getRequestMethod().equals("GET")) {
                error(exchange, 405, "Для чтения страницы нужен GET.");
                return;
            }
            if (path.equals("/api/recording")) {
                Path jfr = Path.of("/tmp/ticketflow-latest.jfr");
                if (!Files.exists(jfr)) {
                    error(exchange, 404, "Сначала выполни опыт с записью JFR.");
                } else {
                    byte[] bytes = Files.readAllBytes(jfr);
                    exchange.getResponseHeaders().set("Content-Disposition", "attachment; filename=ticketflow.jfr");
                    exchange.getResponseHeaders().set("Cache-Control", "no-store");
                    exchange.getResponseHeaders().set("Content-Type", "application/octet-stream");
                    exchange.sendResponseHeaders(200, bytes.length);
                    exchange.getResponseBody().write(bytes);
                }
                return;
            }
            if (path.equals("/health")) {
                reply(exchange, 200, "application/json", JSON.writeValueAsBytes(Map.of("ready", true)));
                return;
            }
            if (path.equals("/")) path = "/index.html";
            var mime = ASSETS.get(path);
            if (mime != null) {
                String resource = "/ui" + path;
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
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.start();
    }
}
