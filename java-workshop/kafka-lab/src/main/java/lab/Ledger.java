package lab;

import java.sql.*;
import java.util.*;

final class Ledger {
    record Sale(String eventId, String orderId, long amountMinor, int schemaVersion) {}
    private final String url;

    Ledger(String path) throws SQLException {
        url = "jdbc:sqlite:" + path;
        try (var db = open(); var sql = db.createStatement()) {
            sql.execute("PRAGMA journal_mode=WAL");
            sql.execute("CREATE TABLE IF NOT EXISTS sale(event_id TEXT PRIMARY KEY, order_id TEXT NOT NULL, amount_minor INTEGER NOT NULL, version INTEGER NOT NULL)");
            sql.execute("CREATE TABLE IF NOT EXISTS outbox(event_id TEXT PRIMARY KEY REFERENCES sale(event_id), sent INTEGER NOT NULL DEFAULT 0)");
            sql.execute("CREATE TABLE IF NOT EXISTS processed(event_id TEXT PRIMARY KEY)");
            sql.execute("CREATE TABLE IF NOT EXISTS revenue(order_id TEXT PRIMARY KEY, total INTEGER NOT NULL)");
        }
    }

    private Connection open() throws SQLException {
        Connection db = DriverManager.getConnection(url);
        try (var sql = db.createStatement()) { sql.execute("PRAGMA foreign_keys=ON"); }
        return db;
    }

    private static int update(Connection db, String sql, Object... args) throws SQLException {
        try (var statement = db.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) statement.setObject(i+1, args[i]);
            return statement.executeUpdate();
        }
    }

    void sell(Sale sale) throws SQLException {
        try (var db = open()) {
            db.setAutoCommit(false);
            update(db, "INSERT INTO sale VALUES(?,?,?,?)",sale.eventId(),sale.orderId(),sale.amountMinor(),sale.schemaVersion());
            update(db, "INSERT INTO outbox(event_id) VALUES(?)",sale.eventId());
            db.commit();
        }
    }

    Sale firstPending() throws SQLException {
        String sql = "SELECT s.* FROM outbox o JOIN sale s USING(event_id) WHERE o.sent=0 ORDER BY o.rowid LIMIT 1";
        try (var db = open(); var query = db.createStatement(); var row = query.executeQuery(sql)) {
            if (!row.next()) return null;
            return new Sale(row.getString("event_id"),row.getString("order_id"),row.getLong("amount_minor"),row.getInt("version"));
        }
    }

    void markSent(String id) throws SQLException {
        try (var db = open()) { update(db,"UPDATE outbox SET sent=1 WHERE event_id=?",id); }
    }

    boolean credit(Sale sale) throws SQLException {
        try (var db = open()) {
            db.setAutoCommit(false);
            int added = update(db, "INSERT INTO processed VALUES(?) ON CONFLICT(event_id) DO NOTHING",sale.eventId());
            if (added == 1) {
                update(db,"INSERT INTO revenue VALUES(?,?) ON CONFLICT(order_id) DO UPDATE SET total=total+excluded.total",
                    sale.orderId(),sale.amountMinor());
            }
            db.commit();
            return added == 1;
        }
    }

    Map<String,Long> totals() throws SQLException {
        String sql = "SELECT (SELECT count(*) FROM sale), (SELECT count(*) FROM outbox WHERE sent=0), " +
                     "(SELECT count(*) FROM processed), (SELECT coalesce(sum(total),0) FROM revenue)";
        try (var db = open(); var query = db.createStatement(); var row = query.executeQuery(sql)) {
            row.next();
            return Map.of("sales",row.getLong(1),"pending",row.getLong(2),"processed",row.getLong(3),"total",row.getLong(4));
        }
    }
}
