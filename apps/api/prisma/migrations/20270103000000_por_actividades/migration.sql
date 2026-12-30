-- Cotización por actividades: empieza vacía y puede no tener área.
BEGIN;
ALTER TABLE cotizacion ADD COLUMN por_actividades BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE cotizacion DROP CONSTRAINT cotizacion_areas_validas;
ALTER TABLE cotizacion ADD CONSTRAINT cotizacion_areas_validas CHECK (
  cardinality(areas) <= 60 AND 0 < ALL (areas) AND (por_actividades OR cardinality(areas) > 0)
);
COMMIT;
