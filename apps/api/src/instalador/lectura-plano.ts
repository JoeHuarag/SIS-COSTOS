import { type MetradoPlano, UNIDAD_METRADO } from '@construct-cost/motor-calculo';
import type { Tx } from '../comun/bd.js';
import { PARTIDAS } from './datos-excel.js';
import { REEMPLAZOS } from './reemplazos.js';

/** Partida del Excel inicial que usa cada metrado del plano. Sus reemplazos del maestro lo heredan. */
const DEL_EXCEL: readonly (readonly [string, MetradoPlano])[] = [
  ['Puerta de madera', 'PUERTAS'],
  ['Ventana de aluminio', 'VENTANAS'],
  ['Muro de ladrillo de soga', 'MURO_SOGA'],
  ['Muro de ladrillo de cabeza', 'MURO_CABEZA'],
  ['Tarrajeo interior', 'TARRAJEO_INTERIOR'],
  ['Empastado de muros', 'EMPASTADO'],
  ['Imprimación', 'EMPASTADO'],
  ['Pintura interior, dos manos', 'PINTURA_INTERIOR'],
  ['Concreto en columnas', 'CONCRETO_COLUMNAS'],
  ['Encofrado de columnas', 'ENCOFRADO_COLUMNAS'],
  ['Inodoro instalado', 'INODOROS'],
  ['Lavatorio instalado', 'LAVATORIOS'],
  ['Grifería de ducha', 'DUCHAS'],
];
const DEL_MAESTRO: readonly (readonly [string, MetradoPlano])[] = [['03.07.08', 'MAMPARAS']];

export function partidasDelPlano(): { excel: Map<string, MetradoPlano>; maestro: Map<string, MetradoPlano> } {
  const excel = new Map(DEL_EXCEL);
  const maestro = new Map(DEL_MAESTRO);
  for (const [nombre, clave] of DEL_EXCEL)
    for (const [codigo, factor] of REEMPLAZOS.find((r) => r[0] === nombre)?.[1] ?? [])
      // Con otro factor la unidad cambia y el metrado no serviría tal cual.
      if (factor === 1) maestro.set(codigo, clave);
  return { excel, maestro };
}

/** Indica a cada partida de fábrica qué metrado del plano usa, y a sus copias en borradores. */
export async function enlazarPlano(tx: Tx) {
  const filas = await tx.partida.findMany({ where: { metradoPlano: null }, include: { unidad: true } });
  const prefijo = filas.map((p) => /^(C\d*M)02\.03\.01$/.exec(p.codigo)?.[1]).find(Boolean);
  const { excel, maestro } = partidasDelPlano();
  const codigoExcel = new Map(
    PARTIDAS.map(([esp, nombre], i) => [
      `${esp}.${String(PARTIDAS.slice(0, i + 1).filter((p) => p[0] === esp).length).padStart(2, '0')}`,
      nombre,
    ]),
  );
  for (const p of filas) {
    const clave =
      excel.get(codigoExcel.get(p.codigo) ?? '') ??
      (prefijo && p.codigo.startsWith(prefijo) ? maestro.get(p.codigo.slice(prefijo.length)) : undefined);
    if (!clave || p.unidad.codigo !== UNIDAD_METRADO[clave]) {
      // La trampa del lavatorio se cuenta por juego: uno por aparato.
      if (clave !== 'LAVATORIOS' || p.unidad.codigo !== 'juego') continue;
    }
    await tx.partida.update({ where: { id: p.id }, data: { metradoPlano: clave } });
    await tx.cotizacionPartida.updateMany({
      where: { origenId: p.id, cotizacion: { estado: 'BORRADOR' } },
      data: { origenPlano: clave },
    });
  }
}
