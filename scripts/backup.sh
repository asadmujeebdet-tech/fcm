#!/usr/bin/env bash
# Run on a trusted backup host with matching PostgreSQL client tools and age.
set -euo pipefail
umask 077
: "${BACKUP_DIR:?Set BACKUP_DIR outside the checkout}"
: "${BACKUP_RECIPIENT:?Set an age public recipient}"
: "${PGHOST:?Set PGHOST, PGDATABASE and PGUSER. Authenticate through PGPASSFILE}"
: "${PGDATABASE:?Set PGDATABASE}"
: "${PGUSER:?Set PGUSER}"
export PGSSLMODE="${PGSSLMODE:-verify-full}"
mkdir -p "$BACKUP_DIR"
work=$(mktemp -d "$BACKUP_DIR/.snapshot-XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
pg_dump --schema=public --format=custom --no-owner --no-privileges --file="$work/public.dump"
pg_restore --list "$work/public.dump" >/dev/null
age --encrypt --recipient "$BACKUP_RECIPIENT" --output "$work/output.age" "$work/public.dump"
target="$BACKUP_DIR/fcm-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
mv -n "$work/output.age" "$target"
test ! -e "$work/output.age"
printf 'Backup written to %s\n' "$target"
