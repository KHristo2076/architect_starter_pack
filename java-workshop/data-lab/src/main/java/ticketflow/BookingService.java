package ticketflow;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;

@Service
@Transactional(readOnly=true)
public class BookingService {
    private final Bookings bookings;
    BookingService(Bookings bookings) { this.bookings = bookings; }
    private String owner() { return SecurityContextHolder.getContext().getAuthentication().getName(); }
    @PreAuthorize("isAuthenticated()")
    public List<Bookings.Row> list() {
        boolean cashier = SecurityContextHolder.getContext().getAuthentication().getAuthorities().stream()
            .anyMatch(a -> a.getAuthority().equals("ROLE_CASHIER"));
        return cashier ? bookings.findTop20ByOrderByIdDesc() : bookings.findTop20ByOwnerNameOrderByIdDesc(owner());
    }
    @PreAuthorize("hasRole('CASHIER') or @bookings.existsByIdAndOwnerName(#id, authentication.name)")
    public Booking read(long id) { return bookings.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND)); }
    @Transactional @PreAuthorize("hasRole('BUYER')")
    public Booking create(String label) { return bookings.save(new Booking(owner(),label)); }
    @Transactional @PreAuthorize("hasRole('BUYER') and @bookings.existsByIdAndOwnerName(#id, authentication.name)")
    public Booking rename(long id, long version, String label) {
        var row = bookings.findByIdAndOwnerName(id, owner()).orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN));
        if (row.getVersion() != version) throw new StaleBooking();
        row.rename(label);
        bookings.flush();
        return row;
    }
    static class StaleBooking extends RuntimeException {}
}
