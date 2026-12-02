package ticketflow;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@SpringBootApplication
@RestController
public class CashDesk {
    private final JdbcTemplate db;
    private final TransactionTemplate transaction;
    private final HttpClient bank = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    record Booking(String state, int deadline) {}
    record Reply(String state, String detail) {}

    CashDesk(JdbcTemplate db, TransactionTemplate transaction) {
        this.db = db;
        this.transaction = transaction;
    }
    public static void main(String[] args) { SpringApplication.run(CashDesk.class, args); }
    @GetMapping("/health")
    int health() { return db.queryForObject("select 1", Integer.class); }

    @PostMapping("/runs/{id}")
    void start(@PathVariable UUID id) {
        db.update("delete from sale where created_at < now() - interval '2 hours'");
        db.update("insert into sale(run_id) values (?) on conflict do nothing", id);
    }
    @DeleteMapping("/runs/{id}")
    void close(@PathVariable UUID id) { db.update("delete from sale where run_id=?", id); }

    private void lockSeat(UUID id) {
        if (db.queryForList("select run_id from sale where run_id=? for update", UUID.class, id).isEmpty())
            throw new ResponseStatusException(NOT_FOUND);
    }
    private Booking booking(UUID id, String key) {
        return db.query("select state,deadline from booking where run_id=? and hold_key=?",
            (rs, row) -> new Booking(rs.getString(1), rs.getInt(2)), id, key)
            .stream().findFirst().orElse(null);
    }
    private static ResponseEntity<Reply> result(int http, String state, String detail) {
        return ResponseEntity.status(http).body(new Reply(state, detail));
    }
    @PostMapping("/runs/{id}/hold/{key}")
    ResponseEntity<Reply> hold(@PathVariable UUID id, @PathVariable String key, @RequestParam(defaultValue="0") int at) {
        if (at < 0 || !("A".equals(key) || "B".equals(key))) throw new ResponseStatusException(BAD_REQUEST);
        return transaction.execute(tx -> {
            lockSeat(id);
            db.update("update booking set state='EXPIRED' where run_id=? and state='HELD' and deadline<=?", id, at);
            Booking earlier = booking(id, key);
            if (earlier != null) return result(200, earlier.state(), "Повтор с тем же ключом вернул предыдущую бронь.");
            if (db.queryForObject("select count(*) from booking where run_id=? and state<>'EXPIRED'", Integer.class, id) != 0)
                return result(409, "OCCUPIED", "Место уже принадлежит другой брони.");
            db.update("insert into booking(run_id,hold_key,state,deadline) values (?,?,'HELD',?)", id, key, at+60);
            return result(201, "HELD", "Место A7 закреплено за заказом до секунды " + (at+60) + " учебных часов.");
        });
    }
    @GetMapping("/runs/{id}")
    Map<String,Object> read(@PathVariable UUID id) {
        return db.queryForMap("""
            select b.state, b.hold_key as owner,
              (select hold_key from booking where run_id=b.run_id and state<>'EXPIRED') as "seatOwner",
              (select count(*) from ticket where run_id=b.run_id) as tickets
            from booking b where b.run_id=? and b.hold_key='A'
            """, id);
    }
    @PostMapping("/runs/{id}/pay")
    ResponseEntity<Reply> pay(@PathVariable UUID id, @RequestParam int at, @RequestParam String fault,
                              @RequestParam(defaultValue="A") String key) {
        if (!java.util.Set.of("normal","lost","offline").contains(fault) || at < 0 || !java.util.Set.of("A","B").contains(key))
            throw new ResponseStatusException(BAD_REQUEST);
        String state = transaction.execute(tx -> {
            lockSeat(id);
            Booking row = booking(id, key);
            if (row == null) throw new ResponseStatusException(NOT_FOUND);
            if (!row.state().equals("HELD")) return row.state();
            String next = at >= row.deadline() ? "EXPIRED" : "PAYING";
            db.update("update booking set state=? where run_id=? and hold_key=?", next, id, key);
            return next;
        });
        if ("PAID".equals(state)) return result(200, state, "Касса вернула уже выданный билет.");
        if (!"PAYING".equals(state)) return result(409, state, "Оплата недоступна для этой брони.");
        // PAYING keeps ownership while the outcome is uncertain. The bank owns the debit.
        UUID payment = key.equals("A") ? id : UUID.nameUUIDFromBytes((id + "/" + key).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        var request = HttpRequest.newBuilder(URI.create("http://cap-bank:8080/charges/" + payment))
            .timeout(Duration.ofSeconds(3)).header("X-Fixture", fault)
            .POST(HttpRequest.BodyPublishers.ofString("12500")).build();
        HttpResponse<String> response;
        try {
            response = bank.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return result(503, state, "Ожидание ответа прервано. Нужна сверка по ключу платежа.");
        } catch (java.io.IOException e) {
            return result(502, state, "Ответ провайдера не получен. Исход списания пока неизвестен кассе.");
        }
        if (response.statusCode() != 200)
            return result(503, state, "Провайдер временно не принимает платежи.");
        transaction.executeWithoutResult(tx -> {
            lockSeat(id);
            db.update("insert into ticket(run_id,hold_key,seat,receipt) values (?,?,'A7',?) on conflict (run_id) do nothing",
                      id, key, response.body());
            db.update("update booking set state='PAID' where run_id=? and hold_key=?", id, key);
        });
        return result(200, "PAID", "Чек подтверждён. Билет A7 сохранён в транзакции PostgreSQL.");
    }
}
