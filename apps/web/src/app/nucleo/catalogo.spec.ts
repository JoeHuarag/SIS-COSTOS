import { describe, expect, it } from 'vitest';
import { agrupar, ajustarRendimiento, coincide, cuatroDecimales, enArbol, type Especialidad, importe } from './catalogo';

describe('importe', () => {
  it.each([
    ['1234567.5', '1,234,567.50'],
    ['0.0125', '0.0125'],
    ['999', '999.00'],
    ['9007199254740993.01', '9,007,199,254,740,993.01'],
  ])('%s → %s', (a, b) => expect(importe(a)).toBe(b));
});

describe('coincide', () => {
  it('ignora tildes, mayúsculas y orden', () => {
    expect(coincide('Piso cerámico', 'CERAMICO piso')).toBe(true);
    expect(coincide('Piso cerámico', 'piso laminado')).toBe(false);
    expect(coincide('Piso', '')).toBe(true);
  });
});

describe('enArbol', () => {
  it('coloca las hijas debajo de su especialidad', () => {
    const e = (id: string, padreId: string | null = null) => ({ id, padreId }) as Especialidad;
    expect(enArbol([e('hija', 'b'), e('a'), e('b')]).map((x) => x.id)).toEqual(['a', 'b', 'hija']);
  });
});

describe('agrupar', () => {
  const e = (id: string, padreId: string | null = null) => ({ id, padreId }) as Especialidad;
  const especialidades = [e('estructuras'), e('zanjas', 'estructuras'), e('acero', 'estructuras'), e('gas')];
  const partidas = [
    { id: '1', especialidadId: 'gas' },
    { id: '2', especialidadId: 'zanjas' },
    { id: '3', especialidadId: 'estructuras' },
  ];
  const ids = (...a: [string, string?]) =>
    agrupar(especialidades, partidas, ...a).map((g) => [g.id, ...g.partidas.map((p) => p.id)]);
  it('trae todas las de la especialidad, sin grupos vacíos', () => {
    expect(ids('estructuras')).toEqual([['estructuras', '3'], ['zanjas', '2']]);
  });
  it('trae solo las de una clasificación', () => expect(ids('estructuras', 'zanjas')).toEqual([['zanjas', '2']]));
});

describe('cuatroDecimales', () => {
  it.each([
    ['2', '2.0000'],
    ['0.05', '0.0500'],
    ['0.026667', '0.026667'],
  ])('%s → %s', (a, b) => expect(cuatroDecimales(a)).toBe(b));
});

describe('ajustarRendimiento', () => {
  it('sigue a la jornada en proporción', () => {
    expect(ajustarRendimiento('9', '8', '4')).toBe('4.5');
    expect(ajustarRendimiento('10', '8', '3')).toBe('3.75');
    expect(ajustarRendimiento('4.5', '4', '8')).toBe('9');
  });
  it('sin rendimiento no escribe nada', () => {
    expect(ajustarRendimiento('', '8', '4')).toBe('');
    expect(ajustarRendimiento('9', '0', '4')).toBe('9');
  });
});
