#!/usr/bin/env bash
set -euo pipefail

# This script uses only a fresh Supabase container on a GitHub-hosted Linux runner.
if [[ "${GITHUB_ACTIONS:-}" != true || "${RUNNER_OS:-}" != Linux || -z "${RUNNER_TEMP:-}" ]]; then
  echo 'This test requires an isolated GitHub Actions Linux runner.' >&2
  exit 2
fi
db_url="$(supabase status -o env | sed -n 's/^DB_URL=//p' | head -n 1 | sed 's/^"//; s/"$//')"
if [[ ! "$db_url" =~ ^postgresql://postgres:postgres@127\.0\.0\.1:[0-9]+/postgres$ ]]; then
  echo 'Refusing a non-local Supabase connection.' >&2
  exit 2
fi
container='supabase_db_ptsasgdvgrbdtgyqieie'
if [[ "$(docker inspect -f '{{.State.Running}}' "$container")" != true ]]; then
  echo 'The expected local Supabase container is not running.' >&2
  exit 2
fi
archive="$(mktemp "$RUNNER_TEMP/erp4-synthetic-XXXXXX.dump")"
restore_db='erp4_synthetic_restore'
created=false
cleanup() {
  if [[ "$created" == true ]]; then
    docker exec "$container" dropdb -U postgres --if-exists "$restore_db" >/dev/null || echo "Temporary database cleanup failed." >&2
  fi
  rm -f -- "$archive"
}
trap cleanup EXIT
docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -v erp4_synthetic_guard=1 -U postgres -d postgres < scripts/fixtures/synthetic-backup-seed.sql
before="$(docker exec -i "$container" psql -X -qAt -v ON_ERROR_STOP=1 -v erp4_synthetic_guard=1 -U postgres -d postgres < scripts/fixtures/synthetic-backup-verify.sql)"
docker exec "$container" pg_dump -U postgres -Fc --no-subscriptions --no-publications -d postgres > "$archive"
test -s "$archive"
docker exec "$container" createdb -U postgres --template=template0 "$restore_db"
created=true
# A new template0 database already contains public, which pg_dump assumes exists.
# pg_dump emits a session-only setting requiring superuser rights on hosted PostgreSQL.
# Keep all restored objects and ACLs while omitting that setting for the postgres role.
docker exec -i "$container" pg_restore --no-owner --file=- < "$archive" \
  | sed '/^SET log_min_messages = [a-z_]*;$/d' \
  | docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$restore_db"
after="$(docker exec -i "$container" psql -X -qAt -v ON_ERROR_STOP=1 -v erp4_synthetic_guard=1 -U postgres -d "$restore_db" < scripts/fixtures/synthetic-backup-verify.sql)"
if [[ -z "$before" || "$before" != "$after" ]]; then
  echo 'Restored fixture or catalog fingerprint differs.' >&2
  exit 1
fi
echo 'Synthetic local backup and restore passed for tenant relationships, migration ledger, RLS and policies.'
