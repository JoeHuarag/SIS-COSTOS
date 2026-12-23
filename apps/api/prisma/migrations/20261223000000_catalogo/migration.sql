-- CreateEnum
CREATE TYPE "tipo_recurso" AS ENUM ('MATERIAL', 'MANO_OBRA', 'EQUIPO', 'HERRAMIENTA', 'TRANSPORTE', 'SUBCONTRATO');

-- CreateEnum
CREATE TYPE "modo_linea" AS ENUM ('CANTIDAD', 'CUADRILLA', 'PORCENTAJE_MO');

-- AlterTable
ALTER TABLE "empresa" ADD COLUMN     "horas_jornada" DECIMAL(4,2) NOT NULL DEFAULT 8,
ADD COLUMN     "version_datos" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "unidad" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "codigo" VARCHAR(12) NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,

    CONSTRAINT "unidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "especialidad" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "padre_id" UUID,
    "codigo" VARCHAR(12) NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "orden" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "especialidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurso" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "tipo" "tipo_recurso" NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "unidad_id" UUID NOT NULL,
    "precio" DECIMAL(14,4) NOT NULL,
    "simulado" BOOLEAN NOT NULL DEFAULT false,
    "proveedor" VARCHAR(200),
    "fuente" VARCHAR(200),
    "ubicacion" VARCHAR(120),
    "precio_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "precio_recurso" (
    "id" BIGSERIAL NOT NULL,
    "empresa_id" UUID NOT NULL,
    "recurso_id" UUID NOT NULL,
    "precio" DECIMAL(14,4) NOT NULL,
    "simulado" BOOLEAN NOT NULL,
    "proveedor" VARCHAR(200),
    "fuente" VARCHAR(200),
    "usuario" VARCHAR(200) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "precio_recurso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partida" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "especialidad_id" UUID NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "especificacion" VARCHAR(2000),
    "unidad_id" UUID NOT NULL,
    "rendimiento" DECIMAL(14,4),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "partida_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apu_linea" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "partida_id" UUID NOT NULL,
    "recurso_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "modo" "modo_linea" NOT NULL,
    "valor" DECIMAL(14,6) NOT NULL,
    "desperdicio" DECIMAL(5,2) NOT NULL DEFAULT 0,

    CONSTRAINT "apu_linea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "unidad_id_empresa_id_key" ON "unidad"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "unidad_empresa_id_codigo_key" ON "unidad"("empresa_id", "codigo");

-- CreateIndex
CREATE INDEX "especialidad_padre_id_idx" ON "especialidad"("padre_id");

-- CreateIndex
CREATE UNIQUE INDEX "especialidad_id_empresa_id_key" ON "especialidad"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "especialidad_empresa_id_codigo_key" ON "especialidad"("empresa_id", "codigo");

-- CreateIndex
CREATE INDEX "recurso_unidad_id_idx" ON "recurso"("unidad_id");

-- CreateIndex
CREATE UNIQUE INDEX "recurso_id_empresa_id_key" ON "recurso"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "recurso_empresa_id_tipo_nombre_key" ON "recurso"("empresa_id", "tipo", "nombre");

-- CreateIndex
CREATE INDEX "precio_recurso_recurso_id_id_idx" ON "precio_recurso"("recurso_id", "id" DESC);

-- CreateIndex
CREATE INDEX "partida_especialidad_id_idx" ON "partida"("especialidad_id");

-- CreateIndex
CREATE INDEX "partida_unidad_id_idx" ON "partida"("unidad_id");

-- CreateIndex
CREATE UNIQUE INDEX "partida_id_empresa_id_key" ON "partida"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "partida_empresa_id_codigo_key" ON "partida"("empresa_id", "codigo");

-- CreateIndex
CREATE INDEX "apu_linea_recurso_id_idx" ON "apu_linea"("recurso_id");

-- CreateIndex
CREATE UNIQUE INDEX "apu_linea_partida_id_recurso_id_key" ON "apu_linea"("partida_id", "recurso_id");

-- AddForeignKey
ALTER TABLE "unidad" ADD CONSTRAINT "unidad_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "especialidad" ADD CONSTRAINT "especialidad_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "especialidad" ADD CONSTRAINT "especialidad_padre_id_empresa_id_fkey" FOREIGN KEY ("padre_id", "empresa_id") REFERENCES "especialidad"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurso" ADD CONSTRAINT "recurso_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurso" ADD CONSTRAINT "recurso_unidad_id_empresa_id_fkey" FOREIGN KEY ("unidad_id", "empresa_id") REFERENCES "unidad"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "precio_recurso" ADD CONSTRAINT "precio_recurso_recurso_id_empresa_id_fkey" FOREIGN KEY ("recurso_id", "empresa_id") REFERENCES "recurso"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partida" ADD CONSTRAINT "partida_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partida" ADD CONSTRAINT "partida_especialidad_id_empresa_id_fkey" FOREIGN KEY ("especialidad_id", "empresa_id") REFERENCES "especialidad"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partida" ADD CONSTRAINT "partida_unidad_id_empresa_id_fkey" FOREIGN KEY ("unidad_id", "empresa_id") REFERENCES "unidad"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apu_linea" ADD CONSTRAINT "apu_linea_partida_id_empresa_id_fkey" FOREIGN KEY ("partida_id", "empresa_id") REFERENCES "partida"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apu_linea" ADD CONSTRAINT "apu_linea_recurso_id_empresa_id_fkey" FOREIGN KEY ("recurso_id", "empresa_id") REFERENCES "recurso"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Aislamiento por empresa y privilegios mínimos.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['unidad','especialidad','recurso','precio_recurso','partida','apu_linea'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (empresa_id = empresa_actual()) WITH CHECK (empresa_id = empresa_actual())', t || '_aislada', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON unidad, especialidad, apu_linea TO construct_app;
GRANT SELECT, INSERT, UPDATE ON recurso, partida TO construct_app;
GRANT SELECT, INSERT ON precio_recurso TO construct_app;
GRANT USAGE ON SEQUENCE precio_recurso_id_seq TO construct_app;

ALTER TABLE empresa ADD CONSTRAINT empresa_jornada_valida CHECK (horas_jornada > 0 AND horas_jornada <= 24);
ALTER TABLE especialidad ADD CONSTRAINT especialidad_no_es_su_padre CHECK (padre_id <> id);
ALTER TABLE recurso ADD CONSTRAINT recurso_precio_valido CHECK (precio >= 0);
ALTER TABLE precio_recurso ADD CONSTRAINT precio_recurso_valido CHECK (precio >= 0);
ALTER TABLE partida ADD CONSTRAINT partida_rendimiento_valido CHECK (rendimiento > 0);
ALTER TABLE apu_linea
  ADD CONSTRAINT apu_linea_valor_valido CHECK (valor >= 0),
  ADD CONSTRAINT apu_linea_desperdicio_valido CHECK (desperdicio BETWEEN 0 AND 100);
