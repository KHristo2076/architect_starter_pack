package ticketflow;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.*;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import java.util.*;
import java.security.Principal;
import java.net.URI;

@RestController
class BookingApi {
    private final BookingService service;
    BookingApi(BookingService service) { this.service = service; }
    record NewBooking(@NotBlank @Size(max=80) String label) {}
    record Edit(@NotNull @PositiveOrZero Long version, @NotBlank @Size(max=80) String label) {}
    @GetMapping("/session") Map<String,String> session(CsrfToken csrf, Principal who) {
        return Map.of("user", who==null ? "" : who.getName(),"token",csrf.getToken(),"header",csrf.getHeaderName());
    }
    @GetMapping("/bookings") List<Bookings.Row> list() { return service.list(); }
    @GetMapping("/bookings/{id}") Booking read(@PathVariable long id) { return service.read(id); }
    @PostMapping("/bookings") ResponseEntity<Booking> create(@Valid @RequestBody NewBooking body) {
        var result=service.create(body.label());
        return ResponseEntity.created(URI.create("/bookings/"+result.getId())).body(result);
    }
    @PutMapping("/bookings/{id}") Booking rename(@PathVariable long id,@Valid @RequestBody Edit body) {
        return service.rename(id,body.version(),body.label());
    }
    @ExceptionHandler({BookingService.StaleBooking.class,OptimisticLockingFailureException.class})
    @ResponseStatus(HttpStatus.CONFLICT)
    Map<String,String> stale(){ return Map.of("code","STALE_VERSION"); }
}
