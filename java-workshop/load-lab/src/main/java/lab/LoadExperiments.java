package lab;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;
import java.util.function.LongSupplier;
import java.util.function.Supplier;
import jdk.jfr.Event;
import jdk.jfr.Label;
import jdk.jfr.Name;
import jdk.jfr.Recording;
import jdk.jfr.consumer.RecordedFrame;
import jdk.jfr.consumer.RecordingFile;

public final class LoadExperiments {
    public record Trial(String name, int total, int ok, int errors, double p50Ms, double p95Ms,
                        double p99Ms, int maxActive, int maxQueued, double elapsedMs) {}
    public record Result(String scenario, List<Trial> trials, List<String> notes, boolean recording) {}

    public static Result run(String scenario, int afterSlots) throws Exception {
        return switch (scenario) {
            case "pool" -> pool(afterSlots);
            case "breaker" -> breaker();
            case "profile" -> profile();
            default -> throw new IllegalArgumentException("Неизвестный опыт");
        };
    }

    private static final class Measurements {
        private final String name;
        private final List<Long> durations = new ArrayList<>();
        private final long start = System.nanoTime();
        private int errors;

        private Measurements(String name) { this.name = name; }

        synchronized void add(long from, boolean success) {
            durations.add(System.nanoTime() - from);
            if (!success) errors++;
        }

        Trial finish(int active, int queued) {
            long elapsed = System.nanoTime() - start;
            durations.sort(Long::compare);
            return new Trial(name, durations.size(), durations.size() - errors, errors, percentile(50),
                percentile(95), percentile(99), active, queued, elapsed / 1_000_000.0);
        }

        private double percentile(int percent) {
            int rank = (durations.size() * percent + 99) / 100;
            return durations.get(rank - 1) / 1_000_000.0;
        }
    }

    private static Result pool(int afterSlots) throws InterruptedException {
        var small = poolTrial(2);
        var large = poolTrial(afterSlots);
        return new Result("pool", List.of(small, large), List.of(
            "В обоих прогонах касса предлагает 48 запросов с интервалом 10 мс. Следующий приход запланирован независимо от предыдущего ответа. Меняется число рабочих слотов.",
            "Занятый слот ждёт 32 мс, имитируя обращение к хранилищу. Четыре запроса помещаются в очередь. При заполнении слотов и очереди запрос сразу получает отказ.",
            "Задержка измерена от планового прихода до ответа. В p50, p95 и p99 входят все попытки, включая быстрые отказы. Смотри на ошибки вместе с хвостом задержек.",
            "Пик занятых слотов измеряется внутри обработчиков. Глубина очереди наблюдается после отправки каждого запроса. На цифры влияет планировщик этой машины."
        ), false);
    }

    private static Trial poolTrial(int slots) throws InterruptedException {
        var executor = new ThreadPoolExecutor(slots, slots, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(4));
        var active = new AtomicInteger();
        var peak = new AtomicInteger();
        int maxQueued = 0;
        try {
            executor.prestartAllCoreThreads();
            var metrics = new Measurements(slots + " рабочих слота");
            long start = System.nanoTime();
            for (int i = 0; i < 48; i++) {
                long arrival = start + TimeUnit.MILLISECONDS.toNanos(i * 10L);
                TimeUnit.NANOSECONDS.sleep(arrival - System.nanoTime());
                try {
                    executor.execute(() -> {
                        peak.accumulateAndGet(active.incrementAndGet(), Math::max);
                        try {
                            Thread.sleep(32);
                            metrics.add(arrival, true);
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt();
                            metrics.add(arrival, false);
                        } finally {
                            active.decrementAndGet();
                        }
                    });
                    maxQueued = Math.max(maxQueued, executor.getQueue().size());
                } catch (RejectedExecutionException e) {
                    maxQueued = 4;
                    metrics.add(arrival, false);
                }
            }
            executor.shutdown();
            if (!executor.awaitTermination(8, TimeUnit.SECONDS)) throw new IllegalStateException("Пул не завершил прогон");
            return metrics.finish(peak.get(), maxQueued);
        } finally {
            executor.shutdownNow();
        }
    }

    private enum State { CLOSED, OPEN, HALF_OPEN }

    // One caller drives this experiment. A concurrent breaker must also arbitrate probes.
    private static final class Circuit {
        private final LongSupplier now;
        private State state = State.CLOSED;
        private long nextProbe;
        private int consecutiveFailures;
        int sent;
        int fastFailures;

        Circuit(LongSupplier now) { this.now = now; }

        boolean call(BooleanSupplier dependency) {
            if (state == State.OPEN) {
                if (now.getAsLong() < nextProbe) {
                    fastFailures++;
                    return false;
                }
                state = State.HALF_OPEN;
            }
            sent++;
            if (dependency.getAsBoolean()) {
                state = State.CLOSED;
                consecutiveFailures = 0;
                return true;
            }
            if (++consecutiveFailures >= 2 || state == State.HALF_OPEN) {
                state = State.OPEN;
                nextProbe = now.getAsLong() + 5000;
            }
            return false;
        }
    }

    private static final class PaymentStub implements AutoCloseable {
        private HttpServer server;
        private URL endpoint;
        private int port;

        void start() throws IOException {
            var address = new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port);
            server = HttpServer.create(address, 4);
            server.createContext("/pay", exchange -> {
                try (exchange) {
                    exchange.sendResponseHeaders(204, -1);
                }
            });
            port = server.getAddress().getPort();
            endpoint = URI.create("http://127.0.0.1:" + port + "/pay").toURL();
            server.start();
        }

        boolean pay() {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) endpoint.openConnection(java.net.Proxy.NO_PROXY);
                connection.setInstanceFollowRedirects(false);
                connection.setRequestProperty("Connection", "close");
                connection.setConnectTimeout(400);
                connection.setReadTimeout(400);
                return connection.getResponseCode() == 204;
            } catch (IOException e) {
                return false;
            } finally {
                if (connection != null) connection.disconnect();
            }
        }

        public void close() {
            if (server != null) server.stop(0);
            server = null;
        }
    }

    private static Trial requests(String name, int count, BooleanSupplier action) {
        var metrics = new Measurements(name);
        for (int i = 0; i < count; i++) {
            long start = System.nanoTime();
            metrics.add(start, action.getAsBoolean());
        }
        return metrics.finish(1, 0);
    }

    private static Result breaker() throws IOException {
        var trials = new ArrayList<Trial>();
        var clock = new AtomicLong();
        var circuit = new Circuit(clock::get);
        try (var stub = new PaymentStub()) {
            stub.start();
            trials.add(requests("Рабочая оплата", 1, () -> circuit.call(stub::pay)));
            stub.close();
            trials.add(requests("Платёжный сервис остановлен", 2, () -> circuit.call(stub::pay)));
            trials.add(requests("Быстрый отказ при OPEN", 3, () -> circuit.call(stub::pay)));
            Set<String> holds = new HashSet<>();
            trials.add(requests("Резерв места без списания", 3, () -> holds.add("hold-" + holds.size())));
            stub.start();
            clock.addAndGet(5000);
            trials.add(requests("Проба после паузы", 1, () -> circuit.call(stub::pay)));
            trials.add(requests("Следующая оплата", 1, () -> circuit.call(stub::pay)));
            return new Result("breaker", List.copyOf(trials), List.of(
                "Платёжная зависимость — HTTP-сервис на loopback внутри контейнера. После первой оплаты стенд останавливает его. Две ошибки подряд размыкают цепь.",
                "Попыток обратиться к HTTP-сервису за весь опыт: " + circuit.sent + ". Быстрых отказов, при которых HTTP-вызов пропущен: " + circuit.fastFailures + ".",
                "Независимая операция поместила " + holds.size() + " резерва в учебный реестр. Оплата остаётся отдельной операцией.",
                "Сервис запущен снова на том же порту. Часы автомата переведены на 5 секунд, реальное время запросов измерено отдельно. Первая разрешённая проба проверяет доступность. Итоговое состояние цепи: " + circuit.state + ".",
                "В каждой строке запросы последовательны. На таких маленьких выборках p95 часто совпадает с максимумом."
            ), false);
        }
    }

    @Name("ticketflow.PriceSweep")
    @Label("Расчёт минимальных цен по секторам")
    static final class PriceSweep extends Event {
        @Label("Стратегия обхода") String strategy;
        @Label("Совпали минимумы всех секторов") boolean matched;
    }

    private static final Path LATEST = Path.of("/tmp/ticketflow-latest.jfr");

    private static Result profile() throws IOException {
        int[] prices = new int[131072];
        int[] sectors = new int[prices.length];
        int[] expected = new int[64];
        Arrays.fill(expected, Integer.MAX_VALUE);
        for (int i = 0; i < prices.length; i++) {
            sectors[i] = i % 64;
            prices[i] = 1000 + (i * 257) % 9851;
            expected[sectors[i]] = Math.min(expected[sectors[i]], prices[i]);
        }
        Path file = Files.createTempFile(LATEST.getParent(), "ticketflow-run-", ".jfr");
        try {
            Trial repeatedSweep, singlePass;
            try (var recording = new Recording()) {
                recording.setMaxSize(12 * 1024 * 1024);
                recording.enable(PriceSweep.class);
                recording.enable("jdk.ExecutionSample").withPeriod(Duration.ofMillis(10)).withStackTrace();
                recording.start();
                repeatedSweep = profileTrial("До · 64 обхода каталога", "repeated-sweep", expected, () -> {
                    int[] minimums = new int[64];
                    for (int sector = 0; sector < minimums.length; sector++) {
                        minimums[sector] = minPriceForSector(sector, sectors, prices);
                    }
                    return minimums;
                });
                singlePass = profileTrial("После · один обход каталога", "single-pass", expected,
                    () -> minPricesInOnePass(sectors, prices));
                recording.stop();
                recording.dump(file);
            }
            int events = 0, samples = 0, inScan = 0;
            try (var stream = new RecordingFile(file)) {
                while (stream.hasMoreEvents()) {
                    var event = stream.readEvent();
                    String name = event.getEventType().getName();
                    if (name.equals("ticketflow.PriceSweep")) events++;
                    if (name.equals("jdk.ExecutionSample")) {
                        samples++;
                        if (event.getStackTrace() != null && event.getStackTrace().getFrames().stream()
                            .anyMatch(LoadExperiments::priceScanFrame)) inScan++;
                    }
                }
            }
            Files.move(file, LATEST, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            return new Result("profile", List.of(repeatedSweep, singlePass), List.of(
                "Один расчёт выдаёт 64 минимума. В первом варианте minPriceForSector проходит 131 072 места для каждого сектора: 8 388 608 просмотров позиций. Во втором один обход обновляет сразу все минимумы: 131 072 просмотра.",
                "В записи JFR событий ticketflow.PriceSweep: " + events + ". Сэмплов jdk.ExecutionSample: " + samples + ". Стеков с minPriceForSector: " + inScan + ".",
                "Обе стратегии используют одни и те же цены. В каждом из 36 замеров результат проверен по всем 64 секторам. В JFR поле strategy различает repeated-sweep и single-pass.",
                "Порядок фиксирован: сначала 64 обхода, затем один. Короткая серия из 36 замеров чувствительна к разогреву JVM, сборке мусора и загрузке машины. Сравни p95 в нескольких запусках. Сэмплы JFR — отдельные снимки стеков."
            ), true);
        } finally {
            Files.deleteIfExists(file);
        }
    }

    private static Trial profileTrial(String title, String strategy, int[] expected, Supplier<int[]> calculate) {
        return requests(title, 36, () -> {
            var event = new PriceSweep();
            event.strategy = strategy;
            event.begin();
            int[] minimums = calculate.get();
            event.end();
            event.matched = Arrays.equals(expected, minimums);
            event.commit();
            if (!event.matched) throw new IllegalStateException("Различаются минимальные цены по секторам");
            return true;
        });
    }

    private static int[] minPricesInOnePass(int[] sectors, int[] prices) {
        int[] minimums = new int[64];
        Arrays.fill(minimums, Integer.MAX_VALUE);
        for (int i = 0; i < prices.length; i++) {
            int sector = sectors[i];
            minimums[sector] = Math.min(minimums[sector], prices[i]);
        }
        return minimums;
    }

    private static boolean priceScanFrame(RecordedFrame frame) {
        return frame.getMethod().getName().equals("minPriceForSector")
            && frame.getMethod().getType().getName().equals(LoadExperiments.class.getName());
    }

    private static int minPriceForSector(int requested, int[] sectors, int[] prices) {
        int min = Integer.MAX_VALUE;
        for (int i = 0; i < sectors.length; i++) {
            if (sectors[i] == requested) min = Math.min(min, prices[i]);
        }
        return min;
    }
}
