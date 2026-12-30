import type { MetodoMetrado, MetradoPlano, ModoLinea, ResultadoApu, TipoRecurso } from '@construct-cost/motor-calculo';

export interface Unidad {
  id: string;
  codigo: string;
  nombre: string;
}
export interface Especialidad {
  id: string;
  padreId: string | null;
  codigo: string;
  nombre: string;
  orden: number;
  activo: boolean;
  version: number;
  partidas: number;
}
export interface Recurso {
  id: string;
  codigo: string;
  tipo: TipoRecurso;
  nombre: string;
  unidadId: string;
  unidad: { id: string; codigo: string };
  precio: string;
  simulado: boolean;
  proveedor: string | null;
  fuente: string | null;
  ubicacion: string | null;
  precioEn: string;
  activo: boolean;
  version: number;
  usos: number;
}
export interface PartidaResumen {
  id: string;
  codigo: string;
  nombre: string;
  especialidadId: string;
  unidad: { id: string; codigo: string };
  activo: boolean;
  /** La empresa la agregó. Las demás solo se ofrecen al agregar una partida. */
  enLista: boolean;
  /** Ausentes si la persona no puede ver precios. */
  precioUnitario?: string;
  simulado?: boolean;
  /** Algún insumo no tiene precio. */
  porCotizar?: boolean;
}
export interface LineaPartida {
  recursoId: string;
  codigo: string;
  tipo: TipoRecurso;
  nombre: string;
  unidad: string;
  precio: string;
  simulado: boolean;
  modo: ModoLinea;
  valor: string;
  desperdicio: string;
}
export interface PartidaDetalle extends PartidaResumen {
  unidadId: string;
  especificacion: string | null;
  rendimiento: string | null;
  metodo: MetodoMetrado | null;
  metradoPlano: MetradoPlano | null;
  cantidadBase: string | null;
  sugerida: boolean;
  /** Solo al consultar una partida. */
  sustituyeA?: { id: string; codigo: string; nombre: string }[];
  sustituidaPor?: { id: string; codigo: string; nombre: string }[];
  version: number;
  /** La propia de la partida o, si no tiene, la de la empresa. */
  horasJornada: string;
  jornadaEmpresa: string;
  porTipo: ResultadoApu['porTipo'];
  lineas: LineaPartida[];
}

export const NOMBRE_TIPO: Record<TipoRecurso, string> = {
  MATERIAL: 'Materiales',
  MANO_OBRA: 'Mano de obra',
  EQUIPO: 'Equipos',
  HERRAMIENTA: 'Herramientas',
  TRANSPORTE: 'Transporte',
  SUBCONTRATO: 'Subcontratos',
};

export const NOMBRE_METRADO_PLANO: Record<MetradoPlano, string> = {
  PUERTAS: 'Puertas',
  VENTANAS: 'Ventanas',
  MAMPARAS: 'Mamparas',
  MURO_SOGA: 'Muros de soga',
  MURO_CABEZA: 'Muros de cabeza',
  TARRAJEO_INTERIOR: 'Tarrajeo interior',
  EMPASTADO: 'Empastado de muros y cielo raso',
  PINTURA_INTERIOR: 'Pintura interior de muros',
  CONCRETO_COLUMNAS: 'Concreto de columnas',
  ENCOFRADO_COLUMNAS: 'Encofrado de columnas',
  INODOROS: 'Inodoros',
  LAVATORIOS: 'Lavatorios',
  DUCHAS: 'Duchas',
};
export const NOMBRE_METODO: Record<MetodoMetrado, string> = {
  AREA_TOTAL: 'Área total',
  AREA_PLANTA: 'Área del primer piso',
  PERIMETRO: 'Perímetro',
  FACHADA: 'Fachada',
  NIVELES: 'Número de pisos',
  FIJO: 'Cantidad fija',
};

/** Agrupa miles sobre el texto exacto, sin convertirlo a número binario. */
export function importe(v: string | null | undefined): string {
  if (!v) return '';
  const [entero = '0', decimales = ''] = v.split('.');
  return `${entero.replace(/\B(?=(\d{3})+$)/g, ',')}.${decimales.padEnd(2, '0')}`;
}

/** Las herramientas que se calculan como porcentaje no llevan precio. */
export const sinPrecio = (r: Pick<Recurso, 'precio' | 'unidad'>): boolean =>
  Number(r.precio) === 0 && r.unidad.codigo !== '%';

/** Completa hasta cuatro decimales, como en las hojas de análisis, sin quitar ninguno. */
export function cuatroDecimales(v: string): string {
  const [entero = '0', decimales = ''] = v.split('.');
  return `${entero || '0'}.${decimales.padEnd(4, '0')}`;
}

/**
 * Rendimiento = cuadrilla × jornada ÷ horas-hombre por unidad.
 * Las horas llegan con 4 decimales: de los rendimientos que las dan, elige el más redondo (0.8889 → 9).
 */
export function despejarRendimiento(cuadrilla: number, jornada: number, horas: number): string {
  const exacto = (cuadrilla * jornada) / horas;
  if (!Number.isFinite(exacto) || exacto <= 0) return '';
  for (const paso of [100, 10, 1, 0.1, 0.01, 0.001]) {
    const r = Number((Math.round(exacto / paso) * paso).toFixed(3));
    if (r > 0 && Math.abs((cuadrilla * jornada) / r - horas) < 0.00005) return String(r);
  }
  return String(Number(exacto.toFixed(4)));
}

/** Trabajadores de la cuadrilla. Los equipos no cuentan: no aportan horas-hombre. */
export const personal = (lineas: Pick<LineaPartida, 'tipo' | 'modo' | 'valor'>[]) =>
  lineas.reduce(
    (t, l) => t + (l.tipo === 'MANO_OBRA' && l.modo === 'CUADRILLA' ? Number(l.valor) || 0 : 0),
    0,
  );

/** Regla de tres, hasta 4 decimales. Un valor vacío o inválido queda como está. */
export function enProporcion(valor: string, de: number, a: number): string {
  const r = (Number(valor) * a) / de;
  return Number.isFinite(r) && r > 0 ? String(Number(r.toFixed(4))) : valor;
}

/** Quien usa la coma del teclado numérico no debe recibir un error. */
export const normalizarDecimal = (v: string) => v.trim().replace(',', '.');

const sinTildes = (v: string) =>
  v
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Todas las palabras deben aparecer, en cualquier orden y sin importar tildes. */
export function coincide(texto: string, busqueda: string): boolean {
  const t = sinTildes(texto);
  return sinTildes(busqueda)
    .split(/\s+/)
    .every((p) => t.includes(p));
}

/** Partidas de una especialidad, con las de sus clasificaciones, o de una sola clasificación. */
export function agrupar<P extends Pick<PartidaResumen, 'especialidadId'>>(
  especialidades: readonly Especialidad[],
  partidas: readonly P[],
  especialidadId: string,
  clasificacionId = '',
): (Omit<Especialidad, 'partidas'> & { partidas: P[] })[] {
  return enArbol(especialidades)
    .filter((e) => (clasificacionId ? e.id === clasificacionId : e.id === especialidadId || e.padreId === especialidadId))
    .map((e) => ({ ...e, partidas: partidas.filter((p) => p.especialidadId === e.id) }))
    .filter((e) => e.partidas.length);
}

/** Especialidades en orden, con cada subespecialidad debajo de la suya. */
export function enArbol(lista: readonly Especialidad[]): (Especialidad & { nivel: 0 | 1 })[] {
  return lista
    .filter((e) => !e.padreId)
    .flatMap((e) => [
      { ...e, nivel: 0 as const },
      ...lista.filter((h) => h.padreId === e.id).map((h) => ({ ...h, nivel: 1 as const })),
    ]);
}
