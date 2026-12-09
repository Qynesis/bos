#!/bin/sh
# Restores a database backup made by backup.sh. Run on the VPS from the repository folder:
#   ./deploy/docker/compose.sh stop app cron
#   ./deploy/docker/compose.sh run --rm --entrypoint sh backup /deploy/restore.sh /backups/db/bos-YYYYMMDD-HHMM.dump
#   ./deploy/docker/compose.sh up -d
# Files: stop rustfs, then extract a files-*.tar.gz into the s3data volume (see the comment at the end).
# This REPLACES the current database. Make a fresh backup first if the current data matters.
set -eu
file="${1:?give the .dump file to restore}"
export PGHOST=postgres PGUSER=bos PGPASSWORD="$BOS_DB_PASSWORD"
[ -f "$file" ] || { echo "No such file: $file"; exit 1; }
echo "Restoring $file into database bos (the current data will be replaced)..."
psql -d postgres -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'bos' AND pid <> pg_backend_pid();" >/dev/null
psql -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS bos;" -c "CREATE DATABASE bos OWNER bos;"
pg_restore -d bos --no-owner --role=bos --exit-on-error "$file"
echo "Done. Start the app again: ./deploy/docker/compose.sh up -d"
# Files:
#   ./deploy/docker/compose.sh stop rustfs
#   docker run --rm -v qynesis-bos_s3data:/data -v "$PWD/backups:/backups:ro" alpine \
#     sh -c 'rm -rf /data/* && tar -xzf /backups/files/files-YYYYMMDD-HHMM.tar.gz -C /data'
#   ./deploy/docker/compose.sh up -d
