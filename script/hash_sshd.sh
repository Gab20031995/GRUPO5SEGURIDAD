#!/usr/bin/env bash
# =====================================================================
#  hash_sshd.sh — Proyecto II · alertas C1 (A.8.9) y C2 (A.8.32)
#  Calcula el SHA-256 de sshd_config y lo envía al webhook de N8N, que
#  compara contra la línea base y gestiona el incidente en GLPI.
#
#  JSON enviado (formato del enunciado):
#    {"hash_sshd":"<sha256>","timestamp":"2026-12-10T10:00:00Z","host":"nutrianimales-srv01"}
#
#  Uso:   ./script/hash_sshd.sh
#  Cron:  */5 * * * * /ruta/repo/script/hash_sshd.sh >> /ruta/repo/script/hash_sshd.log 2>&1
#
#  Variables leídas del .env del proyecto (solo estas, no se carga todo):
#    MONITOR_WEBHOOK_TOKEN  token compartido con N8N (header X-Webhook-Token)
#    SSHD_CONFIG_PATH       def. srv01/conf/sshd_config (contenedor nutrianimales-srv01)
#    HOST_ID                def. nutrianimales-srv01
#    HASH_WEBHOOK_URL       def. https://localhost:8443/webhook/hash-sshd
# =====================================================================
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$DIR/../.env"

leer_env() {  # leer_env VARIABLE -> valor en .env (vacío si no existe)
  [[ -f "$ENV_FILE" ]] || return 0
  grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- || true
}

WEBHOOK_TOKEN="${MONITOR_WEBHOOK_TOKEN:-$(leer_env MONITOR_WEBHOOK_TOKEN)}"
SSHD_CONFIG_PATH="${SSHD_CONFIG_PATH:-$(leer_env SSHD_CONFIG_PATH)}"
SSHD_CONFIG_PATH="${SSHD_CONFIG_PATH:-$DIR/../srv01/conf/sshd_config}"
HOST_ID="${HOST_ID:-$(leer_env HOST_ID)}"
HOST_ID="${HOST_ID:-nutrianimales-srv01}"
HASH_WEBHOOK_URL="${HASH_WEBHOOK_URL:-$(leer_env HASH_WEBHOOK_URL)}"
HASH_WEBHOOK_URL="${HASH_WEBHOOK_URL:-https://localhost:8443/webhook/hash-sshd}"

if [[ ! -r "$SSHD_CONFIG_PATH" ]]; then
  echo "[$(date '+%F %T')] ERROR: no se puede leer $SSHD_CONFIG_PATH" >&2
  exit 1
fi
if [[ -z "$WEBHOOK_TOKEN" ]]; then
  echo "[$(date '+%F %T')] ERROR: falta MONITOR_WEBHOOK_TOKEN en .env" >&2
  exit 1
fi

# sha256sum (Linux/WSL) o shasum (macOS)
if command -v sha256sum >/dev/null 2>&1; then
  HASH="$(sha256sum "$SSHD_CONFIG_PATH" | cut -d' ' -f1)"
else
  HASH="$(shasum -a 256 "$SSHD_CONFIG_PATH" | cut -d' ' -f1)"
fi
TIMESTAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
PAYLOAD=$(printf '{"hash_sshd":"%s","timestamp":"%s","host":"%s"}' "$HASH" "$TIMESTAMP" "$HOST_ID")

echo "[$(date '+%F %T')] host=$HOST_ID hash=$HASH"

# -k: certificado autofirmado de Nginx (hardening #9)
# --fail: un 401/403 (token incorrecto) o 5xx cuenta como error
if curl -sS -k --fail -m 10 -X POST "$HASH_WEBHOOK_URL" \
     -H "Content-Type: application/json" \
     -H "X-Webhook-Token: $WEBHOOK_TOKEN" \
     -d "$PAYLOAD" >/dev/null; then
  echo "[$(date '+%F %T')] enviado a N8N"
else
  echo "[$(date '+%F %T')] ERROR enviando a N8N ($HASH_WEBHOOK_URL)" >&2
  exit 2
fi
