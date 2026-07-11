#!/usr/bin/env bash
# Apply specific SQL migration files to the Supabase Postgres via psql.
#
# Usage:
#   1. Add your DB connection string to .env (Supabase Dashboard → Project Settings → Database →
#      "Connection string" → URI; it already contains the password):
#          SUPABASE_DB_URL=postgresql://postgres:<pwd>@db.<ref>.supabase.co:5432/postgres
#   2. bash scripts/apply-migrations.sh            # applies the default pending set (0026, 0027)
#      bash scripts/apply-migrations.sh a.sql b.sql # or name specific files
#
# Safe to re-run: 0026/0027 are idempotent (CREATE OR REPLACE / IF NOT EXISTS / DROP … IF EXISTS).
set -euo pipefail
cd "$(dirname "$0")/.."

# Load SUPABASE_DB_URL from .env if not already exported. `|| true` so a missing key (grep exit 1)
# doesn't abort under `set -e` — we handle the empty case below with a friendly message.
if [ -z "${SUPABASE_DB_URL:-}" ] && [ -f .env ]; then
  SUPABASE_DB_URL="$(grep -E '^SUPABASE_DB_URL=' .env | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
fi

if [ -z "${SUPABASE_DB_URL:-}" ]; then
  echo "✗ SUPABASE_DB_URL is not set."
  echo "  Add it to .env (Supabase Dashboard → Settings → Database → Connection string → URI), then re-run."
  exit 1
fi

FILES=("$@")
if [ ${#FILES[@]} -eq 0 ]; then
  FILES=(supabase/migrations/0026_profiles_privilege_guard.sql supabase/migrations/0027_spend_ledger.sql)
fi

for f in "${FILES[@]}"; do
  echo "▶ applying $f"
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f "$f"
done

echo "▶ verifying…"
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -c \
  "select
     (select count(*) from information_schema.tables where table_name='spend_ledger') as spend_ledger_table,
     (select count(*) from pg_trigger where tgname='trg_profiles_guard')            as profiles_guard_trigger;"

echo "✓ done — both should read 1 above."
