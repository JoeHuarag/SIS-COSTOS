import { calcularApu, calcularCotizacion } from '@construct-cost/motor-calculo';
import { describe, expect, it } from 'vitest';
import { INSUMOS, METRADOS, PARTIDAS } from './datos-excel.js';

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

describe('cotización del Excel', () => {
  const cotizar = (areas: string[]) =>
    calcularCotizacion({
      areas,
      tasas: { contingencia: '0', imprevistos: '0', transporte: '0', gastosGenerales: '10', utilidad: '8', igv: '18' },
      descuentoModo: 'MONTO',
      descuento: '0',
      secciones: [{ id: 's', padreId: null, incluida: true }],
      partidas: METRADOS.map(([nombre, metodo, cantidadBase, incluida]) => {
        const p = PARTIDAS.find((x) => x[1] === nombre)!;
        return {
          id: nombre,
          seccionId: 's',
          incluida,
          unidad: p[2],
          metodo,
          cantidadBase,
          metradoManual: null,
          precioManual: p[5],
          apu: null,
        };
      }),
    });

  it('cotiza 40 de las 67 partidas', () => {
    expect(METRADOS).toHaveLength(67);
    expect(METRADOS.filter((m) => m[3])).toHaveLength(40);
  });

  it.each([
    [1, '90', { costoDirecto: '125288.58', total: '174451.83' }],
    [3, '100', { costoDirecto: '371585.64', total: '517395.84', porM2: '1724.65' }],
    [20, '100', { costoDirecto: '2352725.19' }],
  ])('%i pisos de %s m²: mismos importes', (pisos, area, esperado) => {
    expect(cotizar(Array.from({ length: pisos }, () => area))).toMatchObject(esperado);
  });
});
