"""Carry a W3C trace across a real Kafka record and isolate each learner's result."""
from contextlib import closing
import json
import os
import sqlite3
from uuid import uuid4

from confluent_kafka import Consumer, KafkaError, KafkaException, Producer, TopicPartition
from confluent_kafka.admin import AdminClient, NewTopic
from opentelemetry.context import Context
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.trace import SpanKind, format_span_id, format_trace_id
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator


TOPIC = "ticketflow.sre.trace.v1"


class EventLabUnavailable(RuntimeError):
    pass


def ensure_topic(settings):
    admin = AdminClient(settings)
    topic = NewTopic(TOPIC, num_partitions=1, replication_factor=1,
                     config={"retention.ms": "3600000", "segment.ms": "600000"})
    try:
        admin.create_topics([topic], request_timeout=5)[TOPIC].result(timeout=6)
    except KafkaException as error:
        if error.args[0].code() != KafkaError.TOPIC_ALREADY_EXISTS:
            raise


def publish(settings, event, carrier):
    producer = Producer({**settings, "message.timeout.ms": 4500, "acks": "all"})
    reports = []
    producer.produce(TOPIC, key=event["booking"], value=json.dumps(event), headers=carrier,
                     on_delivery=lambda error, record: reports.append((error, record)))
    if producer.flush(5) or not reports or reports[0][0] is not None:
        raise EventLabUnavailable("Брокер не подтвердил отправку. Повтори опыт после проверки Kafka.")
    return reports[0][1].offset()


def receive(settings, offset, booking):
    consumer = Consumer({**settings, "group.id": "ticketflow.sre.trace.inspect", "enable.auto.commit": False,
                         "enable.auto.offset.store": False, "auto.offset.reset": "error"})
    try:
        consumer.assign([TopicPartition(TOPIC, 0, offset)])
        records = consumer.consume(1, timeout=5)
        if not records or records[0].error():
            raise EventLabUnavailable("Запись пока недоступна для чтения. Повтори опыт.")
        record = records[0]
        if record.offset() != offset or record.key() != booking.encode():
            raise EventLabUnavailable("Адрес или ключ полученной записи отличается от подтверждения Kafka.")
        headers = {name: value.decode("ascii") for name, value in record.headers() or []
                   if name == "traceparent" and value is not None}
        return json.loads(record.value()), headers
    finally:
        consumer.close()


def run_event(mode):
    settings = {"bootstrap.servers": os.environ.get("SRE_KAFKA", "sales-broker:9092")}
    provider = TracerProvider(shutdown_on_exit=False)
    exporter = InMemorySpanExporter()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    tracer = provider.get_tracer("ticketflow.sre")
    propagation = TraceContextTextMapPropagator()
    booking = uuid4().hex
    try:
        with tracer.start_as_current_span("POST /api/event", kind=SpanKind.SERVER):
            ensure_topic(settings)
            with tracer.start_as_current_span("send reservation", kind=SpanKind.PRODUCER):
                carrier = {}
                if mode == "linked":
                    propagation.inject(carrier)
                offset = publish(settings, {"booking": booking}, carrier)

            # The consumer starts with only the context delivered in the Kafka record.
            event, delivered = receive(settings, offset, booking)
            parent = propagation.extract(delivered, context=Context())
            with tracer.start_as_current_span("process reservation", context=parent, kind=SpanKind.CONSUMER):
                with closing(sqlite3.connect(":memory:")) as conn:
                    conn.execute("CREATE TABLE reservations (booking TEXT PRIMARY KEY)")
                    with tracer.start_as_current_span("INSERT reservations", kind=SpanKind.CLIENT), conn:
                        conn.execute("INSERT INTO reservations VALUES (?)", (event["booking"],))
                    count = conn.execute("SELECT count(*) FROM reservations WHERE booking = ?", (booking,)).fetchone()[0]
        spans = [{
            "name": span.name, "kind": span.kind.name,
            "traceId": format_trace_id(span.context.trace_id),
            "spanId": format_span_id(span.context.span_id),
            "parentId": format_span_id(span.parent.span_id) if span.parent else None,
        } for span in sorted(exporter.get_finished_spans(), key=lambda span: span.start_time)]
        return {"mode": mode, "header": delivered.get("traceparent"), "topic": TOPIC, "partition": 0,
                "offset": offset, "rows": count, "spans": spans}
    except (KafkaException, TimeoutError) as error:
        raise EventLabUnavailable("Стенд не получил ответ Kafka за отведённое время. Проверь состояние брокера и повтори опыт.") from error
    finally:
        provider.shutdown()
