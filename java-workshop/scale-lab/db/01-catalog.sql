BEGIN;
CREATE ROLE scale_app LOGIN PASSWORD 'local_scale_demo';
CREATE ROLE scale_repl LOGIN REPLICATION PASSWORD 'local_replication_demo';

CREATE TABLE public.catalog (
    event_id text PRIMARY KEY,
    stock integer NOT NULL CHECK (stock >= 0),
    version bigint NOT NULL CHECK (version > 0)
);
INSERT INTO public.catalog VALUES ('concert-17', 1, 1);

CREATE TABLE public.sales_history (
    sold_on date NOT NULL,
    event_id text NOT NULL,
    qty integer NOT NULL CHECK (qty > 0)
) PARTITION BY RANGE (sold_on);
CREATE TABLE public.sales_2025_01 PARTITION OF public.sales_history
    FOR VALUES FROM ('2025-01-01') TO ('2025-02-01');
CREATE TABLE public.sales_2025_02 PARTITION OF public.sales_history
    FOR VALUES FROM ('2025-02-01') TO ('2025-03-01');
CREATE TABLE public.sales_2025_03 PARTITION OF public.sales_history
    FOR VALUES FROM ('2025-03-01') TO ('2025-04-01');

INSERT INTO public.sales_history (sold_on, event_id, qty)
SELECT date '2025-01-01' + day_number, 'concert-' || event_number,
       1 + ((day_number + event_number) % 5)
FROM generate_series(0, 89) AS day_number
CROSS JOIN generate_series(1, 20) AS event_number;

ANALYZE public.sales_history;
GRANT SELECT ON public.catalog, public.sales_history TO scale_app;
GRANT UPDATE (stock, version) ON public.catalog TO scale_app;
GRANT EXECUTE ON FUNCTION pg_catalog.pg_wal_replay_pause(),
    pg_catalog.pg_wal_replay_resume(), pg_catalog.pg_get_wal_replay_pause_state()
    TO scale_app;
COMMIT;
