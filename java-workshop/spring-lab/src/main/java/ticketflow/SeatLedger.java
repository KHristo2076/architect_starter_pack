package ticketflow;

import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

public class SeatLedger {
    private final Set<String> seats = ConcurrentHashMap.newKeySet();

    public boolean claim(String seat) { return seats.add(seat); }
    public boolean contains(String seat) { return seats.contains(seat); }
}
