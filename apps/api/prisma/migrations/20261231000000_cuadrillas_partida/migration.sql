BEGIN;
-- Cuántas cuadrillas básicas suman la cuadrilla y el rendimiento guardados.
ALTER TABLE partida ADD COLUMN cuadrillas SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE partida ADD CONSTRAINT partida_cuadrillas_valida CHECK (cuadrillas BETWEEN 1 AND 20);
COMMIT;
