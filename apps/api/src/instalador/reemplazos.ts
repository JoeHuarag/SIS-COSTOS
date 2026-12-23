import type { Tx } from '../comun/bd.js';
import { PARTIDAS } from './datos-excel.js';
import { PARTIDAS_MAESTRO } from './datos-maestro.js';

/**
 * Qué partidas del catálogo maestro ocupan el lugar de cada una del Excel.
 * El factor convierte el metrado: 10 pasa de m³ a m² con espesor de 0.10 m.
 * Factor cero: ya está incluida en otra partida del mismo grupo.
 */
export const REEMPLAZOS: readonly (readonly [string, readonly (readonly [string, number])[]])[] = [
  ['Limpieza de terreno', [['01.02.01', 1]]],
  ['Trazo y replanteo', [['01.02.02', 1]]],
  ['Cerco provisional', [['01.01.02', 1]]],
  ['Cartel de obra', [['01.01.03', 1]]],
  ['Desmontaje de puerta', [['01.03.08', 1]]],
  ['Demolición de muro', [['01.03.01', 1]]],
  ['Excavación manual', [['02.01.01', 1]]],
  ['Relleno compactado', [['02.01.09', 1]]],
  ['Nivelación manual', [['02.01.06', 1]]],
  // El Excel incluye el carguío y un esponjamiento de 25 %.
  ['Eliminación de desmonte', [['01.04.01', 1.25], ['01.04.02', 1.25]]],
  ['Solado', [['02.02.01', 10]]],
  ['Cimiento corrido', [['02.02.02', 1]]],
  ['Sobrecimiento', [['02.02.03', 1]]],
  ['Concreto en zapatas', [['02.03.01', 1]]],
  ['Concreto en columnas', [['02.03.05', 1]]],
  ['Concreto en vigas', [['02.03.07', 1]]],
  // 0.15 m³ por m² techado: losa maciza de 15 cm.
  ['Concreto en losa', [['02.03.09', 1]]],
  ['Acero de refuerzo', [['02.05.01', 1]]],
  ['Encofrado de columnas', [['02.04.03', 1]]],
  ['Encofrado de vigas', [['02.04.05', 1]]],
  ['Encofrado de losa', [['02.04.07', 1]]],
  ['Muro de ladrillo de soga', [['03.01.01', 1]]],
  ['Muro de ladrillo de cabeza', [['03.01.02', 1]]],
  ['Tabique de drywall', [['03.01.07', 1]]],
  ['Tarrajeo interior', [['03.02.02', 1]]],
  ['Tarrajeo exterior', [['03.02.03', 1]]],
  ['Vestidura de derrames', [['03.02.08', 1]]],
  ['Tarrajeo de cielo raso', [['03.03.01', 1]]],
  ['Falso piso', [['02.02.05', 10]]],
  ['Contrapiso', [['03.04.01', 1]]],
  ['Piso cerámico', [['03.04.04', 1]]],
  ['Piso porcelanato', [['03.04.05', 1]]],
  ['Piso laminado', [['03.04.06', 1]]],
  ['Piso de cemento pulido', [['03.04.03', 1]]],
  ['Revestimiento cerámico', [['03.05.01', 1]]],
  ['Zócalo cerámico', [['03.05.03', 1]]],
  ['Empastado de muros', [['03.08.05', 1]]],
  // La pintura del catálogo maestro ya trae el imprimante.
  ['Imprimación', [['03.08.01', 0], ['03.08.03', 0]]],
  ['Pintura interior, dos manos', [['03.08.01', 1]]],
  ['Pintura de cielo raso', [['03.08.03', 1]]],
  ['Pintura exterior, dos manos', [['03.08.02', 1]]],
  ['Esmalte en metal', [['03.08.07', 1]]],
  ['Impermeabilización', [['03.09.01', 1]]],
  ['Puerta de madera', [['03.06.01', 1]]],
  ['Ventana de aluminio', [['03.07.07', 1]]],
  ['Tubería de agua 1/2 pulg.', [['04.01.02', 1]]],
  ['Tubería de desagüe 2 pulg.', [['04.03.04', 1]]],
  ['Tubería de desagüe 4 pulg.', [['04.03.05', 1]]],
  ['Punto de agua', [['04.01.01', 1]]],
  // De cada 10 puntos, 3 son inodoros.
  ['Punto de desagüe', [['04.03.01', 0.7], ['04.03.02', 0.3]]],
  ['Inodoro instalado', [['04.04.01', 1]]],
  // El kit del Excel incluye grifería y trampa.
  ['Lavatorio instalado', [['04.04.02', 1], ['04.04.06', 1], ['04.04.09', 1]]],
  ['Grifería de ducha', [['04.04.07', 1]]],
  ['Canalización PVC', [['05.02.02', 1]]],
  ['Cableado eléctrico', [['05.02.07', 1]]],
  ['Salida de alumbrado', [['05.01.01', 1]]],
  ['Tomacorriente doble', [['05.01.02', 1]]],
  ['Interruptor simple', [['05.01.03', 1]]],
  ['Luminaria LED', [['05.04.02', 1]]],
  ['Vereda de concreto', [['02.02.07', 10]]],
  ['Adoquinado', [['03.04.10', 1]]],
  ['Jardinería', [['03.04.13', 1]]],
  ['Limpieza final', [['03.09.08', 1]]],
];

/** Reemplazos que comparten una partida nueva se aplican juntos o no se aplican. */
export function gruposDeReemplazos(): (typeof REEMPLAZOS)[number][][] {
  const grupos: (typeof REEMPLAZOS)[number][][] = [];
  for (const r of REEMPLAZOS) {
    const codigos = new Set(r[1].map(([c]) => c));
    const unidos = grupos.filter((g) => g.some((x) => x[1].some(([c]) => codigos.has(c))));
    for (const g of unidos) grupos.splice(grupos.indexOf(g), 1);
    grupos.push([...unidos.flat(), r]);
  }
  return grupos;
}

/**
 * La estimación por área pasa al catálogo maestro. Las partidas del Excel no se
 * modifican. Se respeta lo que la empresa ya cambió: si apagó una partida del
 * Excel o le puso precios propios, esa sigue en uso.
 */
export async function reemplazarExcel(tx: Tx) {
  const filas = await tx.partida.findMany({
    include: { unidad: true, lineas: { include: { recurso: { select: { simulado: true } } } } },
  });
  const porCodigo = new Map(filas.map((p) => [p.codigo, p]));
  const prefijo = filas.map((p) => /^(C\d*M)02\.03\.01$/.exec(p.codigo)?.[1]).find(Boolean);
  const maestra = (codigo: string) => {
    const p = porCodigo.get(`${prefijo}${codigo}`);
    const unidad = PARTIDAS_MAESTRO.find((x) => x[0] === codigo)![2];
    return p?.activo && !p.metodo && p.unidad.codigo === unidad ? p : undefined;
  };
  const delExcel = (nombre: string) => {
    const i = PARTIDAS.findIndex((p) => p[1] === nombre);
    const [esp, , unidad] = PARTIDAS[i]!;
    const n = PARTIDAS.slice(0, i + 1).filter((p) => p[0] === esp).length;
    const p = porCodigo.get(`${esp}.${String(n).padStart(2, '0')}`);
    return p?.activo && p.metodo && p.unidad.codigo === unidad && p.lineas.some((l) => l.recurso.simulado)
      ? p
      : undefined;
  };

  for (const grupo of gruposDeReemplazos()) {
    const pares = grupo.flatMap(([nombre, nuevas]) =>
      nuevas.map(([codigo, factor]) => ({ anterior: delExcel(nombre), nueva: maestra(codigo), factor })),
    );
    if (pares.some((x) => !x.anterior || !x.nueva)) continue;
    for (const { anterior, nueva, factor } of pares)
      await tx.partida.update({
        where: { id: nueva!.id },
        data: {
          reemplaza: { push: anterior!.id },
          ...(factor
            ? {
                metodo: anterior!.metodo,
                cantidadBase: anterior!.cantidadBase?.times(factor) ?? null,
                sugerida: anterior!.sugerida,
              }
            : {}),
        },
      });
  }
}
