package lab;

import io.camunda.zeebe.client.ZeebeClient;
import io.camunda.zeebe.client.api.response.ActivatedJob;
import io.camunda.zeebe.process.test.api.ZeebeTestEngine;
import io.camunda.zeebe.process.test.engine.EngineFactory;
import io.camunda.zeebe.protocol.record.intent.ProcessInstanceIntent;
import io.camunda.zeebe.protocol.record.value.ProcessInstanceRecordValue;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class BookingRun {
    enum Scenario {
        PAID("paid"), WRONG_AMOUNT("wrong-amount"), TIMEOUT("timeout"),
        WRONG_ORDER("wrong-order"), REDELIVERY("redelivery"), DUPLICATE("duplicate");

        final String id;
        Scenario(String id) { this.id = id; }
        static Scenario parse(String id) {
            for (var scenario : values()) if (scenario.id.equals(id)) return scenario;
            throw new IllegalArgumentException("Выбери один из сценариев лаборатории.");
        }
    }

    record Step(String elementId, String title, String detail) {}
    record Result(String instanceKey, int version, List<Step> steps, int tickets, int refunds,
                  int released, int attempts, String end) {}

    private static final String ORDER = "BR-17";
    private static final int PRICE = 12500;
    private static final Duration LEASE = Duration.ofSeconds(30);
    private final ZeebeTestEngine engine;
    private final ZeebeClient client;
    private final List<Step> steps = new ArrayList<>();
    // Models the ticket store owned by the external service. It survives both activations in a run.
    private final Set<String> tickets = new HashSet<>();
    private int refunds, released, attempts;
    private long instanceKey;

    static Result execute(Scenario scenario) throws Exception {
        var engine = EngineFactory.create();
        try {
            engine.start();
            try (var client = engine.createClient()) {
                return new BookingRun(engine, client).run(scenario);
            }
        } finally {
            engine.stop();
        }
    }

    private BookingRun(ZeebeTestEngine engine, ZeebeClient client) {
        this.engine = engine;
        this.client = client;
    }

    private Result run(Scenario scenario) throws Exception {
        client.newDeployResourceCommand().addResourceFromClasspath("booking.bpmn").send().join();
        var instance = client.newCreateInstanceCommand().bpmnProcessId("ticket-booking").latestVersion()
            .variables(Map.of("orderId", ORDER, "priceMinor", PRICE)).send().join();
        instanceKey = instance.getProcessInstanceKey();
        idle();
        step("start", "Бронь создана", "Заказ BR-17, цена 125 ₽. Camunda запустила экземпляр модели.");
        requireEvent("awaitPayment", ProcessInstanceIntent.ELEMENT_ACTIVATED);
        step("awaitPayment", "Открыто ожидание", "Подписка ждёт PaymentConfirmed с ключом BR-17. Вместе с ожиданием запустился таймер брони.");
        String end;
        if (scenario == Scenario.WRONG_ORDER) {
            pay("BR-71", PRICE);
            requireWaiting();
            step("awaitPayment", "Подтверждён другой заказ", "Пришёл ключ BR-71 с TTL = 0. Ожидание BR-17 по-прежнему активно.");
            end = "awaitPayment";
        } else if (scenario == Scenario.TIMEOUT) {
            engine.increaseTime(Duration.ofMinutes(11));
            var job = activate("release-seat");
            requireEvent("awaitPayment", ProcessInstanceIntent.ELEMENT_TERMINATED);
            step("paymentTimeout", "Время вышло", "Часы стенда переведены на 11 минут. Таймер прервал задачу ожидания.");
            released++;
            step("releaseSeat", "Место освобождено", "Работник получил задание release-seat и вернул место в продажу.");
            complete(job);
            end = "expired";
            requireEvent(end, ProcessInstanceIntent.ELEMENT_COMPLETED);
            pay(ORDER, PRICE);
            step(end, "Оплата пришла после завершения", "Подписка уже закрыта. Команда публикации принята, билет не выдан. Платёж нужно сверить отдельно.");
        } else {
            int amount = scenario == Scenario.WRONG_AMOUNT ? 10000 : PRICE;
            pay(ORDER, amount);
            requireEvent("awaitPayment", ProcessInstanceIntent.ELEMENT_COMPLETED);
            step("checkAmount", "Сверяем сумму", "По BR-17 поступило " + amount / 100 + " ₽. Шлюз вычисляет paidMinor = priceMinor.");
            if (scenario == Scenario.WRONG_AMOUNT) {
                var job = activate("refund-payment");
                refunds++;
                step("refundPayment", "Оформлен учебный возврат", "По умолчанию шлюз направил процесс на возврат полученных 100 ₽.");
                complete(job);
                end = "refunded";
            } else {
                var job = activate("issue-ticket");
                issue(job);
                if (scenario == Scenario.REDELIVERY) {
                    step("issueTicket", "Подтверждение потеряно", "Билет уже есть. Первый работник остановился до Complete. Переводим часы за срок аренды задания.");
                    engine.increaseTime(LEASE.plusSeconds(5));
                    var retry = activate("issue-ticket");
                    if (retry.getKey() != job.getKey()) throw new IllegalStateException("Expected redelivery of same job");
                    issue(retry);
                    job = retry;
                }
                complete(job);
                end = "issued";
            }
            requireEvent(end, ProcessInstanceIntent.ELEMENT_COMPLETED);
            step(end, "Процесс завершён", "Работник подтвердил задание. Движок записал завершение узла " + end + ".");
            if (scenario == Scenario.DUPLICATE) {
                pay(ORDER, PRICE);
                step(end, "Второе подтверждение", "Повторно опубликован PaymentConfirmed с TTL = 0. Подписка этой завершённой брони уже закрыта.");
            }
        }
        if (!end.equals("awaitPayment")) requireEvent("ticket-booking", ProcessInstanceIntent.ELEMENT_COMPLETED);
        return new Result(Long.toString(instanceKey), instance.getVersion(), List.copyOf(steps), tickets.size(),
            refunds, released, attempts, end);
    }

    private void pay(String order, int amount) throws Exception {
        client.newPublishMessageCommand().messageName("PaymentConfirmed").correlationKey(order)
            .timeToLive(Duration.ZERO).variables(Map.of("paidMinor", amount)).send().join();
        idle();
    }

    private ActivatedJob activate(String type) throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(7).toNanos();
        do {
            var jobs = client.newActivateJobsCommand().jobType(type).maxJobsToActivate(1)
                .workerName("cashier-" + (attempts + 1)).timeout(LEASE).requestTimeout(Duration.ZERO)
                .send().join().getJobs();
            if (!jobs.isEmpty()) {
                attempts++;
                return jobs.getFirst();
            }
            Thread.sleep(80);
        } while (System.nanoTime() < deadline);
        throw new IllegalStateException("Job unavailable: " + type);
    }

    private void issue(ActivatedJob job) {
        String key = "issue:" + job.getVariablesAsMap().get("orderId");
        boolean created = tickets.add(key);
        step("issueTicket", created ? "Выдан один билет" : "Найден уже выданный билет",
            "Активация " + attempts + ", jobKey " + job.getKey() + ". Ключ операции " + key +
            ". Билетов в учебном реестре: " + tickets.size() + ".");
    }

    private void complete(ActivatedJob job) throws Exception {
        client.newCompleteCommand(job.getKey()).send().join();
        idle();
    }
    private void idle() throws Exception { engine.waitForIdleState(Duration.ofSeconds(6)); }
    private void step(String node, String title, String detail) { steps.add(new Step(node, title, detail)); }

    private boolean seen(String node, ProcessInstanceIntent intent) {
        for (var record : engine.getRecordStreamSource().getRecords()) {
            if (record.getIntent() == intent && record.getValue() instanceof ProcessInstanceRecordValue value &&
                value.getProcessInstanceKey() == instanceKey && value.getElementId().equals(node)) return true;
        }
        return false;
    }

    private void requireEvent(String node, ProcessInstanceIntent intent) {
        if (!seen(node, intent)) throw new IllegalStateException("Missing engine record: " + node + " " + intent);
    }

    private void requireWaiting() {
        if (seen("awaitPayment", ProcessInstanceIntent.ELEMENT_COMPLETED) ||
            seen("awaitPayment", ProcessInstanceIntent.ELEMENT_TERMINATED)) {
            throw new IllegalStateException("Unexpected end of payment subscription");
        }
    }
}
