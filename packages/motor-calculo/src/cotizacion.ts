import { calcularApu, type DatosApu, TIPOS_RECURSO, type TipoRecurso } from './apu.js';
import { Decimal, decimal, redondear } from './decimal.js';

export const METODOS_METRADO = [
  'AREA_TOTAL',
  'AREA_PLANTA',
  'PERIMETRO',
  'FACHADA',
  'NIVELES',
  'FIJO',
] as const;
export type MetodoMetrado = (typeof METODOS_METRADO)[number];

/** Vivienda a la que corresponden las cantidades base: 2 pisos de 95 m². */
export const AREA_REFERENCIA = 95;
export const PISOS_REFERENCIA = 2;
/** Desde aquí la estimación por área deja de ser razonable para estructuras. */
export const PISOS_MAXIMOS_ESTIMACION = 3;

/** Lo que no se puede instalar por fracciones se estima en enteros. */
const UNIDADES_ENTERAS = ['und', 'punto', 'juego'];

export const TASAS = [
  'contingencia',
  'imprevistos',
  'transporte',
  'gastosGenerales',
  'utilidad',
  'igv',
] as const;
export type Tasa = (typeof TASAS)[number];
export const MODOS_DESCUENTO = ['PORCENTAJE', 'MONTO'] as const;
export type ModoDescuento = (typeof MODOS_DESCUENTO)[number];

export interface SeccionCotizacion {
  id: string;
  padreId: string | null;
  incluida: boolean;
}
export interface PartidaCotizacion {
  id: string;
  seccionId: string;
  incluida: boolean;
  unidad: string;
  metodo: MetodoMetrado | null;
  cantidadBase: string | null;
  /** Medido en el plano: reemplaza a la estimación por área. */
  metradoPlano?: string | null;
  /** Escrito a mano: manda sobre los demás. */
  metradoManual: string | null;
  /** Reemplaza al precio del APU. */
  precioManual: string | null;
  apu: DatosApu | null;
}
export interface DatosCotizacion {
  /** Área techada de cada piso, del primero al último. */
  areas: readonly string[];
  /** Porcentajes. Todos se aplican al costo directo, salvo el IGV. */
  tasas: Record<Tasa, string>;
  descuentoModo: ModoDescuento;
  descuento: string;
  secciones: readonly SeccionCotizacion[];
  partidas: readonly PartidaCotizacion[];
}

export type Rubro = TipoRecurso | 'SIN_DETALLE';
export const RUBROS: readonly Rubro[] = [...TIPOS_RECURSO, 'SIN_DETALLE'];

export interface ResultadoPartida {
  metrado: string;
  precioUnitario: string;
  /** Cero si la partida o su especialidad están excluidas. */
  parcial: string;
  activa: boolean;
}
export interface ResultadoCotizacion {
  partidas: Record<string, ResultadoPartida>;
  /** El total de una especialidad incluye el de sus subespecialidades. */
  secciones: Record<string, { total: string; participacion: string; activa: boolean }>;
  /** Suma exactamente el costo directo. */
  porRubro: Record<Rubro, string>;
  areaTotal: string;
  costoDirecto: string;
  contingencia: string;
  imprevistos: string;
  transporte: string;
  gastosGenerales: string;
  utilidad: string;
  subtotal: string;
  descuento: string;
  baseImponible: string;
  igv: string;
  total: string;
  porM2SinIgv: string;
  porM2: string;
}

const cero = new Decimal(0);

function factor(metodo: MetodoMetrado, areas: readonly Decimal[]): Decimal {
  const total = areas.reduce((t, a) => t.plus(a), cero);
  if (total.lte(0)) return cero;
  const raiz = (a: Decimal) => a.div(AREA_REFERENCIA).sqrt();
  switch (metodo) {
    case 'AREA_TOTAL':
      return total.div(AREA_REFERENCIA * PISOS_REFERENCIA);
    case 'AREA_PLANTA':
      return areas[0]!.div(AREA_REFERENCIA);
    case 'PERIMETRO':
      return raiz(areas[0]!);
    case 'FACHADA':
      return areas.reduce((t, a) => t.plus(raiz(a)), cero).div(PISOS_REFERENCIA);
    case 'NIVELES':
      return new Decimal(areas.length).div(PISOS_REFERENCIA);
    case 'FIJO':
      return new Decimal(1);
  }
}

export function estimarMetrado(
  metodo: MetodoMetrado | null,
  cantidadBase: string | null,
  unidad: string,
  areas: readonly string[],
): string {
  if (!metodo) return '0.000';
  const v = decimal(cantidadBase).times(factor(metodo, areas.map(decimal)));
  // Se redondea antes de subir al entero: 5.0000000001 son 5 unidades, no 6.
  return UNIDADES_ENTERAS.includes(unidad)
    ? v.round(8).round(0, 3 /* hacia arriba */).toFixed(3)
    : v.toFixed(3);
}

/** Reparte `total` en proporción; la diferencia de céntimos va al mayor. */
function repartir(total: Decimal, partes: Map<Rubro, Decimal>): Map<Rubro, Decimal> {
  const r = new Map([...partes].map(([k, v]) => [k, v.round(2)]));
  const diferencia = total.minus([...r.values()].reduce((t, v) => t.plus(v), cero));
  const [mayor] = [...r].reduce((a, b) => (b[1].gt(a[1]) ? b : a));
  return r.set(mayor, r.get(mayor)!.plus(diferencia));
}

export function calcularCotizacion(d: DatosCotizacion): ResultadoCotizacion {
  const seccion = new Map(d.secciones.map((s) => [s.id, s]));
  const activa = (id: string): boolean => {
    const s = seccion.get(id);
    return !!s?.incluida && (!s.padreId || activa(s.padreId));
  };

  const partidas: Record<string, ResultadoPartida> = {};
  const porSeccion = new Map(d.secciones.map((s) => [s.id, cero]));
  const porRubro = new Map<Rubro, Decimal>(RUBROS.map((r) => [r, cero]));
  let directo = cero;

  for (const p of d.partidas) {
    const metrado =
      p.metradoManual === null && (p.metradoPlano ?? null) === null
        ? estimarMetrado(p.metodo, p.cantidadBase, p.unidad, d.areas)
        : decimal(p.metradoManual ?? p.metradoPlano!).toFixed(3);
    const apu = p.precioManual === null && p.apu ? calcularApu(p.apu) : null;
    const precio = apu ? new Decimal(apu.precioUnitario) : decimal(p.precioManual).round(2);
    const incluida = p.incluida && activa(p.seccionId);
    const parcial = incluida ? new Decimal(metrado).times(precio).round(2) : cero;
    partidas[p.id] = {
      metrado,
      precioUnitario: redondear(precio),
      parcial: redondear(parcial),
      activa: incluida,
    };
    if (!incluida) continue;
    directo = directo.plus(parcial);
    for (let id: string | null = p.seccionId; id; id = seccion.get(id)?.padreId ?? null)
      porSeccion.set(id, porSeccion.get(id)!.plus(parcial));
    const partes = new Map<Rubro, Decimal>(
      apu
        ? TIPOS_RECURSO.map((t) => [t, new Decimal(apu.porTipo[t]).times(metrado)])
        : [['SIN_DETALLE', parcial]],
    );
    for (const [r, v] of repartir(parcial, partes)) porRubro.set(r, porRubro.get(r)!.plus(v));
  }

  const porcentaje = (base: Decimal, tasa: string) => base.times(decimal(tasa)).div(100).round(2);
  const adicional = {
    contingencia: porcentaje(directo, d.tasas.contingencia),
    imprevistos: porcentaje(directo, d.tasas.imprevistos),
    transporte: porcentaje(directo, d.tasas.transporte),
    gastosGenerales: porcentaje(directo, d.tasas.gastosGenerales),
    utilidad: porcentaje(directo, d.tasas.utilidad),
  };
  const subtotal = Object.values(adicional).reduce((t, v) => t.plus(v), directo);
  const pedido =
    d.descuentoModo === 'MONTO' ? decimal(d.descuento).round(2) : porcentaje(subtotal, d.descuento);
  const descuento = pedido.gt(subtotal) ? subtotal : pedido;
  const baseImponible = subtotal.minus(descuento);
  const igv = porcentaje(baseImponible, d.tasas.igv);
  const total = baseImponible.plus(igv);
  const area = d.areas.reduce((t, a) => t.plus(decimal(a)), cero);
  const porArea = (v: Decimal) => redondear(area.gt(0) ? v.div(area) : cero);

  return {
    partidas,
    secciones: Object.fromEntries(
      [...porSeccion].map(([id, v]) => [
        id,
        {
          total: redondear(v),
          participacion: (directo.gt(0) ? v.times(100).div(directo) : cero).toFixed(1),
          activa: activa(id),
        },
      ]),
    ),
    porRubro: Object.fromEntries([...porRubro].map(([r, v]) => [r, redondear(v)])) as Record<
      Rubro,
      string
    >,
    areaTotal: redondear(area),
    costoDirecto: redondear(directo),
    contingencia: redondear(adicional.contingencia),
    imprevistos: redondear(adicional.imprevistos),
    transporte: redondear(adicional.transporte),
    gastosGenerales: redondear(adicional.gastosGenerales),
    utilidad: redondear(adicional.utilidad),
    subtotal: redondear(subtotal),
    descuento: redondear(descuento),
    baseImponible: redondear(baseImponible),
    igv: redondear(igv),
    total: redondear(total),
    porM2SinIgv: porArea(baseImponible),
    porM2: porArea(total),
  };
}
