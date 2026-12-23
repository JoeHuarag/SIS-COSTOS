import { calcularApu, faltaPrecio } from '@construct-cost/motor-calculo';
import { describe, expect, it } from 'vitest';
import { ESPECIALIDADES_MAESTRO, INSUMOS_MAESTRO, PARTIDAS_MAESTRO } from './datos-maestro.js';
import { lineasDe } from './maestro.js';

const apu = (p: (typeof PARTIDAS_MAESTRO)[number]) => ({
  horasJornada: '8',
  rendimiento: p[3],
  lineas: lineasDe(p).map(({ insumo, ...l }) => ({ ...l, tipo: insumo.tipo, precio: insumo.precio })),
});

describe('catálogo maestro', () => {
  it('tiene 369 partidas, 156 con precio completo', () => {
    expect(PARTIDAS_MAESTRO).toHaveLength(369);
    expect(PARTIDAS_MAESTRO.filter((p) => p[7])).toHaveLength(156);
    expect(new Set(PARTIDAS_MAESTRO.map((p) => p[0])).size).toBe(369);
  });

  it('cada partida pertenece a una subespecialidad y no repite insumos', () => {
    const codigos = new Set(ESPECIALIDADES_MAESTRO.map((e) => e[0]));
    for (const p of PARTIDAS_MAESTRO) {
      expect(codigos.has(p[0].slice(0, 5)), p[0]).toBe(true);
      const insumos = lineasDe(p).map((l) => l.insumo.nombre);
      expect(new Set(insumos).size, p[0]).toBe(insumos.length);
    }
  });

  it('todo insumo con precio indica su fuente', () => {
    for (const i of Object.values(INSUMOS_MAESTRO)) expect(i.fuente.length, i.nombre).toBeGreaterThan(5);
  });

  it.each(PARTIDAS_MAESTRO.map((p) => [p[0], p] as const))('%s: precio publicado o por cotizar', (_, p) => {
    expect(faltaPrecio(apu(p).lineas)).toBe(p[7] === null);
    // Los publicados suman rubros ya redondeados: puede haber un céntimo de diferencia.
    if (p[7])
      expect(Math.abs(Number(calcularApu(apu(p)).precioUnitario) - Number(p[7]))).toBeLessThan(0.015);
  });
});
