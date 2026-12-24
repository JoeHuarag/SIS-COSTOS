import { describe, expect, it } from 'vitest';
import { type Medida, medir, type Punto, resumirPlano, seCruza } from './plano.js';

// 100 unidades son 5 m: cada unidad vale 0.05 m.
const escala = { pagina: 1, a: [0, 0], b: [60, 80], metros: '5' } as const;
const caja = (w: number, h: number, x = 0, y = 0): Punto[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const m = (cambio: Partial<Medida> = {}): Medida => ({
  id: 'a', pagina: 1, tipo: 'AREA', nombre: 'Piso 1', pisos: [1], puntos: caja(200, 160), ...cambio,
});

describe('medición sobre el plano', () => {
  it('mide áreas y longitudes con la escala', () => {
    expect(medir(m(), escala)).toBeCloseTo(80, 10);
    expect(medir(m({ puntos: caja(200, 160).reverse() }), escala)).toBeCloseTo(80, 10);
    expect(medir(m({ puntos: [[0, 0], [200, 0], [200, 100], [100, 100], [100, 200], [0, 200]] }), escala)).toBeCloseTo(75, 10);
    expect(medir(m({ tipo: 'LONGITUD', puntos: [[0, 0], [100, 0], [100, 100]] }), escala)).toBeCloseTo(10, 10);
  });

  it('sin escala válida no hay medida', () => {
    expect(medir(m(), undefined)).toBeNull();
    expect(medir(m(), { ...escala, b: [0, 0] })).toBeNull();
    expect(medir(m(), { ...escala, metros: '0' })).toBeNull();
  });

  it('detecta un contorno cruzado', () => {
    const lazo: Punto[] = [[0, 0], [100, 100], [100, 0], [0, 100]];
    expect(seCruza(lazo)).toBe(true);
    expect(seCruza(caja(10, 10))).toBe(false);
    expect(medir(m({ puntos: lazo }), escala)).toBeNull();
    expect(resumirPlano([m({ puntos: lazo })], [escala]).pendientes[0]).toContain('se cruza');
  });
});

describe('áreas por piso', () => {
  it('suma contornos, resta vacíos y repite pisos iguales', () => {
    const r = resumirPlano(
      [
        m(),
        m({ id: 'b', nombre: 'Cochera', puntos: caja(100, 40, 300) }),
        m({ id: 'c', nombre: 'Típico', pisos: [2, 3] }),
        m({ id: 'd', nombre: 'Ducto', tipo: 'VACIO', pisos: [1, 2, 3], puntos: caja(20, 20, 10, 10) }),
        m({ id: 'e', tipo: 'LONGITUD', pisos: [] }),
      ],
      [escala],
    );
    expect(r).toEqual({ areas: ['89.00', '79.00', '79.00'], pendientes: [] });
  });

  it('dice qué falta', () => {
    expect(resumirPlano([], []).pendientes).toEqual(['Marque el contorno de cada piso.']);
    expect(resumirPlano([m({ pagina: 2 })], [escala]).pendientes).toEqual(['Falta la escala de la página 2.']);
    expect(resumirPlano([m({ pisos: [2] })], [escala]).pendientes).toEqual(['El piso 1 no tiene área.']);
    expect(resumirPlano([m({ pisos: [] })], [escala]).pendientes[0]).toContain('a qué piso');
  });
});
