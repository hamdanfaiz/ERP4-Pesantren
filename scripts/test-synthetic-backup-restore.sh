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
umask 077
archive_dir="$(mktemp -d "$RUNNER_TEMP/erp4-synthetic-XXXXXX")"
archive="$archive_dir/backup.enc"
archive_key="$archive_dir/key"
export ERP4_ARCHIVE_KEY_FILE="$archive_key"
node -e 'require("node:fs").writeFileSync(process.argv[1],require("node:crypto").randomBytes(32),{mode:0o600,flag:"wx"})' "$archive_key"
restore_db='erp4_synthetic_restore'
toc="$(mktemp "$RUNNER_TEMP/erp4-synthetic-XXXXXX.list")"
container_toc=''
created=false
cleanup() {
  if [[ "$created" == true ]]; then
    docker exec "$container" dropdb -U postgres --if-exists "$restore_db" >/dev/null || echo "Temporary database cleanup failed." >&2
  fi
  if [[ "$container_toc" =~ ^/tmp/erp4-restore-[A-Za-z0-9]{6}$ ]]; then
    docker exec "$container" rm -f -- "$container_toc" || echo "Temporary list cleanup failed." >&2
  fi
  rm -f -- "$archive" "$archive_key" "$toc"
  rmdir -- "$archive_dir"
}
trap cleanup EXIT
docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -v erp4_synthetic_guard=1 -U postgres -d postgres < scripts/fixtures/synthetic-backup-seed.sql
before="$(docker exec -i "$container" psql -X -qAt -v ON_ERROR_STOP=1 -v erp4_synthetic_guard=1 -U postgres -d postgres < scripts/fixtures/synthetic-backup-verify.sql)"
# The application backup includes public/private objects, Auth identities and the migration ledger.
# Supabase-managed realtime/storage services are outside this local application restore test.
docker exec "$container" pg_dump -U postgres -Fc --no-subscriptions --no-publications \
  --schema=public --schema=private --schema=auth --schema=supabase_migrations -d postgres \
  | node scripts/encrypted-archive.mjs encrypt "$archive"
test -s "$archive"
node scripts/encrypted-archive.mjs verify "$archive"
docker exec "$container" createdb -U postgres --template=template0 "$restore_db"
created=true
# A schema-filtered archive explicitly creates public. The fresh template0 database
# already has an empty public schema, so remove only that empty schema first.
docker exec "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$restore_db" -c 'DROP SCHEMA public;'
# Prepare the extension schema used by the application's SQL functions.
docker exec "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$restore_db" -c \
  'CREATE SCHEMA IF NOT EXISTS extensions; CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions; CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions; CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;'
# Managed realtime functions require superuser-only settings. The scoped archive
# restores application, Auth and ledger objects with their grants into this isolated database.
# Supabase-managed roles own default ACLs in auth and public. The local
# postgres role cannot restore their defaults. Preserve postgres-owned default
# ACLs and existing object grants; managed defaults require separate validation.
node scripts/encrypted-archive.mjs decrypt "$archive" \
  | docker exec -i "$container" sh -c 'pg_restore --list || exit $?; cat >/dev/null' \
  | awk '/^[0-9]+; [0-9]+ [0-9]+ DEFAULT ACL / && $NF != "postgres" { skipped++; next }
         { print }
         END { if (skipped) print "Skipped " skipped " managed default ACL entries." > "/dev/stderr" }' > "$toc"
container_toc="$(docker exec "$container" mktemp /tmp/erp4-restore-XXXXXX)"
if [[ ! "$container_toc" =~ ^/tmp/erp4-restore-[A-Za-z0-9]{6}$ ]]; then
  echo 'Unexpected temporary list path.' >&2
  exit 2
fi
docker cp "$toc" "$container:$container_toc"
node scripts/encrypted-archive.mjs decrypt "$archive" \
  | docker exec -i "$container" pg_restore -U postgres --exit-on-error --no-owner \
    --use-list "$container_toc" -d "$restore_db"
after="$(docker exec -i "$container" psql -X -qAt -v ON_ERROR_STOP=1 -v erp4_synthetic_guard=1 -U postgres -d "$restore_db" < scripts/fixtures/synthetic-backup-verify.sql)"
if [[ -z "$before" || "$before" != "$after" ]]; then
  echo 'Restored fixture or catalog fingerprint differs.' >&2
  exit 1
fi
# Validate the isolated restore diagnostic against the restored local database.
docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -v erp4_isolated_restore=1 \
  -U postgres -d "$restore_db" < docs/active/06_DATABASE/PTSAS_EDUCATION_SEED_RESTORE_READ_ONLY.sql
echo 'Encrypted synthetic local backup and restore passed for tenant relationships, migration ledger, RLS and policies.'
