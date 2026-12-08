# Proyecto II — Guion de la exposición (14 de diciembre de 2026)

Sigue el **flujo de revisión de 12 pasos** del enunciado, en ese orden.
Regla de oro del docente: *si no se puede mostrar en la pantalla de GLPI, no cuenta.*

## A. Preparación (el día anterior y 1 hora antes)

- [ ] Stack arriba: `docker compose ps` → todos `running`/`healthy` (incluye `nutri_glpi`, `nutri_glpi_db`, `nutrianimales-srv01`).
- [ ] `./glpi/bootstrap/bootstrap.sh` ya corrido; tokens en `.env` y en la credencial **GLPI API NutriAnimales** de N8N.
- [ ] Flujo `n8n_workflow.json` importado, con credenciales y **activo**.
- [ ] `srv01/conf/sshd_config` limpio: `git status srv01` sin cambios.
- [ ] Línea base registrada (`./script/hash_sshd.sh` → mensaje "Línea base registrada").
- [ ] No hay incidentes de sshd abiertos de ensayos: en GLPI, cerrar los de prueba.
- [ ] **No queda ningún Change aprobado sin ejecutar** vinculado a nutrianimales-srv01: los de los ensayos deben estar en estado *Aplicado* o *Cerrado*. Si queda uno aprobado, N8N interpreta el cambio de la demo como autorizado y solo envía una C1 informativa (no crea incidente ni C2).
- [ ] Umbral de C3 bajado a 2 min **solo si** se va a mostrar C3 en vivo (ver paso 11).
- [ ] Telegram abierto en la pantalla compartida; GLPI en `https://localhost:8445` con `grupo5`; otra pestaña privada con `aprobador.ti`.
- [ ] Reloj visible (las capturas deben mostrar la hora).

**Roles sugeridos** (cinco integrantes): presentador · operador de la terminal · operador de GLPI (`grupo5`) · aprobador (`aprobador.ti`) · auditor/capturas.
[COMPLETAR: asignar nombres]

## B. Recorrido de 12 pasos

| # | Qué se hace | Cómo | Qué debe verse |
|---|---|---|---|
| 1 | Abrir GLPI con el usuario del grupo | `https://localhost:8445` → `grupo5` | Dashboard sin errores |
| 2 | Revisar la CMDB | Activos › Computadoras › **nutrianimales-srv01** → pestañas **Virtualización** (7 contenedores) y **Appliances** (Stack Docker NutriAnimales) | Servidor, contenedores y relación (A.5.9) |
| 3 | Revisar el SLA | Configuración › Niveles de servicio › **SLM NutriAnimales** → "SLA Crítico - resolución 1 hora"; Administración › Reglas › Reglas de negocio para tickets → "Incidentes de sshd_config" | SLA de 1 h aplicado a la categoría Seguridad › Configuración SSH |
| 4 | Simular el cambio | `sed -i.bak 's/^PermitRootLogin no/PermitRootLogin yes/' srv01/conf/sshd_config && rm srv01/conf/sshd_config.bak` → `git diff srv01` → `./script/hash_sshd.sh` | En segundos: **C1** y **C2** en Telegram con hora y número de ticket |
| 5 | Verificar el incidente automático | Asistencia › Tickets → "[C1][C2] Cambio no autorizado en sshd_config" → pestaña **SLA** y descripción | Hash detectado y de línea base, prioridad Mayor, SLA crítico, fecha de apertura, activo vinculado |
| 6 | Verificar C2 en GLPI | En el mismo ticket, seguimiento **"Verificación C2"** | "No existe un Change aprobado vinculado a nutrianimales-srv01" |
| 7 | Crear y aprobar el Change | Con `grupo5`: Asistencia › Cambios › Crear: título "Revertir PermitRootLogin…", categoría Seguridad › Configuración SSH, pestañas **Análisis** (impacto) y **Planes** (despliegue y **reversión**); **Elementos** → nutrianimales-srv01; **Tickets** → vincular el incidente; **Aprobaciones** → solicitar a `aprobador.ti`. Con `aprobador.ti`: aprobar | Change con aprobador, fecha de aprobación, estado aprobado (A.8.32) |
| 8 | Revertir y volver a correr el script | `git checkout -- srv01/conf/sshd_config && docker compose restart srv01` → `./script/hash_sshd.sh` | Hash = línea base |
| 9 | Verificar el cierre automático | Abrir el incidente | Estado **Cerrado**, seguimiento y solución de N8N; Telegram "Incidente cerrado… dentro del SLA" |
| 10 | Verificar el problema | Asistencia › Problemas → "Causa raíz: cambio no autorizado…" → pestaña **Tickets** | Vinculado al incidente, con síntomas, causa e impacto |
| 11 | Verificar C3 | Opción A (en vivo): antes del paso 4 bajar el umbral a 2 min y dejar pasar ≥ 5 min antes del paso 8. Opción B: mostrar la captura de C3 del ensayo. | **C3** en Telegram con hora y ticket; seguimiento C3 en el ticket |
| 12 | Cierre del recorrido | Incidente → línea de tiempo (Historial) | Creación (n8n-svc), C2, [C3], Change aprobado vinculado, hash restaurado, solución, cierre — con horas |

Al terminar: marcar el Change como **aplicado** ("ejecutado") y volver el umbral de C3 a 60:
`docker compose exec -T -u postgres postgres psql -U postgres -d nutrianimales_db -c "UPDATE monitor.config SET valor='60' WHERE clave='c3_umbral_minutos';"`

## C. Comandos para el umbral de C3

```bash
# Bajar a 2 minutos (el flujo revisa cada 5 min: C3 llega entre 2 y 7 min después de abrir el incidente)
docker compose exec -T -u postgres postgres psql -U postgres -d nutrianimales_db \
  -c "UPDATE monitor.config SET valor='2' WHERE clave='c3_umbral_minutos';"
```

## D. Auditoría (después del estudio de caso, antes de la entrega)

Registrar en GLPI las dos no conformidades de `docs/05_informe_auditoria.docx`:
Asistencia › Problemas › Crear, categoría **Auditoría interna**:
- **NC-01** Cambio de configuración ejecutado sin Change aprobado (A.8.32) → tarea "Acción correctiva" con responsable y fecha.
- **NC-02** Análisis de causa raíz sin validación humana (A.5.26 / 10.2) → tarea "Acción correctiva".
Vincular ambas al incidente del estudio de caso y completar los `[COMPLETAR]` del informe.

## E. Capturas para el informe (`evidencias_p2/`, nombre `AAAAMMDD-HHMM_<paso>_<descripcion>.png`)

1. CMDB: pestañas Virtualización y Appliances
2. SLM y SLA crítico de 1 hora; regla de negocio
3. Configuración › API y cliente de API "N8N NutriAnimales"
4. `git diff` con PermitRootLogin yes y salida del script
5. Telegram: C1, C2 (y C3) con hora y número de ticket
6. Incidente: descripción con hash, pestaña SLA, seguimiento C2
7. Change: pestaña Aprobaciones, Planes (reversión), estado
8. Script con el hash recuperado
9. Incidente cerrado: línea de tiempo completa
10. Problema con causa raíz y pestaña Tickets
11. Las 2 no conformidades con su acción correctiva
12. Flujo de N8N en el editor
