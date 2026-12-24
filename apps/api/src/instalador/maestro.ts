import type { ModoLinea, TipoRecurso } from '@construct-cost/motor-calculo';
import { randomUUID } from 'node:crypto';
import type { Tx } from '../comun/bd.js';
import {
  CUADRILLA,
  ESPECIALIDADES_MAESTRO,
  HERRAMIENTAS,
  INSUMOS_MAESTRO,
  type InsumoMaestro,
  PARTIDAS_MAESTRO,
  type PartidaMaestra,
  PENDIENTE,
} from './datos-maestro.js';

const CONSULTA = new Date('2026-12-23T12:00:00-05:00');
/** Unidades del catálogo maestro que la empresa podría no tener. */
const NOMBRE_UNIDAD: Record<string, string> = {
  m: 'Metro',
  'm²': 'Metro cuadrado',
  'm³': 'Metro cúbico',
  'p²': 'Pie cuadrado de madera',
  kg: 'Kilogramo',
  gal: 'Galón',
  bls: 'Bolsa',
  und: 'Unidad',
  juego: 'Juego',
  punto: 'Punto',
  gb: 'Global',
  hh: 'Hora hombre',
  hm: 'Hora máquina',
  día: 'Día',
  mes: 'Mes',
  '%': 'Porcentaje',
};

export interface LineaMaestra {
  insumo: Omit<InsumoMaestro, 'fuente'> & { fuente: string | null };
  modo: ModoLinea;
  valor: string;
  desperdicio: string;
}

/** Lo que falta cotizar entra como un insumo con precio cero. */
export function lineasDe(p: PartidaMaestra): LineaMaestra[] {
  const [, nombre, unidad, , cuadrilla, materiales, equipos] = p;
  const linea = (
    insumo: LineaMaestra['insumo'],
    valor: string,
    modo: ModoLinea = 'CANTIDAD',
    desperdicio = '0',
  ) => ({ insumo, modo, valor, desperdicio });
  const porCotizar = (tipo: TipoRecurso, n: string, u: string) => ({
    tipo,
    nombre: n,
    unidad: u,
    precio: '0',
    fuente: null,
  });
  const consumo = ([clave, valor, adicional]: readonly [string, string, string?]) =>
    linea(INSUMOS_MAESTRO[clave]!, valor, 'CANTIDAD', adicional);

  if (materiales === PENDIENTE && !cuadrilla.length)
    return [linea(porCotizar('SUBCONTRATO', nombre, unidad), '1')];
  return [
    ...(typeof materiales === 'string'
      ? [linea(porCotizar('MATERIAL', `Materiales: ${nombre}`, unidad), '1')]
      : materiales.map(consumo)),
    ...cuadrilla.flatMap((n, i) =>
      Number(n) ? [linea(INSUMOS_MAESTRO[CUADRILLA[i]!]!, n, 'CUADRILLA')] : [],
    ),
    ...(typeof equipos === 'string'
      ? [linea(porCotizar('EQUIPO', equipos, 'hm'), '1', 'CUADRILLA')]
      : equipos.map(consumo)),
    ...(cuadrilla.length
      ? [linea(INSUMOS_MAESTRO[HERRAMIENTAS.clave]!, HERRAMIENTAS.porcentaje, 'PORCENTAJE_MO')]
      : []),
  ];
}

/** Agrega el catálogo maestro junto al existente, sin modificar nada de la empresa. */
export async function cargarMaestro(tx: Tx, empresaId: string) {
  const fila = <T extends object>(datos: T) => ({ id: randomUUID(), empresaId, ...datos });

  const existentes = await tx.especialidad.findMany({ select: { codigo: true, orden: true } });
  const partidasPrevias = await tx.partida.findMany({ select: { codigo: true } });
  const codigos = [...existentes, ...partidasPrevias].map((x) => x.codigo);
  // La empresa pudo usar ya ese prefijo.
  let prefijo = 'CM';
  for (let n = 2; codigos.some((c) => c.startsWith(prefijo)); n++) prefijo = `C${n}M`;

  const unidad = new Map((await tx.unidad.findMany()).map((u) => [u.codigo, u.id]));
  const lineas = PARTIDAS_MAESTRO.map(lineasDe);
  const insumos = new Map(lineas.flat().map(({ insumo }) => [`${insumo.tipo}|${insumo.nombre}`, insumo]));
  const usadas = new Set([
    ...PARTIDAS_MAESTRO.map((p) => p[2]),
    ...[...insumos.values()].map((i) => i.unidad),
  ]);
  const unidades = [...usadas]
    .filter((codigo) => !unidad.has(codigo))
    .map((codigo) => fila({ codigo, nombre: NOMBRE_UNIDAD[codigo]! }));
  await tx.unidad.createMany({ data: unidades });
  for (const u of unidades) unidad.set(u.codigo, u.id);

  let orden = Math.max(0, ...existentes.map((e) => e.orden));
  const especialidades = ESPECIALIDADES_MAESTRO.map(([codigo, nombre]) =>
    fila({ codigo, nombre, orden: ++orden }),
  );
  const especialidad = new Map(especialidades.map((e) => [e.codigo, e.id]));
  // Primero las principales: las subespecialidades las referencian.
  for (const principales of [true, false])
    await tx.especialidad.createMany({
      data: especialidades
        .filter((e) => (e.codigo.length === 2) === principales)
        .map((e) => ({
          ...e,
          codigo: prefijo + e.codigo,
          padreId: principales ? null : especialidad.get(e.codigo.slice(0, 2))!,
        })),
    });

  // Un insumo propio con el mismo nombre conserva su precio: el nuevo entra aparte.
  const ocupados = new Set(
    (await tx.recurso.findMany({ select: { tipo: true, nombre: true } })).map((r) => `${r.tipo}|${r.nombre}`),
  );
  const recursos = [...insumos].map(([clave, { unidad: u, simulado, ...i }]) => ({
    clave,
    datos: fila({
      ...i,
      nombre: ocupados.has(clave) ? `${i.nombre} (${prefijo})` : i.nombre,
      unidadId: unidad.get(u)!,
      simulado: simulado ?? false,
      precioEn: CONSULTA,
    }),
  }));
  await tx.recurso.createMany({ data: recursos.map((r) => r.datos) });
  await tx.precioRecurso.createMany({
    data: recursos
      .filter(({ datos }) => Number(datos.precio))
      .map(({ datos: { id, precio, simulado, fuente } }) => ({
        empresaId,
        recursoId: id,
        precio,
        simulado,
        fuente,
        usuario: 'Instalación',
      })),
  });
  const recurso = new Map(recursos.map((r) => [r.clave, r.datos.id]));

  const partidas = PARTIDAS_MAESTRO.map(([codigo, nombre, u, rendimiento]) =>
    fila({
      codigo: prefijo + codigo,
      nombre,
      especialidadId: especialidad.get(codigo.slice(0, 5))!,
      unidadId: unidad.get(u)!,
      rendimiento,
    }),
  );
  await tx.partida.createMany({ data: partidas });
  await tx.apuLinea.createMany({
    data: partidas.flatMap((p, i) =>
      lineas[i]!.map(({ insumo, ...l }, ordenLinea) =>
        fila({
          ...l,
          partidaId: p.id,
          recursoId: recurso.get(`${insumo.tipo}|${insumo.nombre}`)!,
          orden: ordenLinea,
        }),
      ),
    ),
  });
}

/**
 * Pone las especialidades del catálogo maestro antes que las demás. Si la
 * empresa ya las movió de su lugar inicial, se respeta su orden.
 */
export async function maestroPrimero(tx: Tx) {
  const todas = await tx.especialidad.findMany({ orderBy: [{ orden: 'asc' }, { codigo: 'asc' }] });
  const prefijo = todas.map((e) => /^(C\d*M)02\.03$/.exec(e.codigo)?.[1]).find(Boolean);
  if (!prefijo) return;
  const codigos = new Set(ESPECIALIDADES_MAESTRO.map(([c]) => prefijo + c));
  const maestras = todas.filter((e) => codigos.has(e.codigo));
  const primera = todas.findIndex((e) => codigos.has(e.codigo));
  const juntas = todas.slice(primera, primera + maestras.length).every((e) => codigos.has(e.codigo));
  const ordenadas = maestras.every((e, i) => !i || maestras[i - 1]!.codigo < e.codigo);
  if (!primera || !juntas || !ordenadas) return;
  const nuevo = [...maestras, ...todas.filter((e) => !codigos.has(e.codigo))];
  for (const [i, e] of nuevo.entries())
    await tx.especialidad.update({ where: { id: e.id }, data: { orden: i + 1 } });
}
