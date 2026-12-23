import { describe, expect, it } from 'vitest';
import { calcularApu, type LineaApu, TIPOS_RECURSO } from './apu.js';
import { Decimal, decimal } from './decimal.js';

const linea = (l: Partial<LineaApu>): LineaApu => ({
  tipo: 'MATERIAL',
  modo: 'CANTIDAD',
  valor: '1',
  desperdicio: '0',
  precio: '1',
  ...l,
});
const apu = (lineas: LineaApu[], rendimiento: string | null = null) =>
  calcularApu({ horasJornada: '8', rendimiento, lineas });

describe('calcularApu', () => {
  it('reproduce el Excel, con 0.5 céntimos hacia arriba', () => {
    // Cableado eléctrico: 1.05 × 2.50 + 0.1 × 20 = 4.625
    const r = apu([
      linea({ valor: '1.05', precio: '2.5' }),
      linea({ tipo: 'MANO_OBRA', valor: '0.1', precio: '20' }),
    ]);
    expect(r.precioUnitario).toBe('4.63');
  });

  it('no arrastra errores binarios', () => {
    expect(apu([linea({ valor: '1.005', precio: '1' })]).precioUnitario).toBe('1.01');
    expect(apu([linea({ valor: '0.1' }), linea({ valor: '0.2' })]).precioUnitario).toBe('0.30');
  });

  it('calcula horas por cuadrilla y rendimiento', () => {
    // 2 trabajadores × 8 h / 25 m² = 0.64 hh
    const r = apu([linea({ tipo: 'MANO_OBRA', modo: 'CUADRILLA', valor: '2', precio: '20' })], '25');
    expect(r.lineas[0]).toEqual({ cantidad: '0.64', parcial: '12.80' });
  });

  it('sin rendimiento, la cuadrilla no divide entre cero', () => {
    for (const r of [null, '0', ''])
      expect(apu([linea({ modo: 'CUADRILLA', valor: '2' })], r).precioUnitario).toBe('0.00');
  });

  it('aplica desperdicio al consumo', () => {
    const r = apu([linea({ valor: '40', desperdicio: '5', precio: '1.1' })]);
    expect(r.lineas[0]).toEqual({ cantidad: '42', parcial: '46.20' });
  });

  it('calcula herramientas como porcentaje de la mano de obra', () => {
    const r = apu([
      linea({ tipo: 'HERRAMIENTA', modo: 'PORCENTAJE_MO', valor: '3', precio: '999' }),
      linea({ tipo: 'MANO_OBRA', valor: '2', precio: '20' }),
      linea({ valor: '1', precio: '100' }),
    ]);
    expect(r.porTipo.HERRAMIENTA).toBe('1.20');
    expect(r.precioUnitario).toBe('141.20');
  });

  it('una partida vacía o a medio escribir cuesta cero', () => {
    expect(apu([]).precioUnitario).toBe('0.00');
    expect(apu([linea({ valor: '' }), linea({ precio: '1.' })]).precioUnitario).toBe('0.00');
  });

  it('el desglose siempre suma el precio unitario', () => {
    for (let i = 1; i < 400; i++) {
      const v = (k: number) => ((i * k * 7919) % 9973) / 1000 + '';
      const r = apu(TIPOS_RECURSO.map((tipo, k) => linea({ tipo, valor: v(k + 1), precio: v(k + 9) })));
      const suma = Object.values(r.porTipo).reduce((t, x) => t.plus(decimal(x)), new Decimal(0));
      expect(suma.toFixed(2)).toBe(r.precioUnitario);
    }
  });
});
