#!/usr/bin/env bash
# Apply every migration to a scratch Postgres and run the SQL assertions, including a real
# concurrency race on spend_reserve. Needs a local Postgres you can create databases on.
#
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres scripts/test-migrations.sh
#
# supabase/tests/supabase_shim.sql stands in for the parts of Supabase the migrations touch
# (roles, auth.users, auth.uid()/auth.role(), the realtime publication).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="${TEST_DB:-cerion_migrations_test}"
PSQL=(psql -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB"
"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/supabase_shim.sql" 2>/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do
  "${PSQL[@]}" -d "$DB" -f "$f" >/dev/null 2>&1 || { echo "migration failed: $(basename "$f")"; "${PSQL[@]}" -d "$DB" -f "$f"; exit 1; }
done
echo "applied $(ls "$ROOT"/supabase/migrations/*.sql | wc -l) migrations"

"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/identity_and_usage.test.sql" 2>&1 | grep -E "^psql:.*(NOTICE|ERROR)" | sed -E 's/^psql:[^:]+:[0-9]+: //'
"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/engine_and_contact.test.sql" 2>&1 | grep -E "^psql:.*(NOTICE|ERROR)" | sed -E 's/^psql:[^:]+:[0-9]+: //'

# Concurrency: 20 sessions race to reserve $0.15 against a fresh trial user's $0.50 cap.
# Exactly 3 may win; any other number means the critical section is broken.
"${PSQL[@]}" -d "$DB" -c "INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000c1', 'race@studio.com')"
winners=$(for _ in $(seq 1 20); do
  psql -qtA -d "$DB" -c "SELECT spend_reserve('00000000-0000-0000-0000-0000000000c1', 0.15, 'fal') ->> 'ok'" &
done | grep -c true; wait)
if [ "$winners" != "3" ]; then echo "FAIL: $winners of 20 concurrent reservations admitted (expected 3)"; exit 1; fi
echo "NOTICE:  ok  20 concurrent reservations → exactly 3 admitted"

# Same for credits: 20 sessions race to book 100 credits against a Studio user's 600.
"${PSQL[@]}" -d "$DB" -c "INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000c2', 'race2@studio.com')" \
  -c "UPDATE profiles SET tier = 'paid' WHERE id = '00000000-0000-0000-0000-0000000000c2'"
winners=$(for _ in $(seq 1 20); do
  psql -qtA -d "$DB" -c "SELECT spend_reserve_credits('00000000-0000-0000-0000-0000000000c2', 0.01, 100, 'fal') ->> 'ok'" &
done | grep -c true; wait)
if [ "$winners" != "6" ]; then echo "FAIL: $winners of 20 concurrent credit reservations admitted (expected 6)"; exit 1; fi
echo "NOTICE:  ok  20 concurrent credit reservations → exactly 6 admitted"

"${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS $DB"
echo "all migration checks passed"
