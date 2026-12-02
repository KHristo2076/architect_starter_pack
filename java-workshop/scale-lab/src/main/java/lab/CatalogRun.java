package lab;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

final class CatalogRun {
    enum Scenario {
        CACHE, STALE, REPLICA, PRUNING;

        static Scenario parse(String text) {
            return valueOf(text.toUpperCase(Locale.ROOT));
        }
    }

    record Step(String title, String detail, String primary, String standby, String cache, String source) {}
    record Metrics(int reads, int hits, int attempts, int sold) {}
    record Result(String scenario, List<Step> steps, Metrics metrics, String plan) {}
    private record Card(int stock, long version) {
        String label() { return "Мест: " + stock + " · версия " + version; }
    }

    // All scenarios use a single event, so the cache needs one slot for its card.
    private static final String ROW = " FROM catalog WHERE event_id = 'concert-17'";
    private static final String RESET = "UPDATE catalog SET stock = 1, version = version + 1 WHERE event_id = 'concert-17'";
    private static final String BUY = "UPDATE catalog SET stock = stock - 1, version = version + 1 " +
        "WHERE event_id = 'concert-17' AND stock > 0";
    private static final long TTL = Duration.ofSeconds(60).toNanos();
    private final Connection primary, standby;
    private final List<Step> steps = new ArrayList<>();
    private Card cached;
    private long expiresAt;
    private int reads, hits, attempts, sold;
    private String plan;

    private CatalogRun(Connection primary, Connection standby) {
        this.primary = primary;
        this.standby = standby;
    }

    static Result execute(Scenario scenario) throws Exception {
        try (var primary = connect("scale-primary"); var standby = connect("scale-standby")) {
            // The lock also serializes two app containers connected to the same teaching database.
            if (!scalar(primary, "SELECT pg_try_advisory_lock(740125)").equals("t"))
                throw new SQLException("An experiment is already running");
            return new CatalogRun(primary, standby).run(scenario);
        }
    }

    private static Connection connect(String host) throws SQLException {
        String url = "jdbc:postgresql://" + host + ":5432/scale?connectTimeout=3&socketTimeout=6";
        return DriverManager.getConnection(url, System.getenv().getOrDefault("DB_USER", "scale_app"),
            System.getenv().getOrDefault("DB_PASSWORD", "local_scale_demo"));
    }

    private Result run(Scenario scenario) throws Exception {
        // Recover a pause left by an interrupted run before starting a new one.
        resume();
        if (scenario == Scenario.PRUNING) {
            partitionPlans();
        } else {
            try (var statement = primary.createStatement()) {
                if (statement.executeUpdate(RESET) != 1) throw new SQLException("Missing concert-17");
            }
            catchUp();
            recordStep("Открываем кассу", "У концерта одно свободное место за 125 ₽. Оба сервера видят исходную версию.", "none");
            switch (scenario) {
                case CACHE -> { for (int i = 0; i < 5; i++) readCatalog(); }
                case STALE -> {
                    readCatalog();
                    buy();
                    readCatalog();
                    buy();
                    cached = null;
                    recordStep("Удаляем старую карточку", "После инвалидации следующее открытие загрузит остаток с primary.", "cache");
                    readCatalog();
                }
                case REPLICA -> replicaExperiment();
                default -> throw new AssertionError(scenario);
            }
        }
        return new Result(scenario.name().toLowerCase(Locale.ROOT), List.copyOf(steps),
            new Metrics(reads, hits, attempts, sold), plan);
    }

    private static String scalar(Connection connection, String sql) throws SQLException {
        try (var stmt = connection.createStatement(); var rs = stmt.executeQuery(sql)) {
            if (!rs.next()) throw new SQLException("Expected one result");
            return rs.getString(1);
        }
    }

    private static Card card(Connection connection) throws SQLException {
        try (var stmt = connection.createStatement(); var rs = stmt.executeQuery("SELECT stock, version" + ROW)) {
            if (!rs.next()) throw new SQLException("Missing concert-17");
            return new Card(rs.getInt(1), rs.getLong(2));
        }
    }

    private void readCatalog() throws SQLException {
        reads++;
        if (cached != null && System.nanoTime() - expiresAt < 0) {
            hits++;
            recordStep("Чтение " + reads + " · попадание", "Покупатель увидел карточку из памяти: " + cached.label() + ".", "cache");
        } else {
            cached = card(primary);
            expiresAt = System.nanoTime() + TTL;
            recordStep("Чтение " + reads + " · промах", "Касса прочитала карточку concert-17 с primary и положила её в кэш на 60 секунд.", "primary");
        }
    }

    private long buy() throws SQLException {
        attempts++;
        try (var stmt = primary.createStatement(); var rows = stmt.executeQuery(BUY + " RETURNING version")) {
            if (rows.next()) {
                long version = rows.getLong(1);
                sold++;
                recordStep("Последнее место продано", "Primary проверил stock > 0 и уменьшил остаток в одном UPDATE. Покупатель получил версию " + version + " вместе с подтверждением.", "primary");
                return version;
            }
        }
        recordStep("Вторая покупка отклонена", "Условие stock > 0 уже ложно. Обновлено 0 строк, касса вернула отказ.", "primary");
        return 0;
    }

    private void readOwnPurchase(long requiredVersion) throws SQLException {
        reads++;
        Card replica = card(standby);
        if (replica.version() >= requiredVersion) {
            recordStep("Реплика догнала запись", "Версия на standby достигла требуемой версии " + requiredVersion +
                ". Ответ покупателю: " + replica.label() + ".", "standby");
        } else {
            Card fresh = card(primary);
            recordStep("Покупатель проверяет свой результат", "У покупателя версия " + requiredVersion +
                ", на реплике пока " + replica.version() + ". Касса читает с primary: " + fresh.label() + ".", "primary");
        }
    }

    private void recordStep(String title, String detail, String source) throws SQLException {
        // These diagnostic reads make the three snapshots visible; metrics count only customer operations.
        steps.add(new Step(title, detail, card(primary).label(), card(standby).label(),
            cached == null ? "Пусто" : cached.label(), source));
    }

    private void replicaExperiment() throws Exception {
        long requiredVersion;
        try {
            scalar(standby, "SELECT pg_wal_replay_pause()");
            // Wake an idle standby so the requested pause becomes effective before the sale.
            try (var stmt = primary.createStatement()) {
                stmt.executeUpdate("UPDATE catalog SET stock = stock WHERE event_id = 'concert-17'");
            }
            waitFor("SELECT pg_get_wal_replay_pause_state() = 'paused'");
            recordStep("Реплика на паузе", "PostgreSQL остановил применение WAL. Соединение с primary остаётся открытым.", "standby");
            requiredVersion = buy();
            String required = scalar(primary, "SELECT pg_current_wal_flush_lsn()");
            String replay = scalar(standby, "SELECT pg_last_wal_replay_lsn()");
            reads++;
            recordStep("Каталог читает с реплики", "Standby ещё показывает место. Применённая позиция WAL " + replay +
                ", позиция на primary после покупки " + required + ".", "standby");
            readOwnPurchase(requiredVersion);
        } finally {
            resume();
        }
        catchUp();
        readOwnPurchase(requiredVersion);
    }

    private void resume() throws SQLException {
        scalar(standby, "SELECT pg_wal_replay_resume()");
    }

    private void catchUp() throws Exception {
        String marker = scalar(primary, "SELECT pg_current_wal_flush_lsn()");
        // marker comes directly from PostgreSQL and contains only the textual form of a pg_lsn.
        if (!marker.matches("[0-9A-F]+/[0-9A-F]+")) throw new SQLException("Invalid WAL position");
        waitFor("SELECT pg_last_wal_replay_lsn() >= '" + marker + "'::pg_lsn");
    }

    private void waitFor(String condition) throws Exception {
        long start = System.nanoTime();
        while (!"t".equals(scalar(standby, condition))) {
            if (System.nanoTime() - start > Duration.ofSeconds(8).toNanos())
                throw new SQLException("Timed out waiting for standby: " + condition);
            Thread.sleep(40);
        }
    }

    private void partitionPlans() throws SQLException {
        String all = "SELECT sum(qty) FROM sales_history";
        String february = all + " WHERE sold_on >= DATE '2025-02-01' AND sold_on < DATE '2025-03-01'";
        String allPlan = explain(all);
        String monthPlan = explain(february);
        steps.add(new Step("История целиком", "Отчёт суммирует продажи за весь период. Найди три имени sales_2025 в полном плане.",
            "Отчёт за все месяцы", null, null, "primary"));
        steps.add(new Step("Только февраль", "Условие по ключу секционирования оставляет в плане только sales_2025_02. Оба запроса исполнил один PostgreSQL.",
            "Отчёт за февраль", null, null, "primary"));
        plan = all + "\n" + allPlan + "\n" + february + "\n" + monthPlan;
    }

    private String explain(String sql) throws SQLException {
        var output = new StringBuilder();
        try (var stmt = primary.createStatement(); var rs = stmt.executeQuery("EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) " + sql)) {
            while (rs.next()) output.append(rs.getString(1)).append('\n');
        }
        return output.toString();
    }
}
