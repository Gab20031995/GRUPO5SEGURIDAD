-- =====================================================================
--  08_proyecto2_sshd.sql — Proyecto II · línea base de sshd_config (D5)
--  Mismo patrón que H2 (monitor.hash_archivos, 06_baseline.sql): la línea
--  base vive en el esquema monitor y N8N solo EJECUTA funciones.
--  ISO/IEC 27001 A.8.9 (gestión de la configuración) · alerta C1.
--
--  En una BD que ya existe (init/ solo corre al crearla), aplicar con:
--    docker compose exec -T -u postgres postgres \
--      psql -U postgres -f /docker-entrypoint-initdb.d/08_proyecto2_sshd.sql
-- =====================================================================
\connect nutrianimales_db

CREATE TABLE IF NOT EXISTS monitor.hash_sshd (
  host           TEXT PRIMARY KEY,
  hash_esperado  TEXT NOT NULL CHECK (hash_esperado ~ '^[0-9a-f]{64}$'),  -- SHA-256
  registrado     TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado    TIMESTAMPTZ NOT NULL DEFAULT now(),
  motivo         TEXT
);

-- Historial de cada hash recibido (evidencia para el estudio de caso)
CREATE TABLE IF NOT EXISTS monitor.hash_sshd_eventos (
  id         BIGSERIAL PRIMARY KEY,
  recibido   TIMESTAMPTZ NOT NULL DEFAULT now(),
  host       TEXT NOT NULL,
  hash       TEXT NOT NULL,
  timestamp_script TIMESTAMPTZ,
  estado     TEXT NOT NULL      -- BASELINE_REGISTRADA | IGUAL | DISTINTO
);

-- ---------------------------------------------------------------------
-- Compara el hash recibido contra la línea base.
--  * Si el host no tiene línea base, la registra (paso 1 del estudio de
--    caso: "el script registra el hash de sshd_config").
--  * Nunca reemplaza una línea base existente: eso solo lo hace
--    monitor.aceptar_hash_sshd(), reservada al superusuario.
-- ---------------------------------------------------------------------
-- Seguimiento de los incidentes que N8N abre en GLPI (C1/C2 -> cierre / C3)
CREATE TABLE IF NOT EXISTS monitor.sshd_incidentes (
  ticket_id        INTEGER PRIMARY KEY,         -- número del ticket en GLPI
  host             TEXT NOT NULL,
  hash_detectado   TEXT NOT NULL,
  change_aprobado  INTEGER,                     -- Change de GLPI que lo autorizaba (si había)
  abierto_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrado_en       TIMESTAMPTZ,
  problema_id      INTEGER,
  c3_enviada_en    TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS sshd_incidentes_un_abierto
  ON monitor.sshd_incidentes (host) WHERE cerrado_en IS NULL;

-- Umbral de C3 en minutos (60 = SLA crítico). Para la demo se puede bajar:
--   UPDATE monitor.config SET valor = '2' WHERE clave = 'c3_umbral_minutos';
INSERT INTO monitor.config (clave, valor, nota) VALUES
  ('c3_umbral_minutos', '60', 'C3: minutos que un incidente crítico de sshd_config puede estar abierto')
ON CONFLICT (clave) DO NOTHING;

DROP FUNCTION IF EXISTS monitor.comparar_hash_sshd(TEXT, TEXT, TIMESTAMPTZ);
CREATE OR REPLACE FUNCTION monitor.comparar_hash_sshd(p_host TEXT, p_hash TEXT, p_ts TIMESTAMPTZ DEFAULT NULL)
RETURNS TABLE (estado TEXT, host TEXT, hash_recibido TEXT, hash_esperado TEXT,
               primera_deteccion BOOLEAN, ticket_abierto INTEGER, abierto_en TIMESTAMPTZ, chat_id TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = monitor, public, pg_catalog
AS $$
DECLARE v_base TEXT; v_estado TEXT; v_ultimo TEXT; v_ticket INTEGER; v_abierto TIMESTAMPTZ;
BEGIN
  IF coalesce(p_host, '') !~ '^[A-Za-z0-9._-]{1,63}$' THEN
    RAISE EXCEPTION 'Host inválido';
  END IF;
  p_hash := lower(coalesce(p_hash, ''));
  IF p_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Hash SHA-256 inválido';
  END IF;

  SELECT b.hash_esperado INTO v_base FROM monitor.hash_sshd b WHERE b.host = p_host;
  SELECT e.hash INTO v_ultimo FROM monitor.hash_sshd_eventos e
   WHERE e.host = p_host ORDER BY e.id DESC LIMIT 1;
  SELECT i.ticket_id, i.abierto_en INTO v_ticket, v_abierto FROM monitor.sshd_incidentes i
   WHERE i.host = p_host AND i.cerrado_en IS NULL;

  IF v_base IS NULL THEN
    INSERT INTO monitor.hash_sshd (host, hash_esperado, motivo)
    VALUES (p_host, p_hash, 'Línea base inicial registrada por el script');
    v_base := p_hash;
    v_estado := 'BASELINE_REGISTRADA';
  ELSIF v_base = p_hash THEN
    v_estado := 'IGUAL';
  ELSE
    v_estado := 'DISTINTO';
  END IF;

  INSERT INTO monitor.hash_sshd_eventos (host, hash, timestamp_script, estado)
  VALUES (p_host, p_hash, p_ts, v_estado);

  -- primera_deteccion: este hash es distinto del último recibido (evita
  -- repetir C1/C2 cada 5 minutos mientras el cambio sigue presente)
  RETURN QUERY SELECT v_estado, p_host, p_hash, v_base,
                      (v_ultimo IS DISTINCT FROM p_hash), v_ticket, v_abierto,
                      monitor.cfg('telegram_chat_alertas');
END;
$$;

-- Administración (solo superusuario): aceptar un cambio legítimo como
-- nueva línea base, después de un Change aprobado en GLPI.
CREATE OR REPLACE FUNCTION monitor.aceptar_hash_sshd(p_host TEXT, p_hash TEXT, p_motivo TEXT)
RETURNS TEXT LANGUAGE sql AS $$
  UPDATE monitor.hash_sshd
     SET hash_esperado = lower(p_hash), actualizado = now(), motivo = p_motivo
   WHERE host = p_host
  RETURNING hash_esperado
$$;

-- N8N registra el incidente que acaba de crear en GLPI
CREATE OR REPLACE FUNCTION monitor.registrar_incidente_sshd(p_host TEXT, p_ticket INTEGER, p_hash TEXT, p_change INTEGER DEFAULT NULL)
RETURNS TABLE (ticket_id INTEGER, abierto_en TIMESTAMPTZ)
LANGUAGE sql SECURITY DEFINER SET search_path = monitor, public, pg_catalog AS $$
  INSERT INTO monitor.sshd_incidentes (ticket_id, host, hash_detectado, change_aprobado)
  VALUES (p_ticket, p_host, lower(p_hash), p_change)
  ON CONFLICT (ticket_id) DO NOTHING
  RETURNING ticket_id, abierto_en
$$;

-- N8N marca el cierre y obtiene la duración (¿dentro del SLA?)
CREATE OR REPLACE FUNCTION monitor.cerrar_incidente_sshd(p_ticket INTEGER, p_problema INTEGER DEFAULT NULL)
RETURNS TABLE (ticket_id INTEGER, abierto_en TIMESTAMPTZ, cerrado_en TIMESTAMPTZ,
               minutos NUMERIC, dentro_sla BOOLEAN, chat_id TEXT)
LANGUAGE sql SECURITY DEFINER SET search_path = monitor, public, pg_catalog AS $$
  UPDATE monitor.sshd_incidentes i
     SET cerrado_en = coalesce(i.cerrado_en, now()), problema_id = coalesce(p_problema, i.problema_id)
   WHERE i.ticket_id = p_ticket
  RETURNING i.ticket_id, i.abierto_en, i.cerrado_en,
            round(extract(epoch FROM i.cerrado_en - i.abierto_en) / 60, 1),
            (i.cerrado_en - i.abierto_en) <= interval '1 hour',
            monitor.cfg('telegram_chat_alertas')
$$;

-- C3: incidentes abiertos que superan el umbral y aún no se alertaron
CREATE OR REPLACE FUNCTION monitor.incidentes_sshd_vencidos()
RETURNS TABLE (ticket_id INTEGER, host TEXT, hash_detectado TEXT, abierto_en TIMESTAMPTZ,
               minutos NUMERIC, umbral INTEGER, chat_id TEXT)
LANGUAGE sql SECURITY DEFINER SET search_path = monitor, public, pg_catalog AS $$
  SELECT i.ticket_id, i.host, i.hash_detectado, i.abierto_en,
         round(extract(epoch FROM now() - i.abierto_en) / 60, 1),
         monitor.cfg('c3_umbral_minutos')::int,
         monitor.cfg('telegram_chat_alertas')
    FROM monitor.sshd_incidentes i
   WHERE i.cerrado_en IS NULL AND i.c3_enviada_en IS NULL
     AND now() - i.abierto_en >= make_interval(mins => monitor.cfg('c3_umbral_minutos')::int)
$$;

CREATE OR REPLACE FUNCTION monitor.marcar_c3_sshd(p_ticket INTEGER)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = monitor, public, pg_catalog AS $$
  UPDATE monitor.sshd_incidentes SET c3_enviada_en = now() WHERE ticket_id = p_ticket
$$;

REVOKE ALL ON FUNCTION monitor.registrar_incidente_sshd(TEXT, INTEGER, TEXT, INTEGER),
                       monitor.cerrar_incidente_sshd(INTEGER, INTEGER),
                       monitor.incidentes_sshd_vencidos(),
                       monitor.marcar_c3_sshd(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION monitor.registrar_incidente_sshd(TEXT, INTEGER, TEXT, INTEGER),
                          monitor.cerrar_incidente_sshd(INTEGER, INTEGER),
                          monitor.incidentes_sshd_vencidos(),
                          monitor.marcar_c3_sshd(INTEGER) TO monitor_n8n;

REVOKE ALL ON FUNCTION monitor.comparar_hash_sshd(TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION monitor.aceptar_hash_sshd(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION monitor.comparar_hash_sshd(TEXT, TEXT, TIMESTAMPTZ) TO monitor_n8n;
