-- CreateEnum
CREATE TYPE "metodo_metrado" AS ENUM ('AREA_TOTAL', 'AREA_PLANTA', 'PERIMETRO', 'FACHADA', 'NIVELES', 'FIJO');

-- CreateEnum
CREATE TYPE "tipo_documento" AS ENUM ('RUC', 'DNI', 'CE');

-- CreateEnum
CREATE TYPE "tipo_obra" AS ENUM ('OBRA_NUEVA', 'AMPLIACION', 'REMODELACION', 'ACABADOS');

-- CreateEnum
CREATE TYPE "estado_cotizacion" AS ENUM ('BORRADOR', 'ANULADA');

-- CreateEnum
CREATE TYPE "modo_descuento" AS ENUM ('PORCENTAJE', 'MONTO');

-- AlterTable
ALTER TABLE "partida" ADD COLUMN     "cantidad_base" DECIMAL(14,4),
ADD COLUMN     "metodo" "metodo_metrado",
ADD COLUMN     "sugerida" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "cliente" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "tipo_documento" "tipo_documento",
    "documento" VARCHAR(20),
    "contacto" VARCHAR(120),
    "telefono" VARCHAR(30),
    "correo" VARCHAR(254),
    "direccion" VARCHAR(300),
    "notas" VARCHAR(1000),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proyecto" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "tipo_obra" "tipo_obra" NOT NULL,
    "ubicacion" VARCHAR(300),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proyecto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cotizacion" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "proyecto_id" UUID NOT NULL,
    "anio" INTEGER NOT NULL,
    "correlativo" INTEGER NOT NULL,
    "titulo" VARCHAR(120),
    "notas" VARCHAR(2000),
    "estado" "estado_cotizacion" NOT NULL DEFAULT 'BORRADOR',
    "moneda" CHAR(3) NOT NULL,
    "areas" DECIMAL(10,2)[],
    "contingencia" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "imprevistos" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "transporte" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "gastos_generales" DECIMAL(5,2) NOT NULL,
    "utilidad" DECIMAL(5,2) NOT NULL,
    "igv" DECIMAL(5,2) NOT NULL,
    "descuento_modo" "modo_descuento" NOT NULL DEFAULT 'PORCENTAJE',
    "descuento" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "costo_directo" DECIMAL(16,2) NOT NULL,
    "total" DECIMAL(16,2) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" VARCHAR(200) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cotizacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cotizacion_seccion" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "cotizacion_id" UUID NOT NULL,
    "padre_id" UUID,
    "origen_id" UUID NOT NULL,
    "codigo" VARCHAR(12) NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "orden" INTEGER NOT NULL,
    "incluida" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "cotizacion_seccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cotizacion_partida" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "cotizacion_id" UUID NOT NULL,
    "seccion_id" UUID NOT NULL,
    "origen_id" UUID,
    "codigo" VARCHAR(20) NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "especificacion" VARCHAR(2000),
    "unidad" VARCHAR(12) NOT NULL,
    "orden" INTEGER NOT NULL,
    "incluida" BOOLEAN NOT NULL,
    "metodo" "metodo_metrado",
    "cantidad_base" DECIMAL(14,4),
    "metrado_manual" DECIMAL(14,3),
    "precio_manual" DECIMAL(14,2),
    "apu" JSONB,

    CONSTRAINT "cotizacion_partida_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cliente_id_empresa_id_key" ON "cliente"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "cliente_empresa_id_tipo_documento_documento_key" ON "cliente"("empresa_id", "tipo_documento", "documento");

-- CreateIndex
CREATE INDEX "proyecto_cliente_id_idx" ON "proyecto"("cliente_id");

-- CreateIndex
CREATE UNIQUE INDEX "proyecto_id_empresa_id_key" ON "proyecto"("id", "empresa_id");

-- CreateIndex
CREATE INDEX "cotizacion_proyecto_id_idx" ON "cotizacion"("proyecto_id");

-- CreateIndex
CREATE UNIQUE INDEX "cotizacion_id_empresa_id_key" ON "cotizacion"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "cotizacion_empresa_id_anio_correlativo_key" ON "cotizacion"("empresa_id", "anio", "correlativo");

-- CreateIndex
CREATE UNIQUE INDEX "cotizacion_seccion_id_cotizacion_id_key" ON "cotizacion_seccion"("id", "cotizacion_id");

-- CreateIndex
CREATE UNIQUE INDEX "cotizacion_seccion_cotizacion_id_origen_id_key" ON "cotizacion_seccion"("cotizacion_id", "origen_id");

-- CreateIndex
CREATE INDEX "cotizacion_partida_cotizacion_id_idx" ON "cotizacion_partida"("cotizacion_id");

-- CreateIndex
CREATE INDEX "cotizacion_partida_seccion_id_idx" ON "cotizacion_partida"("seccion_id");

-- AddForeignKey
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proyecto" ADD CONSTRAINT "proyecto_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proyecto" ADD CONSTRAINT "proyecto_cliente_id_empresa_id_fkey" FOREIGN KEY ("cliente_id", "empresa_id") REFERENCES "cliente"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizacion" ADD CONSTRAINT "cotizacion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizacion" ADD CONSTRAINT "cotizacion_proyecto_id_empresa_id_fkey" FOREIGN KEY ("proyecto_id", "empresa_id") REFERENCES "proyecto"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizacion_seccion" ADD CONSTRAINT "cotizacion_seccion_cotizacion_id_empresa_id_fkey" FOREIGN KEY ("cotizacion_id", "empresa_id") REFERENCES "cotizacion"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizacion_seccion" ADD CONSTRAINT "cotizacion_seccion_padre_id_cotizacion_id_fkey" FOREIGN KEY ("padre_id", "cotizacion_id") REFERENCES "cotizacion_seccion"("id", "cotizacion_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizacion_partida" ADD CONSTRAINT "cotizacion_partida_cotizacion_id_empresa_id_fkey" FOREIGN KEY ("cotizacion_id", "empresa_id") REFERENCES "cotizacion"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizacion_partida" ADD CONSTRAINT "cotizacion_partida_seccion_id_cotizacion_id_fkey" FOREIGN KEY ("seccion_id", "cotizacion_id") REFERENCES "cotizacion_seccion"("id", "cotizacion_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Aislamiento por empresa y privilegios mínimos.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cliente','proyecto','cotizacion','cotizacion_seccion','cotizacion_partida'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (empresa_id = empresa_actual()) WITH CHECK (empresa_id = empresa_actual())', t || '_aislada', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON cliente, proyecto, cotizacion, cotizacion_seccion TO construct_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON cotizacion_partida TO construct_app;

ALTER TABLE partida ADD CONSTRAINT partida_cantidad_base_valida CHECK (cantidad_base >= 0);
ALTER TABLE cliente ADD CONSTRAINT cliente_documento_completo CHECK ((tipo_documento IS NULL) = (documento IS NULL));
ALTER TABLE cotizacion
  ADD CONSTRAINT cotizacion_areas_validas CHECK (cardinality(areas) BETWEEN 1 AND 60 AND 0 < ALL (areas)),
  ADD CONSTRAINT cotizacion_descuento_valido CHECK (descuento >= 0 AND (descuento_modo = 'MONTO' OR descuento <= 100)),
  ADD CONSTRAINT cotizacion_importes_validos CHECK (costo_directo >= 0 AND total >= 0);
ALTER TABLE cotizacion_partida
  ADD CONSTRAINT cotizacion_partida_valida CHECK (metrado_manual >= 0 AND precio_manual >= 0 AND cantidad_base >= 0);
