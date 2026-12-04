\set ON_ERROR_STOP on
BEGIN;
REVOKE ALL ON DATABASE workshop FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE ROLE tf_demo LOGIN CONNECTION LIMIT 4;
CREATE ROLE tf_evening LOGIN CONNECTION LIMIT 4;
CREATE ROLE tf_quiet LOGIN CONNECTION LIMIT 4;
CREATE ROLE tf_race LOGIN CONNECTION LIMIT 8;
CREATE ROLE tf_builder LOGIN CONNECTION LIMIT 4;
CREATE ROLE tf_jan_demo LOGIN CONNECTION LIMIT 4;
CREATE ROLE tf_jan_shift LOGIN CONNECTION LIMIT 4;
CREATE ROLE tf_jan_edge LOGIN CONNECTION LIMIT 4;
GRANT CONNECT ON DATABASE workshop TO tf_demo, tf_evening, tf_quiet, tf_race, tf_builder;
GRANT CONNECT ON DATABASE workshop TO tf_jan_demo, tf_jan_shift, tf_jan_edge;
GRANT TEMPORARY ON DATABASE workshop TO tf_builder;

CREATE SCHEMA demo;
SET LOCAL search_path TO demo;
\i /opt/workshop-pg/tables.sql
INSERT INTO events VALUES (1,'Орбита'), (2,'Волна'), (3,'Эхо');
INSERT INTO seats VALUES (1,'A1',180000),(1,'A2',200000),(1,'B1',150000),(2,'A1',120000),(2,'A2',120000);
INSERT INTO bookings VALUES (101,1,'A1','PAID',180000),(102,1,'A2','HELD',200000),(103,2,'A1','PAID',120000),(104,1,'B1','CANCELLED',150000);
INSERT INTO payments VALUES (501,101,100000,'2026-03-01 10:00:00'),(502,101,80000,'2026-03-01 10:05:00'),(503,103,120000,'2026-03-01 10:00:00');
INSERT INTO price_migration VALUES (101,12.34,1234),(102,0.00,NULL),(104,18.75,1800),(107,25.00,2500);
GRANT USAGE ON SCHEMA demo TO tf_demo;
GRANT SELECT ON ALL TABLES IN SCHEMA demo TO tf_demo;

CREATE SCHEMA evening;
SET LOCAL search_path TO evening;
\i /opt/workshop-pg/tables.sql
INSERT INTO events VALUES (5,'Маяк'),(4,'Мост'),(1,'Мост'),(9,'Тишина');
INSERT INTO seats VALUES (4,'A1',80000),(1,'B2',180000),(1,'B1',140000),(5,'A1',300000),(1,'A1',140000),(1,'A2',180001),(4,'B1',60000);
INSERT INTO bookings VALUES (214,4,'B1','HELD',60000),(207,1,'B2','CANCELLED',180000),(201,1,'A1','PAID',140000),(209,5,'A1','CANCELLED',300000),(208,1,'B1','HELD',140000),(204,4,'A1','PAID',80000),(205,1,'B2','PAID',180000);
INSERT INTO payments VALUES (615,201,80000,'2026-03-03 14:31:00'),(609,204,80000,'2026-03-04 11:00:00'),(608,201,50000,'2026-03-03 14:31:00'),(612,205,180000,'2026-03-02 12:15:00'),(624,201,10000,'2026-03-03 13:15:00'),(622,208,24000,'2026-03-04 08:15:00');
INSERT INTO price_migration VALUES (220,21474836.47,2147483647),(211,27.18,NULL),(202,0.00,0),(235,100.30,10003),(209,0.00,1);
GRANT USAGE ON SCHEMA evening TO tf_evening;
GRANT SELECT ON ALL TABLES IN SCHEMA evening TO tf_evening;

CREATE SCHEMA quiet;
SET LOCAL search_path TO quiet;
\i /opt/workshop-pg/tables.sql
INSERT INTO events VALUES (1,'Первый день'),(7,'Репетиция');
INSERT INTO seats VALUES (1,'C2',260000),(1,'A1',190000);
INSERT INTO bookings VALUES (308,1,'C2','HELD',260000);
INSERT INTO price_migration VALUES (301,22.17,2217),(300,0.00,0);
GRANT USAGE ON SCHEMA quiet TO tf_quiet;
GRANT SELECT ON ALL TABLES IN SCHEMA quiet TO tf_quiet;

CREATE SCHEMA experiment;
CREATE TABLE experiment.seats (run_id uuid PRIMARY KEY, holder text, created_at timestamptz NOT NULL DEFAULT now());
GRANT USAGE ON SCHEMA experiment TO tf_race;
GRANT SELECT, INSERT, UPDATE, DELETE ON experiment.seats TO tf_race;
ALTER ROLE tf_race SET search_path TO pg_catalog, experiment;

CREATE SCHEMA jan_demo;
SET LOCAL search_path TO jan_demo;
\i /opt/workshop-pg/tables.sql
INSERT INTO events VALUES (10,'Северное сияние'),(11,'Тихий час');
INSERT INTO seats VALUES (10,'A1',15000),(10,'A2',15000),(11,'A1',12000);
INSERT INTO bookings VALUES (1001,10,'A1','PAID',15000),(1002,10,'A2','PAID',15000);
INSERT INTO payments VALUES (9001,1001,12500,'2026-01-15 12:00:00'),(9002,1001,12500,'2026-01-20 18:30:00'),
  (9003,1002,15000,'2026-02-01 00:00:00'),(9004,1002,5000,'2025-12-31 23:59:00');
GRANT USAGE ON SCHEMA jan_demo TO tf_jan_demo;
GRANT SELECT ON ALL TABLES IN SCHEMA jan_demo TO tf_jan_demo;

CREATE SCHEMA jan_shift;
SET LOCAL search_path TO jan_shift;
\i /opt/workshop-pg/tables.sql
INSERT INTO events VALUES (20,'Рассвет'),(21,'Полночь'),(22,'Этюд');
INSERT INTO seats VALUES (20,'A1',20000),(20,'A2',20000),(21,'A1',30000),(22,'A1',8000),(22,'A2',8000);
INSERT INTO bookings VALUES (2001,20,'A1','PAID',20000),(2002,21,'A1','CANCELLED',30000),(2003,22,'A1','HELD',8000);
INSERT INTO payments VALUES (9101,2001,20000,'2026-01-01 00:00:00'),(9102,2002,7000,'2026-01-10 10:00:00'),
  (9103,2002,7000,'2026-01-10 10:05:00'),(9104,2003,8000,'2026-02-01 00:00:00');
GRANT USAGE ON SCHEMA jan_shift TO tf_jan_shift;
GRANT SELECT ON ALL TABLES IN SCHEMA jan_shift TO tf_jan_shift;

CREATE SCHEMA jan_edge;
SET LOCAL search_path TO jan_edge;
\i /opt/workshop-pg/tables.sql
INSERT INTO events VALUES (30,'Тишина'),(31,'Соло');
INSERT INTO seats VALUES (30,'A1',5000);
INSERT INTO bookings VALUES (3001,30,'A1','PAID',5000);
INSERT INTO payments VALUES (9201,3001,5000,'2026-01-01 00:00:00'),(9202,3001,2500,'2026-02-01 00:00:00');
GRANT USAGE ON SCHEMA jan_edge TO tf_jan_edge;
GRANT SELECT ON ALL TABLES IN SCHEMA jan_edge TO tf_jan_edge;

ALTER ROLE tf_jan_demo SET search_path TO pg_catalog, jan_demo;
ALTER ROLE tf_jan_shift SET search_path TO pg_catalog, jan_shift;
ALTER ROLE tf_jan_edge SET search_path TO pg_catalog, jan_edge;
ALTER ROLE tf_jan_demo SET default_transaction_read_only TO on;
ALTER ROLE tf_jan_shift SET default_transaction_read_only TO on;
ALTER ROLE tf_jan_edge SET default_transaction_read_only TO on;

ALTER ROLE tf_demo SET search_path TO pg_catalog, demo;
ALTER ROLE tf_evening SET search_path TO pg_catalog, evening;
ALTER ROLE tf_quiet SET search_path TO pg_catalog, quiet;
ALTER ROLE tf_demo SET default_transaction_read_only TO on;
ALTER ROLE tf_evening SET default_transaction_read_only TO on;
ALTER ROLE tf_quiet SET default_transaction_read_only TO on;
ALTER DATABASE workshop SET temp_file_limit TO '4MB';
ALTER DATABASE workshop SET work_mem TO '1MB';
ALTER DATABASE workshop SET idle_in_transaction_session_timeout TO '8s';
ALTER DATABASE workshop SET statement_timeout TO '2s';
COMMIT;
ANALYZE;
