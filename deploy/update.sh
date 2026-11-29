#!/bin/sh
# Tarik kode terbaru dan jalankan ulang. Pakai dari folder deploy/: ./update.sh
set -eu
cd "$(dirname "$0")"
git pull --ff-only
docker compose up -d --build --remove-orphans
docker image prune -f
docker compose ps
