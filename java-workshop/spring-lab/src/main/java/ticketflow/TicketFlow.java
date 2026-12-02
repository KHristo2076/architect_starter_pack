package ticketflow;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.web.context.annotation.SessionScope;

@SpringBootApplication
@EnableConfigurationProperties(TicketFlow.Office.class)
public class TicketFlow {
    @ConfigurationProperties("ticketflow")
    public record Office(String officeName) {}

    @Bean
    @SessionScope
    SeatLedger seatLedger() {
        return new SeatLedger();
    }

    public static void main(String[] args) {
        SpringApplication.run(TicketFlow.class, args);
    }
}
