# Despliegue en Google Cloud (GCP) — guía de acceso y operación

Proyecto II corre en una VM de Google Cloud. Esta guía tiene todo lo necesario
para entrar, operar y demostrar el sistema sin instalar Docker en la laptop.

| Dato | Valor |
|---|---|
| Proyecto GCP | `nutrianimales-demo-12071632` |
| VM | `nutri-demo` · zona `us-east1-b` · e2-standard-2 · Ubuntu 24.04 |
| Código en la VM | `~/proyecto-ii` (repositorio git, rama `proyecto-ii`) |
| Acceso | **Solo por túnel de Google IAP.** La VM no expone puertos a Internet. |

> Seguridad (útil para la exposición): el firewall de GCP solo acepta tráfico
> del rango de IAP (`35.235.240.0/20`) en los puertos 22 y 8445; las reglas por
> defecto de SSH y RDP abiertas a Internet se eliminaron. Dentro de la VM, UFW
> está activo (solo 22/tcp). PostgreSQL y MySQL no publican puertos.

---

## 1. Preparación (una sola vez por computadora)

1. Instalar Google Cloud CLI: <https://cloud.google.com/sdk/docs/install>
   (macOS con Homebrew: `brew install --cask gcloud-cli`).
2. Iniciar sesión con la cuenta de Google que tiene acceso al proyecto:
   ```bash
   gcloud auth login
   ```
3. El aviso `consider installing NumPy` es solo de rendimiento; se puede ignorar.

---

## 2. Abrir el túnel (cada vez que se quiera usar el sistema)

En una terminal, y **dejarla abierta** (no muestra nada más: eso es normal):

```bash
gcloud compute ssh nutri-demo --project nutrianimales-demo-12071632 --zone us-east1-b \
  --tunnel-through-iap -- -N -L 8443:localhost:8443 -L 8445:localhost:8445
```

Abre los dos puertos a la vez: **8443** (N8N y pgAdmin) y **8445** (GLPI).
Para cerrar el túnel: `Ctrl+C` en esa terminal.

| Servicio | URL |
|---|---|
| GLPI | <https://localhost:8445> |
| N8N | <https://localhost:8443> |
| pgAdmin | <https://localhost:8443/pgadmin/> |

El navegador mostrará "La conexión no es privada": es el certificado
autofirmado de Nginx (hardening #9). En Chrome: *Configuración avanzada →
Acceder a localhost (sitio no seguro)*.

---

## 3. Usuarios y contraseñas

Las contraseñas **no** están en el repositorio: viven en el `.env` de la VM.
Para verlas (en una segunda terminal):

```bash
gcloud compute ssh nutri-demo --project nutrianimales-demo-12071632 --zone us-east1-b --tunnel-through-iap \
  --command 'grep -E "^(N8N_PASSWORD|PGADMIN_EMAIL|PGADMIN_PASSWORD|GLPI_GRUPO_PASSWORD|GLPI_APROBADOR_PASSWORD)=" ~/proyecto-ii/.env'
```

| Servicio | Usuario | Contraseña |
|---|---|---|
| N8N | `admin@nutrianimales.com` | `N8N_PASSWORD` |
| GLPI (exposición) | `grupo5` (Super-Admin) | `GLPI_GRUPO_PASSWORD` |
| GLPI (aprueba Changes) | `aprobador.ti` | `GLPI_APROBADOR_PASSWORD` |
| GLPI (admin por defecto) | `glpi` | `glpi` — **cambiarla antes de la exposición** |
| pgAdmin | `PGADMIN_EMAIL` | `PGADMIN_PASSWORD` |

No pegar las contraseñas en el chat del grupo ni en el informe.

---

## 4. Entrar a la VM (terminal)

```bash
gcloud compute ssh nutri-demo --project nutrianimales-demo-12071632 --zone us-east1-b --tunnel-through-iap
cd ~/proyecto-ii
```

Comandos útiles dentro de la VM:

```bash
docker compose --profile tunel ps          # estado de los 8 servicios
docker compose logs n8n --tail 50          # logs de un servicio
docker compose --profile tunel up -d       # levantar todo (tras un reinicio)
./scripts/probar_alertas.sh                # estado de las 16 alertas de BD
```

---

## 5. Encender y apagar la VM (ahorra costo)

La VM cuesta unos US$0,07 por hora encendida. Al encenderla, Docker levanta
todos los contenedores solo.

```bash
gcloud compute instances start nutri-demo --project nutrianimales-demo-12071632 --zone us-east1-b
gcloud compute instances stop  nutri-demo --project nutrianimales-demo-12071632 --zone us-east1-b
gcloud compute instances describe nutri-demo --project nutrianimales-demo-12071632 --zone us-east1-b --format="value(status)"
```

Encenderla unos 5 minutos antes de usarla (GLPI tarda en arrancar).
Después de encenderla, el bot de Telegram necesita el paso de la sección 8.

---

## 6. Comandos de la demostración (dentro de la VM, en `~/proyecto-ii`)

Guion completo de los 12 pasos: [`guion_exposicion.md`](guion_exposicion.md).

```bash
# Paso 4 · cambio no autorizado  -> C1 + C2 en Telegram + incidente en GLPI
sed -i 's/^PermitRootLogin no/PermitRootLogin yes/' srv01/conf/sshd_config
git diff srv01
./script/hash_sshd.sh

# Paso 7 · crear y aprobar el Change EN LA INTERFAZ de GLPI (grupo5 crea, aprobador.ti aprueba)

# Paso 8 · revertir -> cierre automático + problema
git checkout -- srv01/conf/sshd_config && docker compose restart srv01
./script/hash_sshd.sh

# C3 sin esperar 1 hora (bajar ANTES del paso 4; volver a 60 al terminar)
docker compose exec -T -u postgres postgres psql -U postgres -d nutrianimales_db \
  -c "UPDATE monitor.config SET valor='2' WHERE clave='c3_umbral_minutos';"
docker compose exec -T -u postgres postgres psql -U postgres -d nutrianimales_db \
  -c "UPDATE monitor.config SET valor='60' WHERE clave='c3_umbral_minutos';"
```

Antes de la exposición: el Change del ensayo (#1) ya está en estado
*Aplicado*, así que no autoriza el cambio nuevo. No dejar ningún Change
*aprobado* sin ejecutar vinculado a `nutrianimales-srv01`.

### Ataques del Proyecto I

```bash
./ataques/a4_escalada_privilegios.sh   # -> H3
./ataques/a5_exfiltracion.sh           # -> D7
./ataques/a3_abrir_puerto.sh           # -> H1 (UFW); revertir: sudo ufw delete allow 5432/tcp
./ataques/a1_fuerza_bruta_ssh.sh       # -> R4 (SSH)
```

El monitor del host (`host-monitor/monitor_host.sh`) corre por cron cada
minuto. R4 se envía como máximo una vez cada 10 minutos.

---

## 7. Acceso de otros integrantes

Un integrante solo necesita GLPI (sin SSH ni acceso al `.env`):

1. El dueño del proyecto le da el rol de túnel IAP:
   ```bash
   gcloud projects add-iam-policy-binding nutrianimales-demo-12071632 \
     --member=user:CORREO@gmail.com --role=roles/iap.tunnelResourceAccessor
   ```
2. El integrante instala gcloud, hace `gcloud auth login` y abre:
   ```bash
   gcloud compute start-iap-tunnel nutri-demo 8445 --local-host-port=localhost:8445 \
     --zone us-east1-b --project nutrianimales-demo-12071632
   ```
3. Entra a <https://localhost:8445> con su usuario de GLPI (el puerto local
   debe ser 8445: los enlaces de GLPI apuntan ahí).

---

## 8. Bot de Telegram tras reiniciar (túnel de Cloudflare)

El bot (flujo 03) recibe mensajes por un túnel público de Cloudflare que solo
expone `/webhook/`. Su URL cambia cada vez que el contenedor `tunel` se
reinicia (por ejemplo, al encender la VM). Las alertas C1–C3 y H/R/D **no**
dependen de esto; solo las preguntas al bot. Para volver a registrarlo,
dentro de la VM:

```bash
cd ~/proyecto-ii
URL=$(docker compose logs tunel 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1); echo "$URL"
sed -i "s#^N8N_WEBHOOK_URL=.*#N8N_WEBHOOK_URL=$URL/#" .env
docker compose up -d n8n
sleep 20
docker compose exec -T n8n n8n publish:workflow --id=vRktbYjMe2hZxqEG
```

---

## 9. Problemas comunes

| Síntoma | Causa y solución |
|---|---|
| `localhost:8443` o `:8445` no carga | El túnel no está abierto o no incluye ese puerto. Abrirlo con el comando de la sección 2. |
| `bind: Address already in use` al abrir el túnel | Ya hay otro túnel abierto. Cerrarlo (`Ctrl+C`) o usar el que existe. |
| El túnel falla con `failed to connect to backend` | La VM está apagada: encenderla (sección 5). |
| "La conexión no es privada" | Certificado autofirmado: aceptar la advertencia. |
| No llega nada a Telegram | En N8N, *Executions* del flujo: el nodo en rojo muestra el error. O `docker compose logs n8n --tail 50`. |
| El bot no responde | La URL del túnel cambió: sección 8. |
| C2 no se dispara en la demo | Hay un Change aprobado sin ejecutar vinculado al servidor: marcarlo *Aplicado* o *Cerrado*. |
