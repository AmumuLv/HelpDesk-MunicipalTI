#!/bin/sh
set -eu
umask 077
key=$(cat /run/secrets/mongo_keyfile)
case "$key" in
  ''|*[!A-Za-z0-9+/=]*) echo 'Formato inválido del keyFile de MongoDB' >&2; exit 1;;
esac
if [ "${#key}" -lt 64 ] || [ "${#key}" -gt 1024 ]; then
  echo 'Longitud inválida del keyFile de MongoDB' >&2
  exit 1
fi
printf '%s\n' "$key" > /tmp/mongo-keyfile
exec mongod --replSet rs0 --keyFile /tmp/mongo-keyfile --noscripting \
  --bind_ip_all --port 27017 --wiredTigerCacheSizeGB 0.5
