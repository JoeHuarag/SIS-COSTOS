import { describe, expect, it } from 'vitest';
import { agrupar, coincide, cuatroDecimales, despejarRendimiento, enArbol, enProporcion, type Especialidad, importe, personal } from './catalogo';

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

describe('enProporcion', () => {
  it('sigue a la jornada y a las cuadrillas', () => {
    expect(enProporcion('9', 8, 4)).toBe('4.5');
    expect(enProporcion('10', 8, 3)).toBe('3.75');
    expect(enProporcion('30', 1, 5)).toBe('150');
    expect(enProporcion('2.5', 5, 1)).toBe('0.5');
  });
  it('sin un valor válido no escribe nada', () => {
    expect(enProporcion('', 8, 4)).toBe('');
    expect(enProporcion('9', 0, 4)).toBe('9');
  });
});

describe('despejarRendimiento', () => {
  it('es cuadrilla por jornada entre horas-hombre', () => {
    expect(despejarRendimiento(1, 8, 0.8889)).toBe('9');
    expect(despejarRendimiento(10, 8, 0.5333)).toBe('150');
    expect(despejarRendimiento(1, 8, 3.2)).toBe('2.5');
    expect(despejarRendimiento(1, 8, 0.0133)).toBe('600');
  });
  it('sin horas o sin cuadrilla no hay rendimiento', () => {
    expect(despejarRendimiento(1, 8, 0)).toBe('');
    expect(despejarRendimiento(0, 8, 1)).toBe('');
  });
});

describe('personal', () => {
  it('suma solo la mano de obra por cuadrilla', () => {
    expect(
      personal([
        { tipo: 'MANO_OBRA', modo: 'CUADRILLA', valor: '1' },
        { tipo: 'MANO_OBRA', modo: 'CUADRILLA', valor: '0.5' },
        { tipo: 'MANO_OBRA', modo: 'CANTIDAD', valor: '3' },
        { tipo: 'EQUIPO', modo: 'CUADRILLA', valor: '1' },
      ]),
    ).toBe(1.5);
  });
});
