import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import type { Readable } from 'node:stream';

export const TAMANO_MAXIMO = 25 * 1024 * 1024;

/** El tipo se decide por el contenido, no por el nombre ni por lo que diga el navegador. */
export function tipoDe(datos: Uint8Array): string {
  const inicio = Buffer.from(datos.buffer, datos.byteOffset, Math.min(datos.length, 1024));
  if (inicio.includes('%PDF-')) return 'application/pdf';
  if (inicio.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (inicio.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  throw new BadRequestException('Use un plano en PDF, JPG o PNG. Si está en AutoCAD, expórtelo a PDF');
}

/** Se lee después de comprobar la sesión y el permiso, y se corta al pasar el límite. */
export async function leerCuerpo(origen: Readable): Promise<Buffer<ArrayBuffer>> {
  const partes: Buffer[] = [];
  let total = 0;
  for await (const parte of origen as AsyncIterable<Buffer>) {
    total += parte.length;
    if (total > TAMANO_MAXIMO) throw new PayloadTooLargeException('El plano no debe pasar de 25 MB');
    partes.push(parte);
  }
  return Buffer.concat(partes);
}
