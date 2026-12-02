package ticketflow;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(BookingController.class)
class BookingControllerTest {
    @Autowired MockMvc mvc;
    @MockitoBean BookingService service;

    @Test void createsBooking() throws Exception {
        when(service.reserve("A1")).thenReturn(new BookingService.Booking("A1", "TicketFlow"));
        mvc.perform(post("/bookings").contentType("application/json").content("{\"seat\":\"A1\"}"))
            .andExpect(status().isCreated())
            .andExpect(header().string("Location", "/bookings/A1"))
            .andExpect(jsonPath("$.seat").value("A1"));
        verify(service).reserve("A1");
    }

    @Test void rejectsUnknownSeatBeforeService() throws Exception {
        mvc.perform(post("/bookings").contentType("application/json").content("{\"seat\":\"Z9\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INVALID_SEAT"));
        verifyNoInteractions(service);
    }
}
