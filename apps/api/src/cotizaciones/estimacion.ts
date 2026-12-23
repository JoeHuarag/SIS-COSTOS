import { faltaPrecio } from '@construct-cost/motor-calculo';
import type { ApuCopiado } from './copia.js';

interface Candidata {
  id: string;
  especialidadId: string;
  reemplaza: string[];
  apu: Pick<ApuCopiado, 'lineas'>;
}

/**
 * Decide qué partidas entran en una cotización nueva. Las que se reemplazan
 * entre sí forman un grupo y nunca entran a la vez: van las nuevas si a
 * ninguna le falta un precio; si no, las anteriores, en el lugar de las nuevas.
 */
export function elegirPartidas<T extends Candidata>(partidas: readonly T[]): T[] {
  const porId = new Map(partidas.map((p) => [p.id, p]));
  const vecinas = new Map<string, string[]>(partidas.map((p) => [p.id, []]));
  for (const p of partidas)
    for (const anterior of p.reemplaza.filter((id) => porId.has(id))) {
      vecinas.get(p.id)!.push(anterior);
      vecinas.get(anterior)!.push(p.id);
    }

  const elegidas = new Map<string, T>();
  const vistas = new Set<string>();
  for (const { id } of partidas) {
    if (vistas.has(id)) continue;
    const grupo: T[] = [];
    const pendientes = [id];
    for (let x = pendientes.pop(); x; x = pendientes.pop()) {
      if (vistas.has(x)) continue;
      vistas.add(x);
      grupo.push(porId.get(x)!);
      pendientes.push(...vecinas.get(x)!);
    }
    const nuevas = grupo.filter((p) => p.reemplaza.some((r) => porId.has(r)));
    const anteriores = grupo.filter((p) => !nuevas.includes(p));
    if (!nuevas.length || !nuevas.some((p) => faltaPrecio(p.apu.lineas)))
      for (const p of nuevas.length ? nuevas : grupo) elegidas.set(p.id, p);
    else
      for (const p of anteriores) {
        const destino = partidas.find((n) => n.reemplaza.includes(p.id))!;
        elegidas.set(p.id, { ...p, especialidadId: destino.especialidadId });
      }
  }
  return partidas.flatMap((p) => elegidas.get(p.id) ?? []);
}
