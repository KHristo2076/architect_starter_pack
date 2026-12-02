package lab;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.kafka.clients.admin.*;
import org.apache.kafka.clients.consumer.*;
import org.apache.kafka.clients.producer.*;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.errors.TopicExistsException;
import org.apache.kafka.common.serialization.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

final class SalesLog implements AutoCloseable {
    static final String TOPIC = "ticketflow.sales";
    static final String DLQ = "ticketflow.sales.quarantine";
    static final String GROUP = "ticketflow.accounting";
    private static final List<TopicPartition> PARTITIONS = IntStream.range(0,3)
        .mapToObj(i -> new TopicPartition(TOPIC,i)).toList();
    private static final TopicPartition QUARANTINE = new TopicPartition(DLQ,0);
    private final KafkaProducer<String,String> producer;
    private final KafkaConsumer<String,String> consumer;
    private final Ledger ledger;
    static final ObjectMapper JSON = new ObjectMapper();

    SalesLog(String brokers, Ledger ledger) throws Exception {
        this.ledger = ledger;
        try (Admin admin = Admin.create(Map.of("bootstrap.servers",brokers))) {
            for (NewTopic topic : List.of(new NewTopic(TOPIC,3,(short)1),new NewTopic(DLQ,1,(short)1))) {
                topic.configs(Map.of("cleanup.policy","delete","retention.ms","604800000","segment.ms","3600000"));
                try { admin.createTopics(List.of(topic)).all().get(20,TimeUnit.SECONDS); }
                catch (ExecutionException e) { if (!(e.getCause() instanceof TopicExistsException)) throw e; }
            }
        }
        producer = new KafkaProducer<>(Map.of("bootstrap.servers",brokers, "acks","all","enable.idempotence",true,
            "delivery.timeout.ms",10000,"request.timeout.ms",5000,"max.block.ms",5000),
            new StringSerializer(),new StringSerializer());
        consumer = new KafkaConsumer<>(Map.of("bootstrap.servers",brokers,"group.id",GROUP,"enable.auto.commit",false,
            "auto.offset.reset","none","max.poll.records",1,"default.api.timeout.ms",8000),
            new StringDeserializer(),new StringDeserializer());
    }

    record Result(String message, Object details) {}
    record Cursor(int partition, long start, long end, Long committed, long next, long lag) {}

    private List<Cursor> cursors() {
        var before = consumer.beginningOffsets(PARTITIONS);
        var after = consumer.endOffsets(PARTITIONS);
        var saved = consumer.committed(Set.copyOf(PARTITIONS));
        var result = new ArrayList<Cursor>();
        for (var p : PARTITIONS) {
            var marker = saved.get(p);
            long start = before.get(p), end = after.get(p);
            long next = marker == null ? start : marker.offset();
            result.add(new Cursor(p.partition(), start, end, marker == null ? null : marker.offset(), next, end-next));
        }
        return result;
    }

    Map<String,Object> state() throws Exception {
        return Map.of("ledger",ledger.totals(),"partitions",cursors(),"dlqEnd",consumer.endOffsets(List.of(QUARANTINE)).get(QUARANTINE));
    }

    Result sale(String order, boolean futureVersion) throws Exception {
        var event = new Ledger.Sale(UUID.randomUUID().toString(),order,12500,futureVersion ? 9 : 1);
        ledger.sell(event);
        return new Result("Продажа и строка outbox сохранены одной транзакцией.",event);
    }

    Result publish(boolean stopAfterAck) throws Exception {
        var event = ledger.firstPending();
        if (event == null) return new Result("Outbox пуст. Создай продажу.",Map.of());
        var record = new ProducerRecord<>(TOPIC,event.orderId(),JSON.writeValueAsString(event));
        var ack = producer.send(record).get(12,TimeUnit.SECONDS);
        if (!stopAfterAck) ledger.markSent(event.eventId());
        return new Result(stopAfterAck ? "Брокер подтвердил запись. Шаг остановлен до отметки sent; событие осталось в outbox." :
            "Брокер подтвердил запись, relay отметил событие отправленным.",
            Map.of("eventId",event.eventId(),"key",event.orderId(),"partition",ack.partition(),"offset",ack.offset()));
    }

    private ConsumerRecord<String,String> readAt(TopicPartition p, long offset) {
        consumer.assign(List.of(p));
        consumer.seek(p,offset);
        long limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(4);
        do {
            var batch = consumer.poll(Duration.ofMillis(200));
            if (!batch.isEmpty()) return batch.iterator().next();
        } while (System.nanoTime() < limit);
        throw new IllegalStateException("Запись пока недоступна. Обнови позиции и повтори чтение.");
    }

    Result process(int partition, boolean stopAfterDb, boolean quarantine) throws Exception {
        var p = PARTITIONS.get(partition);
        var cursor = cursors().get(partition);
        if (cursor.next() < cursor.start()) return new Result("Checkpoint старше доступной истории. Свойство retention уже удалило префикс.",cursor);
        if (cursor.next() >= cursor.end()) return new Result("Партиция дочитана. Опубликуй запись или выбери другую партицию.",cursor);
        var record = readAt(p,cursor.next());
        var event = JSON.readValue(record.value(),Ledger.Sale.class);
        var details = new LinkedHashMap<String,Object>();
        details.put("partition",partition);
        details.put("offset",record.offset());
        details.put("eventId",event.eventId());
        String message;
        if (event.schemaVersion() != 1) {
            details.put("reason","UNSUPPORTED_VERSION");
            if (!quarantine) return new Result("Неизвестная версия. Начисление и checkpoint остаются на прежних значениях.",details);
            details.put("sourceTopic",TOPIC);
            details.put("payload",record.value());
            var ack = producer.send(new ProducerRecord<>(DLQ,record.key(),JSON.writeValueAsString(details))).get(12,TimeUnit.SECONDS);
            details.put("quarantineOffset",ack.offset());
            message = "Копия подтверждена в карантине. Исходная позиция сохранена.";
        } else {
            if (quarantine) return new Result("У записи поддерживаемая версия. Используй обычную обработку.",details);
            boolean added = ledger.credit(event);
            details.put("creditedMinor",added ? event.amountMinor() : 0L);
            message = added ? "Событие обработано, выручка начислена." : "Ранее обработанный eventId. Новое начисление — 0.";
            if (stopAfterDb) return new Result(message + " Шаг остановлен после COMMIT в БД, до commitSync.",details);
        }
        long next = record.offset()+1;
        consumer.commitSync(Map.of(p,new OffsetAndMetadata(next)));
        details.put("committedNext",next);
        return new Result(message,details);
    }

    Result inspect(int partition, long offset, boolean dlq) throws Exception {
        var p = dlq ? QUARANTINE : PARTITIONS.get(partition);
        long start = consumer.beginningOffsets(List.of(p)).get(p);
        long end = consumer.endOffsets(List.of(p)).get(p);
        if (offset < start || offset >= end) return new Result("Этого offset нет в доступном диапазоне [start, end).",Map.of("start",start,"end",end));
        var record = readAt(p,offset);
        return new Result("Прочитано по адресу. Checkpoint группы сохраняется только при обработке.",Map.of(
            "topic",p.topic(),"partition",p.partition(),"offset",record.offset(),"key",record.key(),"body",JSON.readTree(record.value())));
    }

    Result recover(int partition) {
        var cursor = cursors().get(partition);
        if (cursor.next() >= cursor.start()) return new Result("Позиция группы доступна. Перенос не требуется.",cursor);
        var p = PARTITIONS.get(partition);
        consumer.assign(List.of(p));
        consumer.commitSync(Map.of(p,new OffsetAndMetadata(cursor.start())));
        return new Result("Ручное восстановление с первой доступной записи. Пропущенный префикс требует отдельной сверки.",cursor);
    }

    public void close() {
        consumer.close(Duration.ofSeconds(2));
        producer.close(Duration.ofSeconds(2));
    }
}
