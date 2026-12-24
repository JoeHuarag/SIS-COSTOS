import type { DatosApu, LineaApu } from '@construct-cost/motor-calculo';
import type { Tx } from '../comun/bd.js';
import type { Prisma } from '../generado/prisma/client.js';

/** APU tal como estaba en el catálogo al copiarlo. */
export interface ApuCopiado extends DatosApu {
  lineas: (LineaApu & { recursoId: string; nombre: string; unidad: string; simulado: boolean })[];
}

const CON_APU = {
  unidad: { select: { codigo: true } },
  lineas: {
    orderBy: { orden: 'asc' },
    include: { recurso: { include: { unidad: { select: { codigo: true } } } } },
  },
} satisfies Prisma.PartidaInclude;
type PartidaCatalogo = Prisma.PartidaGetPayload<{ include: typeof CON_APU }>;

export async function leerCatalogo(tx: Tx, where: Prisma.PartidaWhereInput) {
  const { horasJornada } = await tx.empresa.findFirstOrThrow({ select: { horasJornada: true } });
  const partidas = await tx.partida.findMany({ where, include: CON_APU, orderBy: { codigo: 'asc' } });
  return partidas.map((p) => ({ ...p, apu: copiarApu(p, p.horasJornada?.toString() ?? horasJornada.toFixed()) }));
}

function copiarApu(p: PartidaCatalogo, horasJornada: string): ApuCopiado {
  return {
    horasJornada,
    rendimiento: p.rendimiento?.toFixed() ?? null,
    lineas: p.lineas.map((l) => ({
      recursoId: l.recursoId,
      nombre: l.recurso.nombre,
      unidad: l.recurso.unidad.codigo,
      tipo: l.recurso.tipo,
      precio: l.recurso.precio.toFixed(),
      simulado: l.recurso.simulado,
      modo: l.modo,
      valor: l.valor.toFixed(),
      desperdicio: l.desperdicio.toFixed(),
    })),
  };
}

/** PostgreSQL reordena las claves de un JSON: se comparan los datos, no el texto guardado. */
export const firmaApu = (a: ApuCopiado | null): string =>
  a
    ? JSON.stringify([
        a.horasJornada,
        a.rendimiento,
        a.lineas.map((l) => [l.recursoId, l.nombre, l.unidad, l.tipo, l.precio, l.simulado, l.modo, l.valor, l.desperdicio]),
      ])
    : '';
