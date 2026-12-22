import { describe, expect, it } from 'vitest';
import { mensajeDe } from './api';
import { describirCambios } from './cambios';

describe('describirCambios', () => {
  it('muestra solo lo que cambió y omite datos técnicos', () => {
    expect(
      describirCambios({ igv: '18', ruc: null, version: 1 }, { igv: '10', ruc: null, version: 2 }),
    ).toEqual([{ campo: 'IGV', antes: '18', despues: '10' }]);
  });
  it('describe altas y bajas', () => {
    expect(describirCambios(null, { activo: true })).toEqual([
      { campo: 'Activo', antes: null, despues: 'Sí' },
    ]);
    expect(describirCambios({ nombre: 'X' }, null)).toEqual([
      { campo: 'Nombre', antes: 'X', despues: null },
    ]);
  });
});

describe('mensajeDe', () => {
  it('une los errores de validación', () => {
    expect(mensajeDe({ status: 400, error: { message: ['a', 'b'] } })).toBe('a. b');
  });
  it('no muestra detalles de errores internos', () => {
    expect(mensajeDe({ status: 500, error: { message: 'SELECT ...' } })).toBe(
      'Ocurrió un error. Intente otra vez',
    );
  });
});
