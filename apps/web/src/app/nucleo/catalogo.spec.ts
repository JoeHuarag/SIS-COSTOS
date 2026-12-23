import { describe, expect, it } from 'vitest';
import { coincide, enArbol, type Especialidad, importe } from './catalogo';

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
