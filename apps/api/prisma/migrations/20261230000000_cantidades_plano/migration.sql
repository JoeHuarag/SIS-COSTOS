-- Cantidades leídas del plano y la partida que usa cada una.
BEGIN;
ALTER TABLE plano ADD COLUMN cantidades JSONB NOT NULL DEFAULT '[]';
ALTER TABLE plano ADD COLUMN altura_muros DECIMAL(5, 2) CHECK (altura_muros > 0);
ALTER TABLE partida ADD COLUMN metrado_plano VARCHAR(30);
ALTER TABLE cotizacion_partida ADD COLUMN origen_plano VARCHAR(30);
ALTER TABLE cotizacion_partida ADD COLUMN metrado_plano DECIMAL(14, 3) CHECK (metrado_plano >= 0);
COMMIT;
