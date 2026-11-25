#!/usr/bin/env bash
# Respaldo programado exclusivo de MongoDB. La copia integral es otro flujo.
set -euo pipefail
umask 077

BACKUP_DIR="${BACKUP_DIR:-/data/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
RUN_HOUR="${BACKUP_CRON_HOUR:-2}"
if [[ ! "$RETENTION_DAYS" =~ ^[1-9][0-9]*$ || ! "$RUN_HOUR" =~ ^(0|[1-9]|1[0-9]|2[0-3])$ ]]; then
  echo "ERROR: revisa la hora y retención del respaldo" >&2
  exit 1
fi

conexion=()
if [[ -n "${MONGO_BACKUP_CONFIG:-}" ]]; then
  if [[ ! -s "$MONGO_BACKUP_CONFIG" ]]; then
    echo "ERROR: falta el archivo de credenciales de mongodump" >&2
    exit 1
  fi
  conexion=(--config="$MONGO_BACKUP_CONFIG" --oplog)
else
  conexion=(--uri="${MONGO_URI:-mongodb://mongo:27017/?replicaSet=rs0}")
fi
mkdir -p "$BACKUP_DIR"

log() { echo "[backup $(date -u '+%Y-%m-%dT%H:%M:%SZ')] $*"; }

run_backup() {
  local stamp temporal destino
  stamp="$(date -u '+%Y%m%d-%H%M%S')"
  destino="$BACKUP_DIR/respaldo-${stamp}.gz"
  temporal="$(mktemp "$BACKUP_DIR/.respaldo-XXXXXXXX")" || return 1

  # No mostrar stderr de las Database Tools: puede contener información de conexión.
  if ! mongodump "${conexion[@]}" --archive="$temporal" --gzip >/dev/null 2>&1 ||
     ! gzip -t "$temporal" || [[ "$(gzip -dc "$temporal" | wc -c)" -eq 0 ]] ||
     ! mv -T -n "$temporal" "$destino" || [[ -e "$temporal" ]]; then
    rm -f -- "$temporal"
    log "ERROR: el volcado falló o no se pudo publicar" >&2
    return 1
  fi

  printf '%s\n' "$stamp" > "$BACKUP_DIR/ultimo-respaldo.txt" || return 1
  log "Respaldo de MongoDB: $(du -h "$destino" | cut -f1)"
  find "$BACKUP_DIR" -maxdepth 1 -name 'respaldo-*.gz' -type f -mtime "+$RETENTION_DAYS" -print -delete
}

if [[ "${1:-}" == --una-vez ]]; then
  run_backup
  exit
fi

log "Planificado a las ${RUN_HOUR}:00 UTC (retención de ${RETENTION_DAYS} días)"
while true; do
  today="$(date -u '+%Y%m%d')"
  last="$(cat "$BACKUP_DIR/ultimo-respaldo.txt" 2>/dev/null || true)"
  if [[ "$(date -u '+%-H')" -ge "$RUN_HOUR" && "$last" != "$today"-* ]]; then
    run_backup || log "ERROR: el próximo ciclo reintentará el respaldo" >&2
  fi
  sleep 300
done
