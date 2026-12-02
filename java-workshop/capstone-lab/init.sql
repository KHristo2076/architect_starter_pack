CREATE ROLE cap_orders LOGIN PASSWORD 'local-order-role';
CREATE TABLE sale (
    run_id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE booking (
    run_id uuid NOT NULL REFERENCES sale ON DELETE CASCADE,
    hold_key text NOT NULL, state text NOT NULL CHECK (state IN ('HELD','PAYING','PAID','EXPIRED')),
    deadline integer NOT NULL, PRIMARY KEY(run_id,hold_key)
);
-- Each run has precisely one seat, A7. Only one current owner can exist.
CREATE UNIQUE INDEX seat_owner ON booking(run_id) WHERE state IN ('HELD','PAYING','PAID');
CREATE TABLE ticket (
    run_id uuid PRIMARY KEY, hold_key text NOT NULL, seat text NOT NULL, receipt text NOT NULL,
    FOREIGN KEY(run_id,hold_key) REFERENCES booking ON DELETE CASCADE
);
GRANT CONNECT ON DATABASE rehearsals TO cap_orders;
GRANT USAGE ON SCHEMA public TO cap_orders;
GRANT SELECT,INSERT,UPDATE,DELETE ON sale,booking,ticket TO cap_orders;
