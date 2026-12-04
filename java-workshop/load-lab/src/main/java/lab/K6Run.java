package lab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.nio.file.Files;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

final class K6Run {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final K6Run MANUAL = new K6Run();
    private static volatile K6Run experiment;
    private final String id = UUID.randomUUID().toString();
    private final Semaphore slots = new Semaphore(2);
    private final AtomicInteger active = new AtomicInteger(), waiting = new AtomicInteger();
    private final AtomicInteger peakActive = new AtomicInteger(), peakWaiting = new AtomicInteger();

    // The generator and this target are in the same container. Each operation has a fixed mock I/O cost.
    static int handle(HttpExchange exchange) throws InterruptedException {
        if (!exchange.getRemoteAddress().getAddress().isLoopbackAddress()) return 404;
        String query = exchange.getRequestURI().getRawQuery();
        if (query == null || !query.matches("event=[0-5]")) return 400;
        String path = exchange.getRequestURI().getPath();
        int cost = switch (path) {
            case "/bench/catalog" -> 8;
            case "/bench/reserve" -> 24;
            case "/bench/payment" -> 72;
            default -> 0;
        };
        if (cost == 0) return 404;
        if (!exchange.getRequestMethod().equals(cost == 8 ? "GET" : "POST")) return 405;
        var run = experiment;
        String token = exchange.getRequestHeaders().getFirst("X-Trial");
        if (run == null || !run.id.equals(token)) run = MANUAL;
        return run.serve(cost + Character.digit(query.charAt(6), 10));
    }

    private int serve(int millis) throws InterruptedException {
        if (!slots.tryAcquire()) {
            peakWaiting.accumulateAndGet(waiting.incrementAndGet(), Math::max);
            try {
                if (!slots.tryAcquire(200, TimeUnit.MILLISECONDS)) return 503;
            } finally {
                waiting.decrementAndGet();
            }
        }
        try {
            peakActive.accumulateAndGet(active.incrementAndGet(), Math::max);
            Thread.sleep(millis);
            return 200;
        } finally {
            active.decrementAndGet();
            slots.release();
        }
    }

    private static String latency(JsonNode report, String metric) {
        var value = report.path(metric);
        return value.isNumber() ? String.format(Locale.forLanguageTag("ru"), "%.1f мс", value.asDouble()) : "нет замеров";
    }

    // Runs a student-written k6 profile against the same bench and returns the measured protocol.
    static Object custom(String script) throws Exception {
        var run = new K6Run();
        var source = Files.createTempFile("ticketflow-k6-custom-", ".js");
        var report = Files.createTempFile("ticketflow-k6-report-", ".json");
        Files.writeString(source, script);
        var command = new ProcessBuilder("k6", "run", "--quiet", "--address", "",
            "--summary-export", report.toString(), source.toString());
        command.environment().put("TRIAL_ID", run.id);
        command.environment().put("K6_NO_USAGE_REPORT", "true");
        command.redirectOutput(ProcessBuilder.Redirect.DISCARD);
        command.redirectError(ProcessBuilder.Redirect.INHERIT);
        experiment = run;
        Process process = null;
        try {
            process = command.start();
            if (!process.waitFor(25, TimeUnit.SECONDS)) throw new IOException("k6 did not complete");
            // A non-zero exit (failed thresholds) still carries a usable measurement.
            JsonNode root = JSON.readTree(report.toFile());
            JsonNode metrics = root.required("metrics");
            int total = metrics.required("http_reqs").required("count").intValue();
            if (total == 0) throw new IOException("No k6 HTTP samples");
            // Rate metrics count non-zero samples in passes: for http_req_failed those are the errors.
            int errors = metrics.path("http_req_failed").path("values").path("passes").asInt(0);
            int dropped = metrics.path("dropped_iterations").path("values").path("count").asInt(0);
            var duration = metrics.required("http_req_duration");
            var trial = Map.ofEntries(
                Map.entry("name", "Профиль ученика"), Map.entry("total", total), Map.entry("ok", total - errors),
                Map.entry("errors", errors), Map.entry("dropped", dropped),
                Map.entry("catalog", metrics.path("catalog_calls").path("count").asInt(0)),
                Map.entry("reserve", metrics.path("reserve_calls").path("count").asInt(0)),
                Map.entry("payment", metrics.path("payment_calls").path("count").asInt(0)),
                Map.entry("p50Ms", duration.path("med").asDouble(-1)), Map.entry("p95Ms", duration.path("p(95)").asDouble(-1)),
                Map.entry("p99Ms", duration.path("p(99)").asDouble(-1)),
                Map.entry("elapsedMs", root.path("state").path("testRunDurationMs").asDouble(-1)),
                Map.entry("maxActive", run.peakActive.get()), Map.entry("maxQueued", run.peakWaiting.get()),
                Map.entry("exitCode", process.exitValue()));
            var notes = List.of(
                "k6 выполнил профиль ученика против учебной кассы в том же контейнере. Задержки операций фиксированы.",
                "Счётчики операций собраны по тегам name=catalog/reserve/payment. Ошибкой считается любой статус кроме 200.",
                "Пики занятых слотов и очереди измерены на стороне кассы. Генератор и касса делят CPU контейнера.");
            return Map.of("scenario", "k6-custom", "trials", List.of(trial), "notes", notes, "recording", false);
        } finally {
            if (process != null && process.isAlive()) {
                process.destroyForcibly();
                process.waitFor(2, TimeUnit.SECONDS);
            }
            experiment = null;
            Files.deleteIfExists(source);
            Files.deleteIfExists(report);
        }
    }

    static Object run() throws Exception {
        var run = new K6Run();
        var report = Files.createTempFile("ticketflow-k6-", ".json");
        var command = new ProcessBuilder("k6", "run", "--quiet", "--address", "", "/app/k6/checkout.js");
        command.environment().put("TRIAL_ID", run.id);
        command.environment().put("REPORT_FILE", report.toString());
        command.environment().put("K6_NO_USAGE_REPORT", "true");
        command.redirectOutput(ProcessBuilder.Redirect.DISCARD);
        command.redirectError(ProcessBuilder.Redirect.INHERIT);
        experiment = run;
        Process process = null;
        try {
            process = command.start();
            if (!process.waitFor(20, TimeUnit.SECONDS) || process.exitValue() != 0)
                throw new IOException("k6 did not complete");
            JsonNode result = JSON.readTree(report.toFile());
            int total = result.required("total").intValue(), errors = result.required("errors").intValue();
            if (total == 0) throw new IOException("No k6 HTTP samples");
            var trial = Map.of("name", "Касса · 20 итераций/с", "total", total, "ok", total - errors,
                "errors", errors, "p50Ms", result.required("p50Ms"), "p95Ms", result.required("p95Ms"),
                "p99Ms", result.required("p99Ms"), "elapsedMs", result.required("elapsedMs"),
                "maxActive", run.peakActive.get(), "maxQueued", run.peakWaiting.get());
            var notes = List.of(
                "k6 планировал 20 итераций в секунду в течение 3 секунд. Каждая начатая итерация делает один HTTP-запрос к Java-кассе в том же контейнере.",
                "Фактически выполнено: просмотр — " + result.get("catalog") + ", бронь — " + result.get("reserve")
                    + ", оплата — " + result.get("payment") + ". Пропущено стартов (dropped_iterations): " + result.get("dropped") + ".",
                "p95 по видам операций: просмотр — " + latency(result, "catalogP95") + ", бронь — "
                    + latency(result, "reserveP95") + ", оплата — " + latency(result, "paymentP95") + ". Сравни эти значения с общей строкой.",
                "Перцентили k6 по всем выполненным HTTP-запросам измеряют отправку, ожидание ответа и получение. Время установления соединения учитывается отдельно. Ошибкой считаем любой результат кроме HTTP 200.",
                "У трёх обработчиков разные учебные задержки. Пики занятых слотов и очереди измерены на стороне кассы. Генератор и касса делят CPU контейнера."
            );
            return Map.of("scenario", "k6", "trials", List.of(trial), "notes", notes, "recording", false);
        } finally {
            if (process != null && process.isAlive()) {
                process.destroyForcibly();
                process.waitFor(2, TimeUnit.SECONDS);
            }
            experiment = null;
            Files.deleteIfExists(report);
        }
    }
}
