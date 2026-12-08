# Proyecto II — Decisiones del equipo

Cada respuesta se registra aquí con un commit `docs(decisiones): ...`.

## Decididas

| # | Pregunta | Decisión | Fecha |
|---|---|---|---|
| D1 | ¿Repo/compose nuevo o sobre el del Proyecto I? | Sobre el repo del P-I (`GRUPO5SEGURIDAD`), en la rama `proyecto-ii`. GLPI se integra al mismo `docker-compose.yml` | 2026-11-30 |
| D9 | Repositorio remoto | `https://github.com/Gab20031995/GRUPO5SEGURIDAD` | 2026-11-30 |
| D2 | ¿En qué plataforma se trabaja? | Todas: el equipo usa macOS, Windows+WSL2 y Linux. Todo debe funcionar en las tres (`setup.sh` portable, `.gitattributes` con LF) | 2026-11-30 |
| D3 | ¿Qué `sshd_config` se monitorea? | Contenedor SSH dedicado `nutrianimales-srv01` (`srv01/`), config en `srv01/conf/sshd_config` | 2026-11-30 |
| D5 | ¿Dónde se guarda la línea base del hash? | Como dice el README del P-I: en PostgreSQL, esquema `monitor` (`monitor.hash_sshd`, patrón de `hash_archivos`). Los secretos siguen en `.env` | 2026-11-30 |
| D12 | Integrantes | Malena, Guadalupe, Gabriel, Fabián y Guillermo. Reparto por requerimiento: pendiente | 2026-11-30 |
| D4 | Versión de GLPI | 11.0.14 fijada en `GLPI_VERSION` (probada de punta a punta) | 2026-12-07 |
| D6 | ¿Cómo sabe N8N que un Change aprobado cubre el cambio? | Change **vinculado al activo** nutrianimales-srv01 con validación aceptada (3) o estado Aceptado (7), no cerrado/rechazado/cancelado. Con Change aprobado: C1 informativa sin incidente | 2026-12-07 |
| D7 | ¿Cómo se dispara C3? | Schedule cada 5 min en el mismo flujo; umbral en `monitor.config` (`c3_umbral_minutos`, 60; se baja para la demo) | 2026-12-07 |
| D8 | Telegram | Se reusan el bot y la credencial del Proyecto I | 2026-12-07 |
| D11 | Documentos | Generados desde `docs/fuente/generar_docs.js` (.docx) y un script de openpyxl (.xlsx); campos `[COMPLETAR]` para datos reales | 2026-12-07 |
| D13 | Flujo de N8N | Generado con `n8n/generar_flujo_glpi.py`; se exporta también como `n8n_workflow.json` | 2026-12-07 |

## Aplicado en la rama (revisar)

| Tema | Qué se hizo | Por qué |
|---|---|---|
| Red | `glpi` y `glpi-db` en `nutrianimales-net` (interna), IPs .50/.51, sin puertos | Mismo hardening #3/#4 del P-I |
| Acceso | GLPI en `https://localhost:8445/` por Nginx | La CSP estricta de 8443 rompe GLPI; servidor propio con headers propios |
| Clasificación | Regla de GLPI: título con sshd_config O categoría Configuración SSH → categoría, SLA crítico y prioridad mayor | N8N no necesita IDs internos de GLPI |
| Volúmenes | Volúmenes con nombre (`glpi_data`, `glpi_db`) en lugar de `./data` | Las imágenes corren como www-data/mysql; evita problemas de permisos |
| Webhook | `script/hash_sshd.sh` usa HTTPS + `X-Webhook-Token` | Igual que `host-monitor/monitor_host.sh` |
| Ruta | `script/` (singular) además de `scripts/` del P-I | Es la ruta exacta que pide el enunciado: `script/hash_sshd.sh` |
| BD existente | `postgres/init/08_proyecto2_sshd.sql` solo corre al crear la BD | En una BD ya creada se aplica a mano (comando en el encabezado del archivo) |
| SSH | `srv01` sin puertos publicados, solo en la red interna | Es el activo vigilado, no un punto de acceso |

## Pendientes

| # | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D10 | Ramas | Todo en `proyecto-ii` y merge al final · rama por requerimiento | `proyecto-ii` como base; ramas cortas por requerimiento si trabajan en paralelo |
| D12b | ¿Quién es responsable de cada requerimiento? | Ver propuesta abajo | Un responsable por requerimiento |

## Propuesta de reparto (D12b, para discutir)

| Requerimiento | Peso en rúbrica | Responsable |
|---|---|---|
| R1 Núcleo documental SGSI (documento base, política de cambios, riesgos) | 25 % (con R2 y R6) | _por definir_ |
| R2 SoA con los 4 controles | ↑ | _por definir_ |
| R3 ITIL 4 en GLPI (CMDB, SLA, problemas, cambios, API) | 25 % | _por definir_ |
| R4 Automatización N8N + alertas C1–C3 | 20 % | _por definir_ |
| R5 Estudio de caso (5 pasos con evidencia y tiempos) | 30 % | _por definir_ |
| R6 Auditoría interna (2 no conformidades en GLPI) + informe final | ↑ con R1 | _por definir_ |
