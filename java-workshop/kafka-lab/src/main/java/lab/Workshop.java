package lab;

import com.sun.net.httpserver.*;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.Executors;

public final class Workshop {
    private final SalesLog log;

    Workshop(SalesLog log) { this.log = log; }

    private synchronized Map<String,Object> act(String action, JsonNode input) throws Exception {
        int partition = input.path("partition").asInt(0);
        if (partition < 0 || partition > 2) throw new IllegalArgumentException("Партиция должна быть от 0 до 2.");
        SalesLog.Result result = switch (action) {
            case "sale", "future" -> {
                String order = input.path("order").asText("");
                if (!order.matches("order-[0-9]{1,6}")) throw new IllegalArgumentException("Укажи ключ вида order-17.");
                yield log.sale(order,action.equals("future"));
            }
            case "publish","publish-stop" -> log.publish(action.equals("publish-stop"));
            case "consume","consume-stop","quarantine" -> log.process(partition,action.equals("consume-stop"),action.equals("quarantine"));
            case "inspect","inspect-dlq" -> log.inspect(partition,input.path("offset").asLong(-1),action.equals("inspect-dlq"));
            case "recover" -> log.recover(partition);
            case "state" -> null;
            default -> throw new IllegalArgumentException("Неизвестный шаг опыта.");
        };
        return result == null ? log.state() : Map.of("result",result,"state",log.state());
    }

    private static void send(HttpExchange exchange, int status, String mime, byte[] bytes) throws IOException {
        exchange.getResponseHeaders().set("Content-Type",mime + "; charset=utf-8");
        exchange.getResponseHeaders().set("Cache-Control","no-store");
        exchange.sendResponseHeaders(status,bytes.length);
        exchange.getResponseBody().write(bytes);
    }

    private void serve(HttpExchange exchange) throws IOException {
        try (exchange) {
            String path = exchange.getRequestURI().getPath();
            if (path.startsWith("/api/")) {
                int status = 200;
                Object reply;
                try {
                    String action = path.substring(5);
                    String type = exchange.getRequestHeaders().getFirst("Content-Type");
                    if (action.equals("state") && exchange.getRequestMethod().equals("GET")) {
                        reply = act(action,SalesLog.JSON.createObjectNode());
                    } else if (exchange.getRequestMethod().equals("POST") && "application/json".equals(type)) {
                        byte[] body = exchange.getRequestBody().readNBytes(2049);
                        if (body.length > 2048) throw new IllegalArgumentException("Слишком большой запрос.");
                        JsonNode input = SalesLog.JSON.readTree(body);
                        if (input == null || !input.isObject()) throw new IllegalArgumentException("Ожидается объект JSON.");
                        reply = act(action,input);
                    } else {
                        status = 405;
                        reply = Map.of("error","Для шага нужен POST с JSON.");
                    }
                } catch (IllegalArgumentException | com.fasterxml.jackson.core.JsonProcessingException e) {
                    status = 400;
                    reply = Map.of("error","Проверь параметры учебного запроса.");
                } catch (Exception e) {
                    e.printStackTrace();
                    status = 503;
                    reply = Map.of("error","Шаг не подтверждён. Обнови состояние Kafka и БД перед повтором.");
                }
                send(exchange,status,"application/json",SalesLog.JSON.writeValueAsBytes(reply));
                return;
            }
            String file = switch (path) {
                case "/" -> "index.html";
                case "/ui.js" -> "ui.js";
                case "/lab.css" -> "lab.css";
                default -> null;
            };
            if (file == null || !exchange.getRequestMethod().equals("GET")) {
                exchange.sendResponseHeaders(404,-1);
                return;
            }
            try (var stream = Workshop.class.getResourceAsStream("/ui/" + file)) {
                String mime = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
                send(exchange,200,mime,stream.readAllBytes());
            }
        }
    }

    public static void main(String[] args) throws Exception {
        var ledger = new Ledger("/data/sales.db");
        var log = new SalesLog(System.getenv().getOrDefault("KAFKA_BOOTSTRAP","localhost:9092"),ledger);
        var app = new Workshop(log);
        var http = HttpServer.create(new InetSocketAddress(8080),16);
        http.createContext("/",app::serve);
        http.setExecutor(Executors.newFixedThreadPool(3));
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            http.stop(1);
            synchronized (app) { log.close(); }
        }));
        http.start();
    }
}
