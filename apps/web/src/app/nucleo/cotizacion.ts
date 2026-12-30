import {
  type DatosApu,
  type DatosCotizacion,
  type LineaApu,
  type ModoDescuento,
  type PartidaCotizacion,
  PISOS_MAXIMOS_ESTIMACION,
  type ResultadoCotizacion,
  type SeccionCotizacion,
  revisarCotizacion,
  type Tasa,
} from '@construct-cost/motor-calculo';

export type TipoObra = 'OBRA_NUEVA' | 'AMPLIACION' | 'REMODELACION' | 'ACABADOS';
export const NOMBRE_OBRA: Record<TipoObra, string> = {
  OBRA_NUEVA: 'Obra nueva',
  AMPLIACION: 'Ampliación',
  REMODELACION: 'Remodelación',
  ACABADOS: 'Acabados',
};

export type EstadoCotizacion = 'BORRADOR' | 'APROBADA' | 'ANULADA';
export const NOMBRE_ESTADO: Record<EstadoCotizacion, string> = {
  BORRADOR: 'Borrador',
  APROBADA: 'Aprobada',
  ANULADA: 'Anulada',
};

export interface Cliente {
  id: string;
  nombre: string;
  tipoDocumento: 'RUC' | 'DNI' | 'CE' | null;
  documento: string | null;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  direccion: string | null;
  notas: string | null;
  activo: boolean;
  version: number;
  proyectos: number;
}
export interface Proyecto {
  id: string;
  clienteId: string;
  cliente: { id: string; nombre: string };
  nombre: string;
  tipoObra: TipoObra;
  ubicacion: string | null;
  activo: boolean;
  version: number;
  cotizaciones: number;
}
interface ProyectoCotizado {
  id: string;
  nombre: string;
  tipoObra: TipoObra;
  ubicacion: string | null;
  cliente: { id: string; nombre: string };
}
export interface CotizacionResumen {
  id: string;
  numero: string;
  titulo: string | null;
  estado: EstadoCotizacion;
  /** Hay una versión posterior aprobada. */
  reemplazada: boolean;
  version: number;
  proyecto: ProyectoCotizado;
  pisos: number;
  areaTotal: string;
  costoDirecto: string;
  /** Nulo si la persona no puede ver márgenes. */
  total: string | null;
  actualizadoEn: string;
}
export type Margenes = Record<Tasa, string> & { descuentoModo: ModoDescuento; descuento: string };
export interface PartidaCotizada extends PartidaCotizacion {
  origenId: string | null;
  /** Qué cantidad del plano le corresponde. */
  origenPlano: string | null;
  codigo: string;
  nombre: string;
  especificacion: string | null;
  apu: (Omit<DatosApu, 'lineas'> & { lineas: (LineaApu & { simulado: boolean })[] }) | null;
}
export interface Cotizacion {
  id: string;
  numero: string;
  titulo: string | null;
  notas: string | null;
  condiciones: string | null;
  validezDias: number;
  estado: EstadoCotizacion;
  revision: number;
  versiones: { id: string; revision: number; estado: EstadoCotizacion }[];
  aprobadoPor: string | null;
  aprobadoEn: string | null;
  version: number;
  creadoPor: string;
  /** Empieza vacía y solo lleva lo que se agrega. */
  porActividades: boolean;
  proyecto: ProyectoCotizado;
  /** Plano del que salieron las áreas, con lo que mide ahora. */
  plano: {
    id: string;
    nombre: string;
    areas: string[];
    pendientes: string[];
    /** Tiene cantidades que esta cotización no usa todavía. */
    cantidades: boolean;
  } | null;
  areas: string[];
  margenes: Margenes | null;
  secciones: (SeccionCotizacion & { codigo: string; nombre: string })[];
  partidas: PartidaCotizada[];
}

const SIN_MARGENES: Margenes = {
  contingencia: '0',
  imprevistos: '0',
  transporte: '0',
  gastosGenerales: '0',
  utilidad: '0',
  igv: '0',
  descuentoModo: 'PORCENTAJE',
  descuento: '0',
};

export function paraCalcular(c: Cotizacion): DatosCotizacion {
  const { descuentoModo, descuento, ...tasas } = c.margenes ?? SIN_MARGENES;
  return { areas: c.areas, secciones: c.secciones, partidas: c.partidas, tasas, descuentoModo, descuento };
}

export interface PasoCotizacion {
  clave: 'partidas' | 'metrado' | 'totales' | 'aprobar';
  nombre: string;
  detalle: string;
  listo: boolean;
}
/** Avance de un borrador. Exige lo mismo que el servidor para aprobar. */
export function avance(c: Cotizacion, r: ResultadoCotizacion): PasoCotizacion[] {
  const { sinMetrado, sinPrecio, incompletas } = revisarCotizacion(paraCalcular(c), r);
  const n = c.partidas.filter((p) => r.partidas[p.id]!.activa).length;
  const precios = sinPrecio.length + incompletas.length;
  const medido = n > 0 && !sinMetrado.length;
  const conTotal = medido && !precios && Number(r.total) > 0;
  const faltan = (k: number) => (k === 1 ? 'Falta 1' : `Faltan ${k}`);
  return [
    { clave: 'partidas', nombre: 'Partidas', listo: n > 0, detalle: n ? `${n} en la cotización` : 'Agregue la primera' },
    {
      clave: 'metrado',
      nombre: 'Metrado',
      listo: medido,
      detalle: !n ? 'Pendiente' : sinMetrado.length ? `${faltan(sinMetrado.length)} por llenar` : 'Completo',
    },
    {
      clave: 'totales',
      nombre: 'Precios y totales',
      listo: conTotal,
      detalle: !n ? 'Pendiente' : precios ? `${faltan(precios)} por cotizar` : conTotal ? 'Revise gastos y utilidad' : 'Pendiente',
    },
    { clave: 'aprobar', nombre: 'Aprobar', listo: false, detalle: conTotal ? 'Lista para aprobar' : 'Pendiente' },
  ];
}

/** Lo que conviene revisar antes de entregar el precio. */
export function advertencias(c: Cotizacion, r: ResultadoCotizacion): string[] {
  const activas = c.partidas.filter((p) => r.partidas[p.id]!.activa);
  const nombres = (l: PartidaCotizada[]) =>
    l
      .slice(0, 4)
      .map((p) => p.nombre)
      .join(', ') + (l.length > 4 ? ` y ${l.length - 4} más` : '');
  const estimadas = activas.filter((p) => p.metradoManual === null && !p.metradoPlano && p.metodo);
  const revision = revisarCotizacion(paraCalcular(c), r);
  const [sinMetrado, sinPrecio, incompletas, simuladas] = (
    ['sinMetrado', 'sinPrecio', 'incompletas', 'simuladas'] as const
  ).map((k) => activas.filter((p) => revision[k].includes(p.id))) as [
    PartidaCotizada[],
    PartidaCotizada[],
    PartidaCotizada[],
    PartidaCotizada[],
  ];
  // En la vivienda completa el catálogo ya reparte: el lavatorio y su trampa usan el mismo conteo.
  const repetidas = c.porActividades
    ? [...Map.groupBy(activas.filter((p) => p.metradoPlano && p.metradoManual === null), (p) => p.origenPlano).values()].filter(
        (l) => l.length > 1,
      )
    : [];
  return [
    ...(c.areas.length > PISOS_MAXIMOS_ESTIMACION && estimadas.length
      ? [
          `La estimación por área sirve hasta ${PISOS_MAXIMOS_ESTIMACION} pisos. La cimentación no aumenta con los pisos: escriba los metrados de estructuras según los planos.`,
        ]
      : []),
    ...(sinMetrado.length ? [`Falta el metrado de: ${nombres(sinMetrado)}.`] : []),
    ...repetidas.map((l) => `Usan la misma cantidad del plano: ${nombres(l)}. Si se reparten el trabajo, corrija el metrado.`),
    ...(sinPrecio.length ? [`Falta el precio de: ${nombres(sinPrecio)}.`] : []),
    ...(incompletas.length
      ? [`Con insumos por cotizar, su precio está incompleto: ${nombres(incompletas)}.`]
      : []),
    ...(simuladas.length
      ? [`${simuladas.length} partidas usan precios simulados. Reemplácelos antes de entregar esta cotización.`]
      : []),
  ];
}
