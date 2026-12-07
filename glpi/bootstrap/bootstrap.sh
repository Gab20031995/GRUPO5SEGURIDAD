#!/usr/bin/env bash
# =====================================================================
#  bootstrap.sh — Proyecto II · deja GLPI configurado para la exposición
#  Uso (desde la raíz del repo, con el stack arriba):
#     ./glpi/bootstrap/bootstrap.sh                 # primera vez
#     ./glpi/bootstrap/bootstrap.sh --regenerar-tokens
#
#  1. Activa la API REST, la zona horaria de Costa Rica y la URL pública.
#  2. Ejecuta glpi_bootstrap.php dentro del contenedor (CMDB, SLA, regla,
#     categoría, usuarios, cliente de API).
#  3. Escribe GLPI_APP_TOKEN y GLPI_USER_TOKEN en .env.
#  Compatible con macOS, Linux y WSL2.
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ -f .env ]] || { echo "Falta .env (ejecute antes ./scripts/setup.sh)"; exit 1; }

leer_env() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }
sed_i() { sed -i.bak "$1" "$2" && rm -f "$2.bak"; }

DC="docker compose"
CONSOLE="$DC exec -T glpi php bin/console"
ROOT_PW="$(leer_env GLPI_DB_ROOT_PASSWORD)"
DB_USER="$(leer_env GLPI_DB_USER)"

echo "== Esperando a que GLPI termine la instalación automática..."
for i in $(seq 1 60); do
  if $CONSOLE db:check --quiet >/dev/null 2>&1; then break; fi
  sleep 5
  [[ $i == 60 ]] && { echo "GLPI no respondió en 5 min: revise 'docker compose logs glpi'"; exit 1; }
done

echo "== Zona horaria (MySQL + GLPI)"
$DC exec -T glpi-db mysql -uroot -p"$ROOT_PW" -e \
  "GRANT SELECT ON mysql.time_zone_name TO '${DB_USER}'@'%'; FLUSH PRIVILEGES;" 2>/dev/null
$CONSOLE database:enable_timezones --no-interaction >/dev/null 2>&1 || true
$CONSOLE config:set timezone America/Costa_Rica >/dev/null

echo "== API REST"
$CONSOLE config:set enable_api 1 >/dev/null
$CONSOLE config:set enable_api_login_credentials 1 >/dev/null
$CONSOLE config:set enable_api_login_external_token 1 >/dev/null
$CONSOLE config:set url_base "https://localhost:8445" >/dev/null
$CONSOLE config:set url_base_api "https://localhost:8445/apirest.php" >/dev/null

echo "== Configuración de ITIL / CMDB / SLA / usuarios"
ADMIN_PASS="${GLPI_ADMIN_PASS:-glpi}"
GRUPO_PASS="$(leer_env GLPI_GRUPO_PASSWORD)"
APROB_PASS="$(leer_env GLPI_APROBADOR_PASSWORD)"
SALIDA="$($DC exec -T glpi php /opt/bootstrap/glpi_bootstrap.php \
  --admin-user=glpi --admin-pass="$ADMIN_PASS" \
  ${GRUPO_PASS:+--grupo-pass="$GRUPO_PASS"} ${APROB_PASS:+--aprobador-pass="$APROB_PASS"} "$@")"
echo "$SALIDA" | grep -v '^IDS_JSON=' | grep -v 'GLPI_APP_TOKEN=\|GLPI_USER_TOKEN='

APP="$(echo "$SALIDA" | sed -n 's/^ *GLPI_APP_TOKEN=//p')"
USR="$(echo "$SALIDA" | sed -n 's/^ *GLPI_USER_TOKEN=//p')"
if [[ "$APP" =~ ^[A-Za-z0-9]{40}$ && "$USR" =~ ^[A-Za-z0-9]{40}$ ]]; then
  sed_i "s|^GLPI_APP_TOKEN=.*|GLPI_APP_TOKEN=$APP|" .env
  sed_i "s|^GLPI_USER_TOKEN=.*|GLPI_USER_TOKEN=$USR|" .env
  echo
  echo "Tokens guardados en .env (GLPI_APP_TOKEN / GLPI_USER_TOKEN)."
  echo "Siguiente paso: crear en N8N la credencial 'GLPI API NutriAnimales' (README, Proyecto II, paso 5)."
else
  echo
  echo "Los tokens ya existían y GLPI no permite leerlos de nuevo (están cifrados)."
  echo "Si no los tiene en .env: ./glpi/bootstrap/bootstrap.sh --regenerar-tokens"
fi
echo
echo "IMPORTANTE: cambie la contraseña del usuario 'glpi' (Super-Admin por defecto)."
