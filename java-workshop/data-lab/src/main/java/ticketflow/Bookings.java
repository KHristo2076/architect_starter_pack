package ticketflow;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface Bookings extends JpaRepository<Booking, Long> {
    Optional<Booking> findByIdAndOwnerName(long id, String ownerName);
    boolean existsByIdAndOwnerName(long id, String ownerName);
    interface Row {
        Long getId();
        String getLabel();
        Long getVersion();
    }
    List<Row> findTop20ByOwnerNameOrderByIdDesc(String ownerName);
    List<Row> findTop20ByOrderByIdDesc();
}
