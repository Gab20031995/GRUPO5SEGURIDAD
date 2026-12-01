# Proyecto II — Decisiones del equipo

Cada respuesta se registra aquí con un commit `docs(decisiones): ...`.

## Decididas

| # | Pregunta | Decisión | Fecha |
|---|---|---|---|
| D1 | ¿Repo/compose nuevo o sobre el del Proyecto I? | Sobre el repo del P-I (`GRUPO5SEGURIDAD`), en la rama `proyecto-ii`. GLPI se integra al mismo `docker-compose.yml` | 2026-11-30 |
| D9 | Repositorio remoto | `https://github.com/Gab20031995/GRUPO5SEGURIDAD` | 2026-11-30 |

## Aplicado en la rama (revisar)

| Tema | Qué se hizo | Por qué |
|---|---|---|
| Red | `glpi` y `glpi-db` en `nutrianimales-net` (interna), IPs .50/.51, sin puertos | Mismo hardening #3/#4 del P-I |
| Acceso | GLPI en `https://localhost:8445/` por Nginx | La CSP estricta de 8443 rompe GLPI; servidor propio con headers propios |
| Volúmenes | Volúmenes con nombre (`glpi_data`, `glpi_db`) en lugar de `./data` | Las imágenes corren como www-data/mysql; evita problemas de permisos |
| Webhook | `script/hash_sshd.sh` usa HTTPS + `X-Webhook-Token` | Igual que `host-monitor/monitor_host.sh` |
| Ruta | `script/` (singular) además de `scripts/` del P-I | Es la ruta exacta que pide el enunciado: `script/hash_sshd.sh` |

## Pendientes

| # | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D2 | ¿En qué máquina corre la demo? | Windows+WSL2 (donde se validó el P-I) · Mac · VM | WSL2: ya está validado. **Nota:** `scripts/setup.sh` usa `sed -i` de GNU y falla en macOS |
| D3 | ¿Qué `sshd_config` se monitorea? | (a) El del host WSL/Linux · (b) contenedor `nutrianimales-srv01` con OpenSSH | (a) si la demo es en WSL: es real y ya existe; editar requiere `sudo` |
| D4 | Versión de GLPI | 11.0.x · 10.0.x | Fijar `GLPI_VERSION` a la 11.0.x vigente en la semana 1 |
| D5 | ¿Dónde se guarda la línea base del hash? | Static data de N8N · tabla en PostgreSQL (esquema `monitor`) · campo del activo en GLPI | Campo/nota del activo en GLPI: evidencia directa de A.8.9 |
| D6 | ¿Cómo sabe N8N que un Change aprobado cubre este cambio? | Categoría + activo vinculado · palabra clave en el título · ventana de tiempo | Change aprobado, vinculado al activo `nutrianimales-srv01`, categoría "Configuración SSH" |
| D7 | ¿Cómo se dispara C3? | Schedule en el mismo workflow · workflow aparte | Schedule cada 5 min en el mismo `n8n_workflow.json` |
| D8 | Telegram | Reusar bot y credencial "Telegram Bot NutriAnimales" del P-I · bot nuevo | Reusar |
| D10 | Ramas | Todo en `proyecto-ii` y merge al final · rama por requerimiento | `proyecto-ii` como base; ramas cortas por requerimiento si trabajan en paralelo |
| D11 | Documentos .docx/.xlsx | Fuente en Markdown y exportar al final · editar Office directo | Markdown + exportar |
| D12 | Integrantes y reparto | — | Un responsable por requerimiento (R1–R6) |
| D13 | ¿Cómo se construye el flujo de N8N? | Generado con Python como en el P-I (`generar_flujos.py`) · armado a mano en el editor y exportado | Generado: reproducible y con diff legible; se exporta también como `n8n_workflow.json` |
