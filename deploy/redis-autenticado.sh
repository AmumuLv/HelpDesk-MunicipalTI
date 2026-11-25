#!/bin/sh
set -eu
password=$(cat /run/secrets/redis_password)
case "$password" in
  ''|CAMBIAR*|*[!A-Za-z0-9]*) echo 'Secreto inválido de Redis' >&2; exit 1;;
esac
if [ "${#password}" -lt 32 ]; then
  echo 'El secreto de Redis debe tener al menos 32 caracteres' >&2
  exit 1
fi
umask 077
printf 'appendonly yes\nsave 60 1\nrequirepass %s\n' "$password" > /tmp/redis.conf
exec redis-server /tmp/redis.conf
