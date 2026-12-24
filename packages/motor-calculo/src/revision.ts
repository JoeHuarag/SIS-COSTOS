import { faltaPrecio, type LineaApu } from './apu.js';
import type { DatosCotizacion, PartidaCotizacion, ResultadoCotizacion } from './cotizacion.js';

export interface RevisionCotizacion {
  /** Estas tres impiden aprobar. */
  sinMetrado: string[];
  sinPrecio: string[];
  incompletas: string[];
  /** Con precios referenciales: se aprueba solo si la persona lo acepta. */
  simuladas: string[];
}

/** Partidas incluidas que conviene revisar antes de entregar el precio. */
export function revisarCotizacion(d: DatosCotizacion, r: ResultadoCotizacion): RevisionCotizacion {
  const elegir = (cumple: (p: PartidaCotizacion) => boolean) =>
    d.partidas.filter((p) => r.partidas[p.id]!.activa && cumple(p)).map((p) => p.id);
  const cero = (v: string) => Number(v) === 0;
  const lineas = (p: PartidaCotizacion): readonly (LineaApu & { simulado?: boolean })[] =>
    p.precioManual === null ? (p.apu?.lineas ?? []) : [];
  return {
    sinMetrado: elegir((p) => cero(r.partidas[p.id]!.metrado)),
    sinPrecio: elegir((p) => cero(r.partidas[p.id]!.precioUnitario)),
    incompletas: elegir((p) => !cero(r.partidas[p.id]!.precioUnitario) && faltaPrecio(lineas(p))),
    simuladas: elegir((p) => lineas(p).some((l) => l.simulado)),
  };
}
