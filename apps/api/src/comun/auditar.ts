import { Prisma } from '../generado/prisma/client.js';
import type { SesionActiva } from '../auth/sesion.js';
import type { Tx } from './bd.js';

/** Se llama dentro de la misma transacción: si el cambio falla, no queda registro. */
export async function auditar(
  tx: Tx,
  sesion: SesionActiva,
  evento: {
    accion: string;
    entidad: string;
    entidadId?: string;
    anterior?: object;
    nuevo?: object;
  },
): Promise<void> {
  const json = (v?: object) =>
    v === undefined ? Prisma.DbNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);
  await tx.auditoria.create({
    data: {
      empresaId: sesion.empresaId,
      usuarioId: sesion.usuarioId,
      usuario: `${sesion.nombre} <${sesion.correo}>`.slice(0, 200),
      accion: evento.accion,
      entidad: evento.entidad,
      entidadId: evento.entidadId,
      anterior: json(evento.anterior),
      nuevo: json(evento.nuevo),
      ip: sesion.ip,
    },
  });
}
