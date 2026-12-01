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
CREATE OR REPLACE FUNCTION monitor.comparar_hash_sshd(p_host TEXT, p_hash TEXT, p_ts TIMESTAMPTZ DEFAULT NULL)
RETURNS TABLE (estado TEXT, host TEXT, hash_recibido TEXT, hash_esperado TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = monitor, public, pg_catalog
AS $$
DECLARE v_base TEXT; v_estado TEXT;
BEGIN
  IF coalesce(p_host, '') !~ '^[A-Za-z0-9._-]{1,63}$' THEN
    RAISE EXCEPTION 'Host inválido';
  END IF;
  p_hash := lower(coalesce(p_hash, ''));
  IF p_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Hash SHA-256 inválido';
  END IF;

  SELECT b.hash_esperado INTO v_base FROM monitor.hash_sshd b WHERE b.host = p_host;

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

  RETURN QUERY SELECT v_estado, p_host, p_hash, v_base;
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

REVOKE ALL ON FUNCTION monitor.comparar_hash_sshd(TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION monitor.aceptar_hash_sshd(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION monitor.comparar_hash_sshd(TEXT, TEXT, TIMESTAMPTZ) TO monitor_n8n;
