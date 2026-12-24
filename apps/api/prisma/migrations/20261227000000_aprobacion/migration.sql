ALTER TYPE "estado_cotizacion" ADD VALUE 'APROBADA';

ALTER TABLE "cotizacion"
  ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "condiciones" VARCHAR(2000),
  ADD COLUMN "validez_dias" INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN "aprobado_por" VARCHAR(200),
  ADD COLUMN "aprobado_en" TIMESTAMPTZ(3),
  ADD COLUMN "emision" JSONB,
  ADD CONSTRAINT cotizacion_validez_valida CHECK (validez_dias BETWEEN 1 AND 365),
  ADD CONSTRAINT cotizacion_revision_valida CHECK (revision >= 1),
  -- Se compara como texto: el valor nuevo no se puede usar en la misma transacción que lo crea.
  ADD CONSTRAINT cotizacion_aprobacion_completa CHECK (
    (estado::text = 'APROBADA') = (aprobado_en IS NOT NULL)
    AND (aprobado_en IS NULL) = (aprobado_por IS NULL)
    AND (aprobado_en IS NULL) = (emision IS NULL)
  );

DROP INDEX "cotizacion_empresa_id_anio_correlativo_key";
CREATE UNIQUE INDEX "cotizacion_empresa_id_anio_correlativo_revision_key" ON "cotizacion"("empresa_id", "anio", "correlativo", "revision");

-- Una cotización aprobada no cambia, ni siquiera desde fuera de la pantalla.
CREATE FUNCTION proteger_cotizacion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.estado::text = 'APROBADA' THEN
    RAISE EXCEPTION 'La cotización aprobada no se puede modificar' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER cotizacion_aprobada_fija BEFORE UPDATE OR DELETE ON cotizacion
  FOR EACH ROW EXECUTE FUNCTION proteger_cotizacion();

CREATE FUNCTION proteger_detalle_cotizacion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM cotizacion c
    WHERE c.estado::text = 'APROBADA'
      AND ((TG_OP <> 'INSERT' AND c.id = OLD.cotizacion_id) OR (TG_OP <> 'DELETE' AND c.id = NEW.cotizacion_id))
  ) THEN
    RAISE EXCEPTION 'La cotización aprobada no se puede modificar' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER cotizacion_seccion_fija BEFORE INSERT OR UPDATE OR DELETE ON cotizacion_seccion
  FOR EACH ROW EXECUTE FUNCTION proteger_detalle_cotizacion();
CREATE TRIGGER cotizacion_partida_fija BEFORE INSERT OR UPDATE OR DELETE ON cotizacion_partida
  FOR EACH ROW EXECUTE FUNCTION proteger_detalle_cotizacion();
