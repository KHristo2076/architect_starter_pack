package ticketflow;
import jakarta.persistence.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class StorageIT {
    @Autowired Bookings bookings;
    @Autowired EntityManagerFactory factory;
    @Autowired TransactionTemplate tx;

    @Test void flushedInsertDisappearsAfterRollback() {
        long id = tx.execute(status -> {
            var row = bookings.saveAndFlush(new Booking("anna","Репетиция"));
            assertTrue(bookings.existsById(row.getId()));
            status.setRollbackOnly();
            return row.getId();
        });
        assertFalse(bookings.existsById(id));
    }

    @Test void staleEntityCannotOverwriteWinner() {
        long id = bookings.saveAndFlush(new Booking("anna","Начало")).getId();
        try (var a = factory.createEntityManager(); var b = factory.createEntityManager()) {
            a.getTransaction().begin();
            b.getTransaction().begin();
            var first = a.find(Booking.class,id);
            var second = b.find(Booking.class,id);
            assertEquals(first.getVersion(),second.getVersion());
            first.rename("Изменение Анны");
            a.getTransaction().commit();
            second.rename("Старая копия");
            assertThrows(OptimisticLockException.class, b::flush);
            b.getTransaction().rollback();
        }
        assertEquals("Изменение Анны", bookings.findById(id).orElseThrow().getLabel());
    }
}
