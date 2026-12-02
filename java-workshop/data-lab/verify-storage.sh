#!/bin/sh
set -eu
cd "$(dirname "$0")"
db=$(docker run --rm -d -e POSTGRES_DB=ticketflow -e POSTGRES_PASSWORD=local-test -p 127.0.0.1::5432 -v "$PWD/init.sql:/docker-entrypoint-initdb.d/10-bookings.sql:ro" --tmpfs /var/lib/postgresql/data postgres:17)
trap 'docker stop "$db" >/dev/null' EXIT
attempt=0
until docker exec -e PGPASSWORD=local-test "$db" psql -h 127.0.0.1 -U postgres -d ticketflow -c 'SELECT id FROM booking LIMIT 1' >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 60 ]; then docker logs "$db"; exit 1; fi
  sleep 1
done
port=$(docker port "$db" 5432/tcp | cut -d: -f2)
export SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:$port/ticketflow"
export SPRING_DATASOURCE_USERNAME=booking_app SPRING_DATASOURCE_PASSWORD=local-booking-lab
mvn -B -ntp -Dtest=StorageIT test
