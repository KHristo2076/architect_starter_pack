#!/bin/sh
set -eu
# This standby owns a fresh tmpfs on each start. The primary owns the durable copy.
pg_basebackup --pgdata="$PGDATA" --write-recovery-conf --wal-method=stream \
    --checkpoint=fast --no-password \
    --dbname="host=scale-primary port=5432 user=scale_repl password=local_replication_demo application_name=scale_standby"
exec postgres "$@"
