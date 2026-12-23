import { calcularApu } from '@construct-cost/motor-calculo';
import { describe, expect, it } from 'vitest';
import { INSUMOS, PARTIDAS } from './datos-excel.js';

describe('catálogo del Excel', () => {
  it('tiene 67 partidas y 46 insumos', () => {
    expect(PARTIDAS).toHaveLength(67);
    expect(INSUMOS).toHaveLength(46);
  });

  it.each(PARTIDAS.map((p) => [p[1], p] as const))('%s: mismo precio unitario', (_, p) => {
    const [, , , insumos, horas, esperado] = p;
    const { precioUnitario } = calcularApu({
      horasJornada: '8',
      rendimiento: null,
      lineas: [
        ...insumos.map(([nombre, valor]) => ({
          tipo: 'MATERIAL' as const,
          modo: 'CANTIDAD' as const,
          valor,
          desperdicio: '0',
          precio: INSUMOS.find((i) => i[0] === nombre)![2],
        })),
        { tipo: 'MANO_OBRA', modo: 'CANTIDAD', valor: horas, desperdicio: '0', precio: '20' },
      ],
    });
    expect(precioUnitario).toBe(esperado);
  });
});
