package ticketflow;

import jakarta.servlet.http.HttpSession;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
class HallController {
    @PostMapping("/hall/reset")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reset(HttpSession session) { session.invalidate(); }
}
