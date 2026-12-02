package ticketflow;

import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;

@RestControllerAdvice
class BookingErrors {
    record Problem(String code) {}

    @ExceptionHandler(BookingService.SeatTaken.class)
    @ResponseStatus(HttpStatus.CONFLICT)
    Problem conflict() { return new Problem("SEAT_TAKEN"); }

    @ExceptionHandler(BookingService.MissingBooking.class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    Problem missing() { return new Problem("NOT_FOUND"); }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    Problem invalid() { return new Problem("INVALID_SEAT"); }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    Problem malformed() { return new Problem("INVALID_JSON"); }
}
