-- Código de cada insumo: letras del tipo y un correlativo por empresa.
BEGIN;
ALTER TABLE recurso ADD COLUMN codigo VARCHAR(12) NOT NULL DEFAULT '';

CREATE FUNCTION prefijo_recurso(t tipo_recurso) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE t::text
    WHEN 'MANO_OBRA' THEN 'MO' WHEN 'MATERIAL' THEN 'MA' WHEN 'EQUIPO' THEN 'EQ'
    WHEN 'HERRAMIENTA' THEN 'HE' WHEN 'TRANSPORTE' THEN 'TR' ELSE 'SC' END $$;

-- Los existentes. Sin FORCE, el propietario ve todas las empresas.
ALTER TABLE recurso NO FORCE ROW LEVEL SECURITY;
UPDATE recurso r SET codigo = prefijo_recurso(r.tipo) || lpad(n.i::text, 4, '0')
  FROM (SELECT id, row_number() OVER (PARTITION BY empresa_id, tipo ORDER BY creado_en, nombre) AS i FROM recurso) n
  WHERE n.id = r.id;
ALTER TABLE recurso FORCE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX recurso_empresa_id_codigo_key ON recurso (empresa_id, codigo);

CREATE FUNCTION numerar_recurso() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prefijo text := prefijo_recurso(NEW.tipo);
BEGIN
  IF NEW.codigo = '' THEN
    -- Dos altas a la vez no deben tomar el mismo número.
    PERFORM pg_advisory_xact_lock(hashtext('recurso:' || NEW.empresa_id));
    SELECT prefijo || lpad((coalesce(max(substr(codigo, 3)::int), 0) + 1)::text, 4, '0') INTO NEW.codigo
      FROM recurso WHERE empresa_id = NEW.empresa_id AND codigo ~ ('^' || prefijo || '[0-9]+$');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER recurso_numerado BEFORE INSERT ON recurso FOR EACH ROW EXECUTE FUNCTION numerar_recurso();
COMMIT;
