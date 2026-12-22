-- Aislamiento entre empresas (Row Level Security).
-- La API fija estas variables al inicio de cada transacción:
--   app.empresa_id, app.usuario_id, app.keycloak_id
-- Si no están definidas, las funciones devuelven NULL y no se ve ninguna fila.

CREATE FUNCTION empresa_actual() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.empresa_id', true), '')::uuid $$;
CREATE FUNCTION usuario_actual() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.usuario_id', true), '')::uuid $$;
CREATE FUNCTION keycloak_actual() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.keycloak_id', true), '')::uuid $$;

ALTER TABLE empresa   ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuario   ENABLE ROW LEVEL SECURITY;
ALTER TABLE rol       ENABLE ROW LEVEL SECURITY;
ALTER TABLE membresia ENABLE ROW LEVEL SECURITY;
ALTER TABLE auditoria ENABLE ROW LEVEL SECURITY;
-- FORCE: también se aplica al propietario de las tablas.
ALTER TABLE empresa   FORCE ROW LEVEL SECURITY;
ALTER TABLE usuario   FORCE ROW LEVEL SECURITY;
ALTER TABLE rol       FORCE ROW LEVEL SECURITY;
ALTER TABLE membresia FORCE ROW LEVEL SECURITY;
ALTER TABLE auditoria FORCE ROW LEVEL SECURITY;

CREATE POLICY empresa_aislada ON empresa
  USING (id = empresa_actual()) WITH CHECK (id = empresa_actual());

CREATE POLICY rol_aislado ON rol
  USING (empresa_id = empresa_actual()) WITH CHECK (empresa_id = empresa_actual());

-- Al iniciar sesión todavía no hay empresa: cada persona puede leer
-- sus propias membresías para saber a cuál pertenece.
CREATE POLICY membresia_aislada ON membresia
  USING (empresa_id = empresa_actual()) WITH CHECK (empresa_id = empresa_actual());
CREATE POLICY membresia_propia ON membresia FOR SELECT
  USING (usuario_id = usuario_actual());

CREATE POLICY usuario_visible ON usuario FOR SELECT
  USING (
    id = usuario_actual()
    OR keycloak_id = keycloak_actual()
    OR EXISTS (SELECT 1 FROM membresia m
               WHERE m.usuario_id = usuario.id AND m.empresa_id = empresa_actual())
  );
CREATE POLICY usuario_alta ON usuario FOR INSERT
  WITH CHECK (empresa_actual() IS NOT NULL);
CREATE POLICY usuario_cambio ON usuario FOR UPDATE
  USING (EXISTS (SELECT 1 FROM membresia m
                 WHERE m.usuario_id = usuario.id AND m.empresa_id = empresa_actual()));

CREATE POLICY auditoria_lectura ON auditoria FOR SELECT
  USING (empresa_id = empresa_actual());
CREATE POLICY auditoria_alta ON auditoria FOR INSERT
  WITH CHECK (empresa_id = empresa_actual());

-- Privilegios mínimos del usuario de la API.
GRANT USAGE ON SCHEMA public TO construct_app;
GRANT SELECT, UPDATE                 ON empresa   TO construct_app;
GRANT SELECT, INSERT, UPDATE         ON usuario   TO construct_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON rol       TO construct_app;
GRANT SELECT, INSERT, UPDATE         ON membresia TO construct_app;
GRANT SELECT, INSERT                 ON auditoria TO construct_app;
GRANT USAGE ON SEQUENCE auditoria_id_seq TO construct_app;

-- Reglas que no dependen de la aplicación.
ALTER TABLE empresa
  ADD CONSTRAINT empresa_ruc_formato CHECK (ruc IS NULL OR ruc ~ '^[0-9]{11}$'),
  ADD CONSTRAINT empresa_moneda_valida CHECK (moneda IN ('PEN', 'USD')),
  ADD CONSTRAINT empresa_tasas_validas CHECK (
    igv BETWEEN 0 AND 100 AND gastos_generales BETWEEN 0 AND 100 AND utilidad BETWEEN 0 AND 100);
