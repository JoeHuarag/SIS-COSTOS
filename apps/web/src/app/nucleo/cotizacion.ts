import {
  type DatosApu,
  type DatosCotizacion,
  type LineaApu,
  type ModoDescuento,
  type PartidaCotizacion,
  PISOS_MAXIMOS_ESTIMACION,
  type ResultadoCotizacion,
  type SeccionCotizacion,
  type Tasa,
  faltaPrecio,
} from '@construct-cost/motor-calculo';

export type TipoObra = 'OBRA_NUEVA' | 'AMPLIACION' | 'REMODELACION' | 'ACABADOS';
export const NOMBRE_OBRA: Record<TipoObra, string> = {
  OBRA_NUEVA: 'Obra nueva',
  AMPLIACION: 'Ampliación',
  REMODELACION: 'Remodelación',
  ACABADOS: 'Acabados',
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
  estado: 'BORRADOR' | 'ANULADA';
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
  estado: 'BORRADOR' | 'ANULADA';
  version: number;
  creadoPor: string;
  proyecto: ProyectoCotizado;
  /** Plano del que salieron las áreas, con lo que mide ahora. */
  plano: { id: string; nombre: string; areas: string[]; pendientes: string[] } | null;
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

/** Lo que conviene revisar antes de entregar el precio. */
export function advertencias(c: Cotizacion, r: ResultadoCotizacion): string[] {
  const activas = c.partidas.filter((p) => r.partidas[p.id]!.activa);
  const nombres = (l: PartidaCotizada[]) =>
    l
      .slice(0, 4)
      .map((p) => p.nombre)
      .join(', ') + (l.length > 4 ? ` y ${l.length - 4} más` : '');
  const estimadas = activas.filter((p) => p.metradoManual === null && p.metodo);
  const sinMetrado = activas.filter((p) => Number(r.partidas[p.id]!.metrado) === 0);
  const sinPrecio = activas.filter((p) => Number(r.partidas[p.id]!.precioUnitario) === 0);
  const incompletas = activas.filter(
    (p) => p.precioManual === null && p.apu && faltaPrecio(p.apu.lineas) && !sinPrecio.includes(p),
  );
  const simuladas = activas.filter(
    (p) => p.precioManual === null && p.apu?.lineas.some((l) => l.simulado),
  );
  return [
    ...(c.areas.length > PISOS_MAXIMOS_ESTIMACION && estimadas.length
      ? [
          `La estimación por área sirve hasta ${PISOS_MAXIMOS_ESTIMACION} pisos. La cimentación no aumenta con los pisos: escriba los metrados de estructuras según los planos.`,
        ]
      : []),
    ...(sinMetrado.length ? [`Encendidas con metrado cero: ${nombres(sinMetrado)}.`] : []),
    ...(sinPrecio.length ? [`Encendidas con precio cero: ${nombres(sinPrecio)}.`] : []),
    ...(incompletas.length
      ? [`Con insumos por cotizar, su precio está incompleto: ${nombres(incompletas)}.`]
      : []),
    ...(simuladas.length
      ? [`${simuladas.length} partidas usan precios simulados. Reemplácelos antes de entregar esta cotización.`]
      : []),
  ];
}
