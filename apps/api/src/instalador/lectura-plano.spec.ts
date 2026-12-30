import { METRADOS_PLANO, UNIDAD_METRADO } from '@construct-cost/motor-calculo';
import { describe, expect, it } from 'vitest';
import { PARTIDAS } from './datos-excel.js';
import { PARTIDAS_MAESTRO } from './datos-maestro.js';
import { partidasDelPlano } from './lectura-plano.js';

describe('partidas que usan las cantidades del plano', () => {
  const { excel, maestro } = partidasDelPlano();

  it('todas existen y miden en la misma unidad', () => {
    for (const [nombre, clave] of excel) expect(PARTIDAS.find((p) => p[1] === nombre)?.[2], nombre).toBe(UNIDAD_METRADO[clave]);
    for (const [codigo, clave] of maestro) {
      const unidad = PARTIDAS_MAESTRO.find((p) => p[0] === codigo)?.[2];
      expect(unidad === 'juego' ? 'und' : unidad, codigo).toBe(UNIDAD_METRADO[clave]);
    }
  });

  it('cada cantidad tiene su partida en el catálogo maestro', () => {
    expect(new Set(maestro.values())).toEqual(new Set(METRADOS_PLANO));
  });
});
