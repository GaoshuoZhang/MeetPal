#!/usr/bin/env bash
set -euo pipefail
cd /srv/meetpal
umask 077
stamp=$(date -u +%Y%m%dT%H%M%SZ)
target="backups/meetpal-$stamp"
mkdir "$target"
docker exec meetpal-mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump -u woolai --single-transaction --no-tablespaces --hex-blob woolai' | gzip > "$target/database.sql.gz"
cp shared/.env "$target/environment.env"
cp shared/api.env "$target/api.env"
cp deploy/release.env "$target/release.env"
cp deploy/compose.production.yaml deploy/meetpal.nginx.conf "$target/"
sha256sum "$target/database.sql.gz" > "$target/database.sha256"
printf 'Backup created: %s\n' "$target"
