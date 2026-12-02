CREATE TABLE events (
    id integer PRIMARY KEY,
    title text NOT NULL
);
CREATE TABLE seats (
    event_id integer REFERENCES events(id),
    seat_no text NOT NULL,
    price_cents integer NOT NULL CHECK (price_cents >= 0),
    PRIMARY KEY (event_id, seat_no)
);
CREATE TABLE bookings (
    id integer PRIMARY KEY, event_id integer NOT NULL, seat_no text NOT NULL,
    status text NOT NULL CHECK (status IN ('HELD', 'PAID', 'CANCELLED')),
    price_cents integer NOT NULL CHECK (price_cents >= 0),
    FOREIGN KEY (event_id, seat_no) REFERENCES seats(event_id, seat_no)
);
CREATE TABLE payments (
    id integer PRIMARY KEY, booking_id integer NOT NULL REFERENCES bookings(id),
    paid_cents integer NOT NULL CHECK (paid_cents >= 0), paid_at timestamp NOT NULL
);
CREATE INDEX payments_by_booking_time ON payments (booking_id, paid_at, id);
CREATE INDEX seats_by_event_price ON seats (event_id, price_cents, seat_no);
CREATE TABLE price_migration (
    booking_id integer PRIMARY KEY, old_rubles numeric(12,2) NOT NULL
      CHECK (old_rubles BETWEEN 0 AND 21474836.47), new_cents integer
);
