import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { leerCuerpo, TAMANO_MAXIMO, tipoDe } from './archivo.js';

describe('archivo del plano', () => {
  it('reconoce el tipo por su contenido', () => {
    expect(tipoDe(Buffer.from('%PDF-1.7 ...'))).toBe('application/pdf');
    expect(tipoDe(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(tipoDe(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
    for (const malo of ['<html>', '<svg xmlns="http://www.w3.org/2000/svg">', 'AC1032', ''])
      expect(() => tipoDe(Buffer.from(malo))).toThrow('PDF, JPG o PNG');
  });
  it('corta al pasar el límite', async () => {
    const mega = Buffer.alloc(1024 * 1024);
    const veces = TAMANO_MAXIMO / mega.length;
    expect(await leerCuerpo(Readable.from(Array(veces).fill(mega)))).toHaveLength(TAMANO_MAXIMO);
    await expect(leerCuerpo(Readable.from(Array(veces + 1).fill(mega)))).rejects.toThrow('25 MB');
  });
});
