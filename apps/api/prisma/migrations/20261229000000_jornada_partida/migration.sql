-- Horas de jornada propias de una partida. Nulo: usa las de la empresa.
ALTER TABLE partida ADD COLUMN horas_jornada SMALLINT CHECK (horas_jornada BETWEEN 1 AND 8);
