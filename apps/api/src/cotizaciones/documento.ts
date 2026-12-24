import {
  type DatosCotizacion,
  importeEnLetras,
  type ResultadoCotizacion,
  type Tasa,
} from '@construct-cost/motor-calculo';

export interface Emision {
  empresa: {
    razonSocial: string;
    ruc: string | null;
    direccion: string | null;
    telefono: string | null;
    correo: string | null;
    representanteLegal: string | null;
  };
  cliente: {
    nombre: string;
    tipoDocumento: string | null;
    documento: string | null;
    contacto: string | null;
    direccion: string | null;
  };
  proyecto: { nombre: string; ubicacion: string | null; tipoObra: string };
}

export type Fila =
  | { tipo: 'seccion'; nivel: 1 | 2; item: string; nombre: string; total: string }
  | { tipo: 'partida'; item: string; nombre: string; unidad: string; metrado: string; precio: string; parcial: string };

export interface Documento extends Emision {
  numero: string;
  titulo: string | null;
  estado: string;
  fecha: Date;
  validezDias: number;
  condiciones: string | null;
  aprobadoPor: string | null;
  simbolo: string;
  areas: readonly string[];
  areaTotal: string;
  filas: Fila[];
  costoDirecto: string;
  /** Solo los porcentajes que se aplican. */
  adicionales: { nombre: string; tasa: string; importe: string }[];
  subtotal: string;
  descuento: { modo: 'PORCENTAJE' | 'MONTO'; valor: string; importe: string } | null;
  baseImponible: string;
  igv: { tasa: string; importe: string };
  total: string;
  letras: string;
}

const OBRA: Record<string, string> = {
  OBRA_NUEVA: 'Obra nueva',
  AMPLIACION: 'Ampliación',
  REMODELACION: 'Remodelación',
  ACABADOS: 'Acabados',
};
const ADICIONALES: readonly [Exclude<Tasa, 'igv'>, string][] = [
  ['contingencia', 'Contingencia'],
  ['imprevistos', 'Imprevistos'],
  ['transporte', 'Transporte'],
  ['gastosGenerales', 'Gastos generales'],
  ['utilidad', 'Utilidad'],
];
const MONEDAS: Record<string, [string, string]> = {
  PEN: ['S/', 'SOLES'],
  USD: ['US$', 'DÓLARES AMERICANOS'],
};

interface Origen {
  numero: string;
  titulo: string | null;
  estado: string;
  moneda: string;
  condiciones: string | null;
  validezDias: number;
  aprobadoPor: string | null;
  aprobadoEn: Date | null;
  datos: DatosCotizacion;
  calculo: ResultadoCotizacion;
  emision: Emision;
  secciones: readonly { id: string; padreId: string | null; nombre: string }[];
  partidas: readonly { id: string; seccionId: string; nombre: string; unidad: string }[];
}

/** Lo que ve el cliente: nada de notas internas, códigos ni APU. */
export function armarDocumento(c: Origen): Documento {
  const { calculo: r, datos } = c;
  const filas: Fila[] = [];
  const activas = c.partidas.filter((p) => r.partidas[p.id]!.activa);
  const agregar = (seccionId: string, item: string): number => {
    const propias = activas.filter((p) => p.seccionId === seccionId);
    propias.forEach((p, i) => {
      const { metrado, precioUnitario, parcial } = r.partidas[p.id]!;
      const { nombre, unidad } = p;
      filas.push({ tipo: 'partida', item: `${item}.${i + 1}`, nombre, unidad, metrado, precio: precioUnitario, parcial });
    });
    return propias.length;
  };
  let n = 0;
  for (const s of c.secciones.filter((x) => !x.padreId)) {
    const hijas = c.secciones.filter((h) => h.padreId === s.id && activas.some((p) => p.seccionId === h.id));
    if (!hijas.length && !activas.some((p) => p.seccionId === s.id)) continue;
    const item = String(++n);
    filas.push({ tipo: 'seccion', nivel: 1, item, nombre: s.nombre, total: r.secciones[s.id]!.total });
    let k = agregar(s.id, item);
    for (const h of hijas) {
      const sub = `${item}.${++k}`;
      filas.push({ tipo: 'seccion', nivel: 2, item: sub, nombre: h.nombre, total: r.secciones[h.id]!.total });
      agregar(h.id, sub);
    }
  }
  const [simbolo, moneda] = MONEDAS[c.moneda] ?? [c.moneda, c.moneda];
  return {
    ...c.emision,
    proyecto: { ...c.emision.proyecto, tipoObra: OBRA[c.emision.proyecto.tipoObra] ?? c.emision.proyecto.tipoObra },
    numero: c.numero,
    titulo: c.titulo,
    estado: c.estado,
    fecha: c.aprobadoEn ?? new Date(),
    validezDias: c.validezDias,
    condiciones: c.condiciones,
    aprobadoPor: c.aprobadoPor,
    simbolo,
    areas: datos.areas,
    areaTotal: r.areaTotal,
    filas,
    costoDirecto: r.costoDirecto,
    adicionales: ADICIONALES.filter(([t]) => Number(datos.tasas[t])).map(([t, nombre]) => ({
      nombre,
      tasa: datos.tasas[t],
      importe: r[t],
    })),
    subtotal: r.subtotal,
    descuento: Number(datos.descuento)
      ? { modo: datos.descuentoModo, valor: datos.descuento, importe: r.descuento }
      : null,
    baseImponible: r.baseImponible,
    igv: { tasa: datos.tasas.igv, importe: r.igv },
    total: r.total,
    letras: importeEnLetras(r.total, moneda),
  };
}

export const fechaLarga = (d: Date) =>
  new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Lima' }).format(d);
export const conMiles = (v: string) => v.replace(/\B(?=(\d{3})+(?!\d))(?<!\.\d*)/g, ',');
/** «18.00» → «18» */
export const tasaCorta = (t: string) => String(Number(t));
export const AVISO: Record<string, string> = { BORRADOR: 'BORRADOR', ANULADA: 'ANULADA' };
