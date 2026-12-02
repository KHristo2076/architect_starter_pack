package ticketflow;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(BookingApi.class)
@Import({Security.class,BookingService.class})
class AccessRulesTest {
    @Autowired MockMvc mvc;
    @MockitoBean(name="bookings") Bookings store;

    @Test void guestNeedsSession() throws Exception {
        mvc.perform(get("/bookings/1")).andExpect(status().isUnauthorized());
    }
    @Test void ownerReadsHerBooking() throws Exception {
        when(store.existsByIdAndOwnerName(1L,"anna")).thenReturn(true);
        when(store.findById(1L)).thenReturn(Optional.of(new Booking("anna","Джаз")));
        mvc.perform(get("/bookings/1").with(user("anna").roles("BUYER")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.ownerName").value("anna"));
    }
    @Test void anotherBuyerCannotRead() throws Exception {
        mvc.perform(get("/bookings/1").with(user("boris").roles("BUYER")))
            .andExpect(status().isForbidden());
        verify(store,never()).findById(1L);
    }
    @Test void cashierCanReadButCannotCreate() throws Exception {
        when(store.findById(1L)).thenReturn(Optional.of(new Booking("anna","Джаз")));
        mvc.perform(get("/bookings/1").with(user("cashier").roles("CASHIER"))).andExpect(status().isOk());
        mvc.perform(post("/bookings").with(user("cashier").roles("CASHIER")).with(csrf())
            .contentType("application/json").content("{\"label\":\"Джаз\"}")).andExpect(status().isForbidden());
        verify(store,never()).save(any());
    }
}
