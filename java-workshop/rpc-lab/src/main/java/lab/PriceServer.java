package lab;

import io.grpc.*;
import io.grpc.stub.StreamObserver;
import lab.contract.*;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;

public final class PriceServer extends PricingGrpc.PricingImplBase {
    static final Metadata.Key<String> TRACE =
        Metadata.Key.of("x-call-id", Metadata.ASCII_STRING_MARSHALLER);
    private static final Map<String, Long> PRICES = Map.of("A1", 240000L, "B2", 175000L);
    private record Entry(long receiptId, String seat, long recordedAt) {}
    private final Map<String, Entry> receipts = new HashMap<>();
    private long nextReceipt;

    @Override public void getQuote(QuoteRequest request, StreamObserver<Quote> replies) {
        Long amount = PRICES.get(request.getSeat());
        if (amount == null) {
            replies.onError(Status.NOT_FOUND.withDescription("Место отсутствует в каталоге").asRuntimeException());
            return;
        }
        int delay = request.getDelayMs();
        if (delay < 0 || delay > 1000) {
            replies.onError(Status.INVALID_ARGUMENT.withDescription("Задержка должна быть от 0 до 1000 мс").asRuntimeException());
            return;
        }
        if (!await(delay)) return;
        replies.onNext(Quote.newBuilder().setSeat(request.getSeat()).setAmountMinor(amount).setCurrency("RUB").build());
        replies.onCompleted();
    }

    private boolean await(int millis) {
        long end = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(millis);
        long left;
        while ((left = end - System.nanoTime()) > 0 && !Context.current().isCancelled()) {
            try {
                TimeUnit.NANOSECONDS.sleep(Math.min(left, TimeUnit.MILLISECONDS.toNanos(20)));
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        return !Context.current().isCancelled();
    }

    @Override public void watchAvailability(QuoteRequest request, StreamObserver<Availability> replies) {
        int revision = 0;
        for (int free : new int[]{12, 9, 10}) {
            if (!await(240)) return;
            replies.onNext(Availability.newBuilder().setRevision(++revision).setFreeSeats(free).build());
        }
        replies.onCompleted();
    }

    @Override public synchronized void fixQuote(FixRequest request, StreamObserver<Receipt> replies) {
        if (request.getOperationId().isBlank() || request.getOperationId().length() > 80 || !PRICES.containsKey(request.getSeat())) {
            replies.onError(Status.INVALID_ARGUMENT.asRuntimeException());
            return;
        }
        long now = System.nanoTime();
        receipts.values().removeIf(entry -> now - entry.recordedAt() >= TimeUnit.MINUTES.toNanos(1));
        Entry previous = receipts.get(request.getOperationId());
        if (previous == null) {
            if (receipts.size() >= 4096) {
                replies.onError(Status.RESOURCE_EXHAUSTED.asRuntimeException());
                return;
            }
            receipts.put(request.getOperationId(), new Entry(++nextReceipt, request.getSeat(), now));
            // Управляемый сбой после фиксации: клиент получит ошибку вместо квитанции.
            replies.onError(Status.UNAVAILABLE.withDescription("Учебная потеря подтверждения").asRuntimeException());
            return;
        }
        if (!previous.seat().equals(request.getSeat())) {
            replies.onError(Status.FAILED_PRECONDITION.withDescription("Ключ уже использован для другого места").asRuntimeException());
            return;
        }
        replies.onNext(Receipt.newBuilder().setReceiptId(previous.receiptId()).setReplay(true).build());
        replies.onCompleted();
    }

    private static final class EchoTrace implements ServerInterceptor {
        @Override public <Req, Res> ServerCall.Listener<Req> interceptCall(ServerCall<Req, Res> call,
                Metadata headers, ServerCallHandler<Req, Res> next) {
            String id = headers.get(TRACE);
            return next.startCall(new ForwardingServerCall.SimpleForwardingServerCall<>(call) {
                @Override public void sendHeaders(Metadata response) {
                    if (id != null) response.put(TRACE, id);
                    super.sendHeaders(response);
                }
            }, headers);
        }
    }

    public static void main(String[] args) throws Exception {
        var server = ServerBuilder.forPort(50051).addService(new PriceServer()).intercept(new EchoTrace()).build().start();
        Runtime.getRuntime().addShutdownHook(new Thread(server::shutdownNow));
        server.awaitTermination();
    }
}
