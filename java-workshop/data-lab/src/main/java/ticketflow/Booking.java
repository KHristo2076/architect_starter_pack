package ticketflow;
import jakarta.persistence.*;

@Entity
public class Booking {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY)
    private Long id;
    @Column(name="owner_name",nullable=false,updatable=false)
    private String ownerName;
    @Column(nullable=false)
    private String label;
    @Version
    private Long version;
    protected Booking() {}
    Booking(String ownerName, String label) { this.ownerName = ownerName; this.label = label; }
    void rename(String next) { label = next; }
    public Long getId() { return id; }
    public String getOwnerName() { return ownerName; }
    public String getLabel() { return label; }
    public Long getVersion() { return version; }
}
