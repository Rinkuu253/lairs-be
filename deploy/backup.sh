#!/bin/sh
# pg_dump harian ke /backups, menyimpan 14 file terbaru.
set -u
while true; do
  name="/backups/laris-$(date +%Y%m%d-%H%M).dump"
  if pg_dump -Fc -f "$name"; then
    echo "backup ok: $name"
  else
    echo "backup GAGAL" >&2
  fi
  ls -1t /backups/laris-*.dump 2>/dev/null | tail -n +15 | while read -r old; do
    unlink "$old"
  done
  sleep 86400
done
