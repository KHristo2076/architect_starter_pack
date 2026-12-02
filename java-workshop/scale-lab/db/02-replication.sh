#!/bin/sh
set -eu
echo 'host replication scale_repl all scram-sha-256' >> "$PGDATA/pg_hba.conf"
