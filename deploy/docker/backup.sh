#!/bin/sh
# Nightly backups, run by the `backup` service in compose.yaml.
#   - database: pg_dump custom format  -> /backups/db/bos-YYYYMMDD-HHMM.dump
#   - files:    the RustFS data folder  -> /backups/files/files-YYYYMMDD-HHMM.tar.gz (mounted read-only)
# Keeps BOS_BACKUP_KEEP_DAYS days (default 14). Records the result in system_settings so Settings -> System shows it.
# Copy /backups off the server regularly (rsync, rclone, a provider snapshot): a backup on the same disk is not enough.
# Restore: see deploy/docker/restore.sh. Back up right now: ./deploy/docker/compose.sh run --rm -e BOS_BACKUP_ONCE=1 backup
set -u
KEEP_DAYS="${BOS_BACKUP_KEEP_DAYS:-14}"
HOUR="${BOS_BACKUP_HOUR:-3}"   # local hour (TZ) to run; also runs at start when the last backup is over a day old
export PGHOST="${PGHOST:-postgres}" PGUSER="${PGUSER:-bos}" PGDATABASE="${PGDATABASE:-bos}" PGPASSWORD="$BOS_DB_PASSWORD"
mkdir -p /backups/db /backups/files

record() { # $1 = json
  psql -q -v ON_ERROR_STOP=1 -c "INSERT INTO system_settings (key, value, updated_at) VALUES ('backup.lastRun', '$1'::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();" >/dev/null 2>&1 || echo "[backup] could not record status"
}

run_backup() {
  stamp="$(date +%Y%m%d-%H%M)"
  db_file="/backups/db/bos-$stamp.dump"
  files_file="/backups/files/files-$stamp.tar.gz"
  echo "[backup] starting $stamp"
  if ! pg_dump -Fc -Z 6 -f "$db_file.part"; then
    rm -f "$db_file.part"
    record "{\"at\":\"$(date -Iseconds)\",\"ok\":false,\"error\":\"pg_dump failed\"}"
    echo "[backup] database dump FAILED"
    return 1
  fi
  mv "$db_file.part" "$db_file"
  files_ok=true
  if [ -d /s3data ]; then
    tar -czf "$files_file.part" -C /s3data . 2>/dev/null && mv "$files_file.part" "$files_file" || { rm -f "$files_file.part"; files_ok=false; }
  fi
  find /backups/db -name 'bos-*.dump' -mtime +"$KEEP_DAYS" -delete
  find /backups/files -name 'files-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
  db_bytes=$(wc -c < "$db_file" | tr -d ' ')
  files_bytes=$( [ -f "$files_file" ] && wc -c < "$files_file" | tr -d ' ' || echo 0)
  count=$(ls /backups/db/*.dump 2>/dev/null | wc -l | tr -d ' ')
  err=""
  [ "$files_ok" = true ] || err=',"error":"file archive failed"'
  record "{\"at\":\"$(date -Iseconds)\",\"ok\":$files_ok,\"database\":\"$(basename "$db_file")\",\"databaseBytes\":$db_bytes,\"filesBytes\":$files_bytes,\"kept\":$count,\"keepDays\":$KEEP_DAYS$err}"
  echo "[backup] done: $db_file ($db_bytes bytes), files $files_bytes bytes, $count database backups kept"
}

# Wait for the database to accept connections.
until pg_isready -q; do sleep 5; done

if [ "${BOS_BACKUP_ONCE:-}" = 1 ]; then run_backup; exit $?; fi

last_day=""
latest=$(ls -t /backups/db/*.dump 2>/dev/null | head -1)
if [ -z "$latest" ] || [ -n "$(find "$latest" -mmin +1440 2>/dev/null)" ]; then
  run_backup && last_day="$(date +%Y%m%d)"
fi
while true; do
  today="$(date +%Y%m%d)"
  if [ "$(date +%-H)" -ge "$HOUR" ] && [ "$today" != "$last_day" ]; then
    run_backup && last_day="$today"
  fi
  sleep 600
done
