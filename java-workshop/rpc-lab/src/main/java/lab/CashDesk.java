package lab;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.*;
import io.grpc.*;
import io.grpc.protobuf.ProtoUtils;
import io.grpc.stub.ClientCalls;
import io.grpc.stub.MetadataUtils;
import lab.contract.*;
import lab.legacy.LegacyQuote;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;

public final class CashDesk {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final ManagedChannel channel;

    CashDesk(String target) {
        // В учебной сети Docker. Реальные внешние каналы используют TLS.
        channel = ManagedChannelBuilder.forTarget(target).usePlaintext().disableRetry().build();
    }

    private void serve(HttpExchange exchange) throws IOException {
        try (exchange) {
            String path = exchange.getRequestURI().getPath();
            if (path.equals("/experiment") && exchange.getRequestMethod().equals("POST")) {
                String query = exchange.getRequestURI().getRawQuery();
                Map<String,String> params = new HashMap<>();
                if (query != null) for (String pair : query.split("&")) {
                    String[] parts = pair.split("=", 2);
                    if (parts.length == 2) params.put(parts[0], URLDecoder.decode(parts[1], StandardCharsets.UTF_8));
                }
                int delay, deadline;
                String mode = params.getOrDefault("mode", "quote");
                try {
                    delay = Integer.parseInt(params.getOrDefault("delay", "0"));
                    deadline = Integer.parseInt(params.getOrDefault("deadline", "1800"));
                    if (delay < 0 || delay > 1000 || deadline < 20 || deadline > 5000 ||
                        !Set.of("quote","legacy","stream","retry").contains(mode)) throw new IllegalArgumentException();
                } catch (IllegalArgumentException invalid) {
                    exchange.sendResponseHeaders(400, -1);
                    return;
                }
                exchange.getResponseHeaders().set("Content-Type","application/x-ndjson; charset=utf-8");
                exchange.getResponseHeaders().set("Cache-Control","no-store");
                exchange.sendResponseHeaders(200, 0);
                experiment(exchange.getResponseBody(), mode, params.getOrDefault("seat", "A1"), delay, deadline);
                return;
            }
            if (!exchange.getRequestMethod().equals("GET")) {
                exchange.sendResponseHeaders(405, -1);
                return;
            }
            if (path.startsWith("/quotes/")) {
                restQuote(exchange,path.substring("/quotes/".length()));
                return;
            }
            String file = switch (path) {
                case "/" -> "index.html";
                case "/ui.js" -> "ui.js";
                case "/lab.css" -> "lab.css";
                default -> null;
            };
            if (file == null) { exchange.sendResponseHeaders(404, -1); return; }
            try (var resource = CashDesk.class.getResourceAsStream("/ui/" + file)) {
                byte[] bytes = resource.readAllBytes();
                String mime = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
                exchange.getResponseHeaders().set("Content-Type",mime + "; charset=utf-8");
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes);
            }
        }
    }

    private void restQuote(HttpExchange exchange, String seat) throws IOException {
        int status = 200;
        Object result;
        try {
            var quote = PricingGrpc.newBlockingStub(channel).withDeadlineAfter(2, TimeUnit.SECONDS)
                .getQuote(QuoteRequest.newBuilder().setSeat(seat).build());
            result = Map.of("seat",quote.getSeat(),"amount_minor",quote.getAmountMinor(),"currency",quote.getCurrency());
        } catch (StatusRuntimeException failure) {
            var code = failure.getStatus().getCode();
            status = switch (code) {
                case NOT_FOUND -> 404;
                case DEADLINE_EXCEEDED -> 504;
                case UNAVAILABLE -> 503;
                default -> 502;
            };
            result = Map.of("code",code.name());
        }
        byte[] body = JSON.writeValueAsBytes(result);
        exchange.getResponseHeaders().set("Content-Type","application/json; charset=utf-8");
        exchange.getResponseHeaders().set("Cache-Control","no-store");
        exchange.sendResponseHeaders(status,body.length);
        exchange.getResponseBody().write(body);
    }

    private record Trace(OutputStream out, long start) {
        void log(String stage, Object value) throws IOException {
            byte[] line = JSON.writeValueAsBytes(Map.of("ms", TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-start),
                                                      "stage",stage,"value",value));
            out.write(line);
            out.write('\n');
            out.flush();
        }
    }

    private void experiment(OutputStream out, String mode, String seat, int delay, int deadlineMs) throws IOException {
        Trace trace = new Trace(out, System.nanoTime());
        String id = UUID.randomUUID().toString();
        var sent = new Metadata();
        sent.put(PriceServer.TRACE, id);
        var received = new AtomicReference<Metadata>();
        var linked = ClientInterceptors.intercept(channel, MetadataUtils.newAttachHeadersInterceptor(sent),
            MetadataUtils.newCaptureMetadataInterceptor(received, new AtomicReference<>()));
        var request = QuoteRequest.newBuilder().setSeat(seat).setDelayMs(delay).build();
        var deadline = Deadline.after(deadlineMs, TimeUnit.MILLISECONDS);
        var stub = PricingGrpc.newBlockingStub(linked).withDeadline(deadline);
        trace.log("Касса → Pricing", Map.of("x-call-id",id,"budget_ms",deadlineMs));
        try (var context = Context.current().withCancellation()) {
            Context before = context.attach();
            try {
                switch (mode) {
                    case "legacy" -> {
                        var oldMethod = PricingGrpc.getGetQuoteMethod().toBuilder(
                            ProtoUtils.marshaller(QuoteRequest.getDefaultInstance()),
                            ProtoUtils.marshaller(LegacyQuote.getDefaultInstance())).build();
                        var old = ClientCalls.blockingUnaryCall(linked, oldMethod, stub.getCallOptions(), request);
                        trace.log("Чтение v1",Map.of("seat",old.getSeat(),"amount_minor",old.getAmountMinor(),
                            "unknown_tags",old.getUnknownFields().asMap().keySet()));
                        var forwarded = Quote.parseFrom(old.toByteArray());
                        trace.log("Повторное чтение v2",Map.of("currency",forwarded.getCurrency(),
                            "binary_hex",HexFormat.ofDelimiter(" ").formatHex(old.toByteArray())));
                    }
                    case "stream" -> {
                        var updates = stub.watchAvailability(request);
                        while (updates.hasNext()) {
                            var frame = updates.next();
                            trace.log("Сообщение",Map.of("revision",frame.getRevision(),"free_seats",frame.getFreeSeats()));
                        }
                    }
                    case "retry" -> {
                        var command = FixRequest.newBuilder().setOperationId(id).setSeat(seat).build();
                        try {
                            var receipt = stub.fixQuote(command);
                            trace.log("Попытка 1",Map.of("receipt_id",receipt.getReceiptId()));
                        } catch (StatusRuntimeException first) {
                            if (first.getStatus().getCode() != Status.Code.UNAVAILABLE) throw first;
                            trace.log("Попытка 1",Map.of("status","UNAVAILABLE","operation_id",id));
                            var receipt = stub.fixQuote(command);
                            trace.log("Попытка 2",Map.of("receipt_id",receipt.getReceiptId(),"replay",receipt.getReplay(),"operation_id",id));
                        }
                    }
                    default -> {
                        var quote = stub.getQuote(request);
                        trace.log("Цена",Map.of("seat",quote.getSeat(),"amount_minor",quote.getAmountMinor(),
                            "currency",quote.getCurrency(),"protobuf_bytes",quote.getSerializedSize()));
                    }
                }
                Metadata response = received.get();
                String echoed = response == null ? null : response.get(PriceServer.TRACE);
                trace.log("Статус RPC",Map.of("code","OK","x-call-id",Objects.toString(echoed, "")));
            } catch (StatusRuntimeException failure) {
                trace.log("Статус RPC",Map.of("code",failure.getStatus().getCode().name(),
                    "detail",Objects.toString(failure.getStatus().getDescription(),"")));
            } finally { context.detach(before); }
        }
    }

    public static void main(String[] args) throws Exception {
        var desk = new CashDesk(System.getenv().getOrDefault("PRICE_TARGET", "localhost:50051"));
        var http = HttpServer.create(new InetSocketAddress(8080), 16);
        http.createContext("/",desk::serve);
        http.setExecutor(Executors.newFixedThreadPool(6));
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            http.stop(0);
            desk.channel.shutdownNow();
        }));
        http.start();
    }
}
