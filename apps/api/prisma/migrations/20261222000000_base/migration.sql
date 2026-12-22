-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "empresa" (
    "id" UUID NOT NULL,
    "razon_social" VARCHAR(200) NOT NULL,
    "ruc" CHAR(11),
    "direccion" VARCHAR(300),
    "representante_legal" VARCHAR(200),
    "telefono" VARCHAR(30),
    "correo" VARCHAR(200),
    "moneda" CHAR(3) NOT NULL DEFAULT 'PEN',
    "igv" DECIMAL(5,2) NOT NULL DEFAULT 18,
    "gastos_generales" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "utilidad" DECIMAL(5,2) NOT NULL DEFAULT 8,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "empresa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuario" (
    "id" UUID NOT NULL,
    "keycloak_id" UUID NOT NULL,
    "correo" VARCHAR(200) NOT NULL,
    "nombres" VARCHAR(100) NOT NULL,
    "apellidos" VARCHAR(100) NOT NULL,
    "sesiones_desde" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rol" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "codigo" VARCHAR(40),
    "nombre" VARCHAR(80) NOT NULL,
    "descripcion" VARCHAR(300),
    "permisos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rol_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membresia" (
    "id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "rol_id" UUID NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "membresia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria" (
    "id" BIGSERIAL NOT NULL,
    "empresa_id" UUID NOT NULL,
    "usuario_id" UUID,
    "usuario" VARCHAR(200) NOT NULL,
    "accion" VARCHAR(60) NOT NULL,
    "entidad" VARCHAR(60) NOT NULL,
    "entidad_id" VARCHAR(60),
    "anterior" JSONB,
    "nuevo" JSONB,
    "ip" VARCHAR(45),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "empresa_ruc_key" ON "empresa"("ruc");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_keycloak_id_key" ON "usuario"("keycloak_id");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_correo_key" ON "usuario"("correo");

-- CreateIndex
CREATE UNIQUE INDEX "rol_id_empresa_id_key" ON "rol"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "rol_empresa_id_nombre_key" ON "rol"("empresa_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "rol_empresa_id_codigo_key" ON "rol"("empresa_id", "codigo");

-- CreateIndex
CREATE INDEX "membresia_usuario_id_idx" ON "membresia"("usuario_id");

-- CreateIndex
CREATE INDEX "membresia_rol_id_idx" ON "membresia"("rol_id");

-- CreateIndex
CREATE UNIQUE INDEX "membresia_empresa_id_usuario_id_key" ON "membresia"("empresa_id", "usuario_id");

-- CreateIndex
CREATE INDEX "auditoria_empresa_id_id_idx" ON "auditoria"("empresa_id", "id" DESC);

-- AddForeignKey
ALTER TABLE "rol" ADD CONSTRAINT "rol_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_rol_id_empresa_id_fkey" FOREIGN KEY ("rol_id", "empresa_id") REFERENCES "rol"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

