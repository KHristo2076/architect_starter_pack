package ticketflow;

import java.net.*;
import java.net.http.*;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class BookingHttpTest {
    @LocalServerPort int port;
    @Autowired ObjectMapper json;

    @Test void repeatInSameHallConflicts() throws Exception {
        var client = HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build();
        var uri = URI.create("http://127.0.0.1:" + port + "/bookings");
        var request = HttpRequest.newBuilder(uri).header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString("{\"seat\":\"A1\"}")).build();
        var created = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(201, created.statusCode());
        assertEquals("A1", json.readTree(created.body()).get("seat").asText());
        var location = created.headers().firstValue("Location").orElseThrow();
        var lookup = HttpRequest.newBuilder(uri.resolve(location)).GET().build();
        var stored = client.send(lookup, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, stored.statusCode());
        assertEquals(json.readTree(created.body()), json.readTree(stored.body()));
        var second = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(409, second.statusCode());
        assertEquals("SEAT_TAKEN", json.readTree(second.body()).get("code").asText());
    }
}
