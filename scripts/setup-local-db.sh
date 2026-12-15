#!/usr/bin/env bash
# Creates the local Postgres role and databases used in development and tests.
# Safe to re-run. Requires a running local Postgres (e.g. `brew services start postgresql@17`).
set -euo pipefail

ROLE=expense
PASSWORD=expense
DATABASES=(expense expense_test)

psql_admin() { psql -v ON_ERROR_STOP=1 -X -q -d postgres "$@"; }

if ! psql_admin -tAc "SELECT 1" >/dev/null 2>&1; then
  echo "✖ Cannot connect to Postgres. Is it running? Try: brew services start postgresql@17" >&2
  exit 1
fi

if [[ "$(psql_admin -tAc "SELECT 1 FROM pg_roles WHERE rolname = '${ROLE}'")" != "1" ]]; then
  psql_admin -c "CREATE ROLE ${ROLE} WITH LOGIN PASSWORD '${PASSWORD}' CREATEDB"
  echo "✔ Created role ${ROLE}"
else
  echo "• Role ${ROLE} already exists"
fi

for db in "${DATABASES[@]}"; do
  if [[ "$(psql_admin -tAc "SELECT 1 FROM pg_database WHERE datname = '${db}'")" != "1" ]]; then
    psql_admin -c "CREATE DATABASE ${db} OWNER ${ROLE}"
    echo "✔ Created database ${db}"
  else
    echo "• Database ${db} already exists"
  fi
done
