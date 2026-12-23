import { describe, expect, it } from 'vitest';
import { elegirPartidas } from './estimacion.js';

const p = (id: string, reemplaza: string[] = [], precio = '5') => ({
  id,
  especialidadId: `e-${id}`,
  reemplaza,
  apu: { lineas: [{ modo: 'CANTIDAD', precio }] as never },
});
const elegir = (...l: ReturnType<typeof p>[]) => elegirPartidas(l).map((x) => `${x.id}@${x.especialidadId}`);

describe('partidas de una cotización nueva', () => {
  it('usa la nueva si tiene todos sus precios', () =>
    expect(elegir(p('a'), p('x'), p('n', ['a']))).toEqual(['x@e-x', 'n@e-n']));
  it('si le falta un precio usa la anterior, en el lugar de la nueva', () =>
    expect(elegir(p('a'), p('n', ['a'], '0'))).toEqual(['a@e-n']));
  it('varias nuevas para una anterior: todas o ninguna', () => {
    expect(elegir(p('a'), p('n', ['a']), p('m', ['a']))).toEqual(['n@e-n', 'm@e-m']);
    expect(elegir(p('a'), p('n', ['a']), p('m', ['a'], '0'))).toEqual(['a@e-n']);
  });
  it('una nueva que absorbe dos anteriores no las duplica', () => {
    expect(elegir(p('a'), p('b'), p('n', ['a', 'b']), p('m', ['b']))).toEqual(['n@e-n', 'm@e-m']);
    expect(elegir(p('a'), p('b'), p('n', ['a', 'b']), p('m', ['b'], '0'))).toEqual(['a@e-n', 'b@e-n']);
  });
  it('sin la anterior en el catálogo, la nueva entra aunque falte un precio', () =>
    expect(elegir(p('n', ['borrada'], '0'))).toEqual(['n@e-n']));
});
