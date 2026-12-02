package ticketflow;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.net.URI;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/bookings")
public class BookingController {
    public record Request(@NotBlank @Pattern(regexp = "A[12]") String seat) {}
    private final BookingService service;

    public BookingController(BookingService service) { this.service = service; }

    @PostMapping
    public ResponseEntity<BookingService.Booking> create(@Valid @RequestBody Request request) {
        var booking = service.reserve(request.seat());
        return ResponseEntity.created(URI.create("/bookings/" + booking.seat())).body(booking);
    }

    @GetMapping("/{seat}")
    public BookingService.Booking find(@PathVariable String seat) { return service.find(seat); }
}
