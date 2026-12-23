-- AlterTable
ALTER TABLE "partida" ADD COLUMN     "reemplaza" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
