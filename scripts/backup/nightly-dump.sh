#!/usr/bin/env bash
# Dumps the production database, proves the dump restores, encrypts it and
# uploads it to the private backup bucket. Run by .github/workflows/nightly-backup.yml.
#
# The repository is PUBLIC and so are its Actions logs. Nothing this script
# prints may reveal hosts, bucket names, row counts or data: tool output goes to
# a private file that dies with the runner, and only the failing stage is
# reported. Restore errors in particular can quote row contents.
#
# Read-only on production: BACKUP_DATABASE_URL belongs to a role that can only
# SELECT (see infra/backup/README.md).
#
# Requires: docker, age, aws (already holding credentials that can PutObject).
set -euo pipefail

: "${BACKUP_DATABASE_URL:?is not set}"    # direct (non-pooler) endpoint
: "${BACKUP_AGE_RECIPIENT:?is not set}"   # age PUBLIC key; the private one never leaves Manu
: "${BACKUP_S3_BUCKET:?is not set}"

# Keep the major version equal to production's: an older pg_dump is refused and
# a newer one emits settings the server does not know.
PG_IMAGE="${PG_IMAGE:-postgres:15-alpine}"
CHECK_CONTAINER="acs-nightly-check-$$"

umask 077
WORK="$(mktemp -d)"
LOG="$WORK/output.log"
STAGE="start"

# Always remove the plaintext dump and the scratch database.
cleanup() {
  local code=$?
  docker rm -fv "$CHECK_CONTAINER" >/dev/null 2>&1 || true
  if [[ $code -ne 0 ]]; then
    echo "::error::Nightly backup failed at stage: $STAGE. Run scripts/backup/nightly-dump.sh locally to see why."
    # Full output only on a private terminal, never in the public Actions log.
    if [[ -z "${GITHUB_ACTIONS:-}" && -f "$LOG" ]]; then cat "$LOG" >&2; fi
  fi
  rm -rf "$WORK"
}
trap cleanup EXIT

stage() {
  STAGE="$1"
  echo "→ $STAGE"
}

# Runs one query against the scratch database and prints the bare value.
check_sql() {
  docker exec "$CHECK_CONTAINER" psql -U postgres -d check -tAc "$1" 2>>"$LOG"
}

stage "dump"
# The URL travels through the environment, so it never shows up in the host's
# process list.
docker run --rm -e BACKUP_DATABASE_URL "$PG_IMAGE" \
  sh -c 'exec pg_dump "$BACKUP_DATABASE_URL" -Fc --no-owner --no-privileges' \
  > "$WORK/acs.dump" 2>>"$LOG"

stage "restore check"
docker run -d --name "$CHECK_CONTAINER" --network none \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 16)" "$PG_IMAGE" >/dev/null 2>>"$LOG"
# Probe over TCP: the image's first-run init server only listens on the socket,
# so a socket probe can succeed just before that server shuts down.
for _ in $(seq 1 60); do
  docker exec "$CHECK_CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres && break
  sleep 1
done
docker exec "$CHECK_CONTAINER" createdb -U postgres check >>"$LOG" 2>&1
docker exec -i "$CHECK_CONTAINER" pg_restore -U postgres -d check \
  --no-owner --no-acl --exit-on-error < "$WORK/acs.dump" >>"$LOG" 2>&1

# An empty database also dumps and restores cleanly, so check for content.
for table in tenants holder_types holders '"user"'; do
  [[ "$(check_sql "SELECT EXISTS (SELECT 1 FROM $table)")" == "t" ]] || {
    STAGE="restore check (a core table is empty)"
    exit 1
  }
done

stage "encrypt"
age -r "$BACKUP_AGE_RECIPIENT" -o "$WORK/acs.dump.age" "$WORK/acs.dump" 2>>"$LOG"

stage "upload"
aws s3 cp "$WORK/acs.dump.age" \
  "s3://$BACKUP_S3_BUCKET/db/acs-$(date -u +%Y%m%dT%H%M%SZ).dump.age" \
  --only-show-errors >>"$LOG" 2>&1

echo "Backup restored, encrypted and uploaded."
