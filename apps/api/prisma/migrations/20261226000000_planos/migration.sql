-- AlterTable
ALTER TABLE "cotizacion" ADD COLUMN     "plano_id" UUID;

-- CreateTable
CREATE TABLE "plano" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "proyecto_id" UUID NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "tamano" INTEGER NOT NULL,
    "escalas" JSONB NOT NULL DEFAULT '[]',
    "medidas" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" VARCHAR(200) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plano_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plano_archivo" (
    "plano_id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "datos" BYTEA NOT NULL,

    CONSTRAINT "plano_archivo_pkey" PRIMARY KEY ("plano_id")
);

-- CreateIndex
CREATE INDEX "plano_proyecto_id_idx" ON "plano"("proyecto_id");

-- CreateIndex
CREATE UNIQUE INDEX "plano_id_empresa_id_key" ON "plano"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "plano_archivo_plano_id_empresa_id_key" ON "plano_archivo"("plano_id", "empresa_id");

-- CreateIndex
CREATE INDEX "cotizacion_plano_id_idx" ON "cotizacion"("plano_id");

-- AddForeignKey
ALTER TABLE "plano" ADD CONSTRAINT "plano_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plano" ADD CONSTRAINT "plano_proyecto_id_empresa_id_fkey" FOREIGN KEY ("proyecto_id", "empresa_id") REFERENCES "proyecto"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plano_archivo" ADD CONSTRAINT "plano_archivo_plano_id_empresa_id_fkey" FOREIGN KEY ("plano_id", "empresa_id") REFERENCES "plano"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizacion" ADD CONSTRAINT "cotizacion_plano_id_empresa_id_fkey" FOREIGN KEY ("plano_id", "empresa_id") REFERENCES "plano"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Aislamiento por empresa y privilegios mínimos.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['plano','plano_archivo'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (empresa_id = empresa_actual()) WITH CHECK (empresa_id = empresa_actual())', t || '_aislada', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON plano TO construct_app;
-- El archivo no se reemplaza: cambiarlo dejaría sin sustento lo medido.
GRANT SELECT, INSERT, DELETE ON plano_archivo TO construct_app;
