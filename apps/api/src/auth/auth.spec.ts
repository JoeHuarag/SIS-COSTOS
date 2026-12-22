import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { rutaInterna } from './auth.controller.js';

describe('rutaInterna', () => {
  it('conserva rutas del sistema', () => {
    expect(rutaInterna('/usuarios?pagina=2')).toBe('/usuarios?pagina=2');
  });
  it.each(['//malo.com', '/\\malo.com', 'https://malo.com', 'javascript:1', '', undefined, ['/a']])(
    'descarta %s',
    (r) => expect(rutaInterna(r)).toBe('/'),
  );
});
