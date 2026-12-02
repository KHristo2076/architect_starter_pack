import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Properties;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Two release artifacts use the same code, with behavior selected by their packaged version. */
public final class CashDesk {
    private final String version;
    private final String revision;
    private final String digest;
    private final boolean candidate;
    private final AtomicBoolean accepting = new AtomicBoolean(true);

    private CashDesk() throws Exception {
        Properties build = new Properties();
        try (InputStream file = CashDesk.class.getResourceAsStream("/release.properties")) {
            build.load(file);
        }
        version = build.getProperty("version");
        revision = build.getProperty("revision");
        candidate = "2.0.0".equals(version);
        Path jar = Path.of(CashDesk.class.getProtectionDomain().getCodeSource().getLocation().toURI());
        digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(jar)));
    }

    private static String quote(String value) {
        StringBuilder out = new StringBuilder("\"");
        for (char c : value.toCharArray()) {
            if (c == '"' || c == '\\') out.append('\\').append(c);
            else if (c < 32) out.append("\\u%04x".formatted((int) c));
            else out.append(c);
        }
        return out.append('"').toString();
    }

    private void reply(HttpExchange exchange, int code, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.getResponseHeaders().set("X-Release-Version", version);
        exchange.sendResponseHeaders(code, bytes.length);
        try (var output = exchange.getResponseBody()) {
            output.write(bytes);
        }
    }

    private void serve(HttpExchange request) throws IOException {
        try (request) {
            if (!"GET".equals(request.getRequestMethod())) {
                reply(request, 405, "{}");
                return;
            }
            String profile = request.getRequestHeaders().getFirst("X-Lab-Profile");
            boolean ready = accepting.get() && !(candidate && "unready".equals(profile));
            switch (request.getRequestURI().getPath()) {
                case "/live" -> reply(request, 200, "{\"live\":true}");
                case "/ready" -> reply(request, ready ? 200 : 503, "{\"ready\":" + ready + "}");
                case "/identity" -> reply(request, 200, "{\"version\":" + quote(version) +
                        ",\"revision\":" + quote(revision) + ",\"jarSha256\":" + quote(digest) +
                        ",\"environment\":" + quote(System.getenv().getOrDefault("RELEASE_ENV", "workshop")) +
                        ",\"javaVersion\":" + quote(System.getProperty("java.version")) + "}");
                case "/quote/full", "/quote/half" -> {
                    if (!ready) {
                        reply(request, 503, "{\"reason\":\"not_ready\"}");
                        return;
                    }
                    boolean half = request.getRequestURI().getPath().endsWith("/half");
                    String key = candidate && half && "regression".equals(profile) ? "amountMinor" : "priceMinor";
                    String extra = candidate ? ",\"displayLocale\":\"ru-RU\"" : "";
                    reply(request, 200, "{\"currency\":\"RUB\"," + quote(key) + ":" +
                            (half ? 6000 : 12000) + extra + "}");
                }
                case "/store" -> {
                    boolean hasLegacyColumn = "present".equals(request.getRequestHeaders().getFirst("X-Legacy-Column"));
                    String readColumn = "price_minor";
                    String write = "INSERT INTO bookings (booking,price_minor) VALUES (?,?)";
                    if (candidate && hasLegacyColumn) {
                        readColumn = "COALESCE(amount_minor,price_minor)";
                        write = "INSERT INTO bookings (booking,price_minor,amount_minor) VALUES (?,?,?)";
                    } else if (candidate) {
                        readColumn = "amount_minor";
                        write = "INSERT INTO bookings (booking,amount_minor) VALUES (?,?)";
                    }
                    String read = "SELECT booking," + readColumn + " FROM bookings ORDER BY booking";
                    reply(request, 200, "{\"read\":" + quote(read) + ",\"write\":" + quote(write) +
                            ",\"dualWrite\":" + (candidate && hasLegacyColumn) + "}");
                }
                default -> reply(request, 404, "{}");
            }
        }
    }

    public static void main(String[] args) throws Exception {
        CashDesk app = new CashDesk();
        HttpServer http = HttpServer.create(new InetSocketAddress(8080), 16);
        ExecutorService workers = Executors.newFixedThreadPool(3);
        http.setExecutor(workers);
        http.createContext("/", app::serve);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            app.accepting.set(false);
            http.stop(4);
            workers.shutdown();
        }));
        http.start();
    }
}
