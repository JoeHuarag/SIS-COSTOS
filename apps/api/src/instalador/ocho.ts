import { randomUUID } from 'node:crypto';
import type { Tx } from '../comun/bd.js';
import { ESPECIALIDADES } from './catalogo.js';

/** Dónde queda cada especialidad del Excel inicial. */
const DESTINO: Record<string, readonly string[]> = {
  '01': ['01', '02', '03', '26', '27'],
  '02': ['04', '05', '06', '07', '08'],
  '03': ['10', '09', '11', '12', '13', '14', '15', '16', '17', '23', '24', '25'],
  '04': ['18'],
  '05': ['19'],
  '07': ['20'],
  '08': ['21', '22'],
};

/**
 * Deja ocho especialidades principales: separa las instalaciones mecánicas de
 * las eléctricas y ubica las del Excel dentro de ellas, como clasificaciones.
 * Lo que la empresa creó o cambió de nombre queda donde está. Las cotizaciones
 * guardan su propia copia y no cambian.
 */
export async function ochoEspecialidades(tx: Tx, empresaId: string) {
  let todas = await tx.especialidad.findMany();
  const prefijo = todas.map((e) => /^(C\d*M)02\.03$/.exec(e.codigo)?.[1]).find(Boolean);
  if (!prefijo) return;
  const maestra = (codigo: string) => todas.find((e) => e.codigo === prefijo + codigo);
  const cambiar = (id: string, data: { codigo?: string; nombre?: string; padreId?: string; activo?: boolean }) =>
    tx.especialidad.update({ where: { id }, data: { ...data, version: { increment: 1 } } });

  const mecanicas = maestra('05.05');
  const ocupado = todas.some((e) => e.codigo.startsWith(`${prefijo}08`));
  if (mecanicas?.nombre === 'Instalaciones mecánicas' && maestra('05') && !ocupado) {
    // De atrás hacia adelante: cada código queda libre antes de usarse.
    const mover = async (de: string, a: string) => {
      const inicio = prefijo + de;
      const nuevo = (codigo: string) => prefijo + a + codigo.slice(inicio.length);
      const suyo = (codigo: string) => codigo === inicio || codigo.startsWith(`${inicio}.`);
      for (const e of todas.filter((x) => suyo(x.codigo))) await cambiar(e.id, { codigo: nuevo(e.codigo) });
      const partidas = await tx.partida.findMany({
        where: { codigo: { startsWith: `${inicio}.` } },
        select: { id: true, codigo: true },
      });
      for (const p of partidas)
        await tx.partida.update({
          where: { id: p.id },
          data: { codigo: nuevo(p.codigo), version: { increment: 1 } },
        });
    };
    await mover('07', '08');
    await mover('06', '07');
    await mover('05.05', '06.01');

    const base = { empresaId, orden: mecanicas.orden };
    const principal = { ...base, id: randomUUID(), codigo: `${prefijo}06`, nombre: 'Instalaciones mecánicas' };
    await tx.especialidad.create({ data: principal });
    await cambiar(mecanicas.id, { nombre: 'Climatización y ventilación', padreId: principal.id });
    const equipos = { ...base, id: randomUUID(), codigo: `${prefijo}06.02`, nombre: 'Ascensores y grupos electrógenos' };
    await tx.especialidad.create({ data: { ...equipos, padreId: principal.id } });
    for (const [de, a] of [['12', '01'], ['13', '02']])
      await tx.partida.updateMany({
        where: { codigo: `${prefijo}06.01.${de}`, especialidadId: mecanicas.id },
        data: { codigo: `${prefijo}06.02.${a}`, especialidadId: equipos.id, version: { increment: 1 } },
      });

    todas = await tx.especialidad.findMany();
    for (const [codigo, anterior, nombre] of [
      ['05', 'Instalaciones eléctricas y mecánicas', 'Instalaciones eléctricas'],
      ['08', 'Instalaciones de comunicaciones', 'Comunicaciones y sistemas especiales'],
    ] as const) {
      const e = maestra(codigo);
      if (e?.nombre === anterior) await cambiar(e.id, { nombre });
    }

    const conPartidas = new Set((await tx.partida.findMany({ select: { especialidadId: true } })).map((p) => p.especialidadId));
    for (const [destino, codigos] of Object.entries(DESTINO)) {
      const nueva = maestra(destino);
      if (!nueva || nueva.padreId) continue;
      for (const codigo of codigos) {
        const e = todas.find((x) => x.codigo === codigo);
        if (!e || e.nombre !== ESPECIALIDADES[Number(codigo) - 1]) continue;
        // Solo hay dos niveles: lo que contenía pasa a su nueva principal.
        await tx.especialidad.updateMany({ where: { padreId: e.id }, data: { padreId: nueva.id } });
        await cambiar(e.id, { padreId: nueva.id, activo: e.activo && conPartidas.has(e.id) });
      }
    }
  }

  // Las ocho primero; dentro de cada una, el orden que ya tenían.
  todas = await tx.especialidad.findMany({ orderBy: [{ orden: 'asc' }, { codigo: 'asc' }] });
  const propia = (e: (typeof todas)[number]) => (new RegExp(`^${prefijo}\\d\\d$`).test(e.codigo) ? e.codigo : '~');
  const principales = todas.filter((e) => !e.padreId).sort((a, b) => (propia(a) < propia(b) ? -1 : propia(a) > propia(b) ? 1 : 0));
  const enOrden = principales.flatMap((e) => [e, ...todas.filter((h) => h.padreId === e.id)]);
  for (const [i, e] of enOrden.entries())
    if (e.orden !== i + 1) await tx.especialidad.update({ where: { id: e.id }, data: { orden: i + 1 } });
}
