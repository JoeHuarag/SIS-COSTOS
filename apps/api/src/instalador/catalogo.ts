import { randomUUID } from 'node:crypto';
import type { Tx } from '../comun/bd.js';
import { ROLES_INICIALES } from '../comun/permisos.js';
import { INSUMOS, METRADOS, PARTIDAS } from './datos-excel.js';

const UNIDADES = [
  ['m²', 'Metro cuadrado'],
  ['m³', 'Metro cúbico'],
  ['ml', 'Metro lineal'],
  ['m', 'Metro'],
  ['kg', 'Kilogramo'],
  ['und', 'Unidad'],
  ['gb', 'Global'],
  ['ton', 'Tonelada'],
  ['L', 'Litro'],
  ['gal', 'Galón'],
  ['bls', 'Bolsa'],
  ['h', 'Hora'],
  ['hh', 'Hora hombre'],
  ['hm', 'Hora máquina'],
  ['día', 'Día'],
  ['mes', 'Mes'],
  ['punto', 'Punto'],
  ['juego', 'Juego'],
  ['%', 'Porcentaje'],
] as const;

/** Arquitectura (10) agrupa a otras para no contar dos veces el mismo costo. */
const ARQUITECTURA = '10';
const EN_ARQUITECTURA = ['09', '11', '12', '13', '14', '15', '16', '17'];
export const ESPECIALIDADES = [
  'Obras provisionales',
  'Trabajos preliminares',
  'Seguridad y salud en obra',
  'Movimiento de tierras',
  'Cimentaciones',
  'Concreto simple',
  'Concreto armado',
  'Estructuras metálicas',
  'Albañilería',
  'Arquitectura',
  'Revoques y revestimientos',
  'Cielorrasos',
  'Pisos y pavimentos',
  'Carpintería de madera',
  'Carpintería metálica',
  'Vidrios y ventanas',
  'Pintura',
  'Instalaciones sanitarias',
  'Instalaciones eléctricas',
  'Instalaciones de gas',
  'Comunicaciones',
  'Domótica',
  'Impermeabilización',
  'Equipamiento',
  'Obras exteriores',
  'Limpieza y entrega',
  'Gastos generales',
];

const MANO_OBRA = 'Mano de obra (tarifa única)';
const FUENTE = 'Excel de referencia';

/** Suma a los roles iniciales los permisos de esos grupos, o esos permisos, sin quitar ninguno. */
export async function sumarPermisos(tx: Tx, grupos: readonly string[]) {
  for (const inicial of ROLES_INICIALES) {
    const rol = await tx.rol.findFirst({ where: { codigo: inicial.codigo } });
    const nuevos = inicial.permisos.filter(
      (p) => grupos.some((g) => p === g || p.startsWith(`${g}.`)) && !rol?.permisos.includes(p),
    );
    if (rol && nuevos.length)
      await tx.rol.update({
        where: { id: rol.id },
        data: { permisos: { push: nuevos }, version: { increment: 1 } },
      });
  }
}

/** Correlativo dentro de su especialidad. */
function codigoInicial(i: number): string {
  const [esp] = PARTIDAS[i]!;
  const n = PARTIDAS.slice(0, i + 1).filter((p) => p[0] === esp).length;
  return `${esp}.${String(n).padStart(2, '0')}`;
}

/** Agrega la estimación por área a las partidas del Excel que la empresa conserva. */
export async function cargarMetrados(tx: Tx) {
  for (const [nombre, metodo, cantidadBase, sugerida] of METRADOS) {
    const i = PARTIDAS.findIndex((p) => p[1] === nombre);
    // Por código y unidad: la empresa pudo cambiarle el nombre.
    await tx.partida.updateMany({
      where: { codigo: codigoInicial(i), unidad: { codigo: PARTIDAS[i]![2] }, metodo: null },
      data: { metodo, cantidadBase, sugerida },
    });
  }
}

export async function cargarCatalogo(tx: Tx, empresaId: string) {
  const nuevos = <T extends object>(filas: readonly T[]) =>
    filas.map((f) => ({ id: randomUUID(), empresaId, ...f }));

  const unidades = nuevos(UNIDADES.map(([codigo, nombre]) => ({ codigo, nombre })));
  await tx.unidad.createMany({ data: unidades });
  const unidad = new Map<string, string>(unidades.map((u) => [u.codigo, u.id]));

  const especialidades = nuevos(
    ESPECIALIDADES.map((nombre, i) => ({
      nombre,
      codigo: String(i + 1).padStart(2, '0'),
      orden: i + 1,
    })),
  );
  const especialidad = new Map(especialidades.map((e) => [e.codigo, e.id]));
  await tx.especialidad.createMany({ data: especialidades });
  await tx.especialidad.updateMany({
    where: { codigo: { in: EN_ARQUITECTURA } },
    data: { padreId: especialidad.get(ARQUITECTURA)! },
  });

  const recursos = nuevos([
    ...INSUMOS.map(([nombre, u, precio]) => ({
      tipo: nombre === 'Transporte' ? ('TRANSPORTE' as const) : ('MATERIAL' as const),
      nombre,
      unidadId: unidad.get(u)!,
      precio,
      simulado: true,
      fuente: FUENTE,
    })),
    {
      tipo: 'MANO_OBRA' as const,
      nombre: MANO_OBRA,
      unidadId: unidad.get('hh')!,
      precio: '20',
      simulado: true,
      fuente: FUENTE,
    },
  ]);
  await tx.recurso.createMany({ data: recursos });
  await tx.precioRecurso.createMany({
    data: recursos.map((r) => ({
      empresaId,
      recursoId: r.id,
      precio: r.precio,
      simulado: true,
      fuente: FUENTE,
      usuario: 'Instalación',
    })),
  });
  const recurso = new Map(recursos.map((r) => [r.nombre, r.id]));

  const partidas = PARTIDAS.map(([esp, nombre, u, insumos, horas], i) => {
    return {
      id: randomUUID(),
      empresaId,
      especialidadId: especialidad.get(esp)!,
      codigo: codigoInicial(i),
      nombre,
      unidadId: unidad.get(u)!,
      consumos: [...insumos, [MANO_OBRA, horas] as const],
    };
  });
  await tx.partida.createMany({ data: partidas.map(({ consumos: _, ...p }) => p) });
  await tx.apuLinea.createMany({
    data: partidas.flatMap((p) =>
      p.consumos.map(([nombre, valor], orden) => ({
        id: randomUUID(),
        empresaId,
        partidaId: p.id,
        recursoId: recurso.get(nombre)!,
        orden,
        modo: 'CANTIDAD' as const,
        valor,
      })),
    ),
  });
}
