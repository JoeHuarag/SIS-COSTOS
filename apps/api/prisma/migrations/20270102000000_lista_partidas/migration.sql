-- La lista de la empresa: las partidas que agregó. El resto del catálogo queda para elegir.
ALTER TABLE partida ADD COLUMN en_lista BOOLEAN NOT NULL DEFAULT false;
