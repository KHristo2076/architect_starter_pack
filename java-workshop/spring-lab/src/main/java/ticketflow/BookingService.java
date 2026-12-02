package ticketflow;

import org.springframework.stereotype.Service;

@Service
public class BookingService {
    public record Booking(String seat, String office) {}
    static class SeatTaken extends RuntimeException {}
    static class MissingBooking extends RuntimeException {}

    private final SeatLedger ledger;
    private final TicketFlow.Office office;

    public BookingService(SeatLedger ledger, TicketFlow.Office office) {
        this.ledger = ledger;
        this.office = office;
    }

    public Booking reserve(String seat) {
        if (!ledger.claim(seat)) throw new SeatTaken();
        return new Booking(seat, office.officeName());
    }

    public Booking find(String seat) {
        if (!ledger.contains(seat)) throw new MissingBooking();
        return new Booking(seat, office.officeName());
    }
}
