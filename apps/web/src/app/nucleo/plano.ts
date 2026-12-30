import type { EstadoCotizacion } from './cotizacion';
import type { Cantidad, ClaseCantidad, Escala, Medida } from '@construct-cost/motor-calculo';

export interface PlanoResumen {
  id: string;
  nombre: string;
  tipo: string;
  tamano: number;
  version: number;
  creadoPor: string;
  creadoEn: string;
  proyecto: { id: string; nombre: string; cliente: { nombre: string } };
  areas: string[];
  pendientes: string[];
  cotizaciones: { id: string; numero: string; estado: EstadoCotizacion }[];
}
export interface Plano extends PlanoResumen {
  escalas: Escala[];
  medidas: Medida[];
  cantidades: Cantidad[];
  alturaMuros: string | null;
}

export const NOMBRE_CLASE: Record<ClaseCantidad, string> = {
  PUERTA: 'Puerta',
  VENTANA: 'Ventana',
  MAMPARA: 'Mampara',
  MURO: 'Muro interior',
  MURO_PERIMETRO: 'Muro del perímetro',
  MURO_BAJO: 'Muro bajo o parapeto',
  COLUMNA: 'Columna',
  INODORO: 'Inodoro',
  LAVATORIO: 'Lavatorio',
  DUCHA: 'Ducha',
};
export const esMuro = (c: ClaseCantidad) => c.startsWith('MURO');
/** Qué medidas pide cada elemento. */
export const pideAncho = (c: ClaseCantidad) => !['INODORO', 'LAVATORIO', 'DUCHA'].includes(c);
export const pideAlto = (c: ClaseCantidad) => ['VENTANA', 'MAMPARA', 'MURO_BAJO', 'COLUMNA'].includes(c);

export const PLANOS_ADMITIDOS = '.pdf,.jpg,.jpeg,.png';
const TAMANO_MAXIMO = 25 * 1024 * 1024;

/** Motivo por el que no se puede subir, antes de esperar la carga. */
export function problemaDe(archivo: File): string {
  if (/\.(dwg|dxf|rvt|skp)$/i.test(archivo.name)) return 'Exporte el plano a PDF y súbalo en ese formato';
  if (!/\.(pdf|jpe?g|png)$/i.test(archivo.name)) return 'Use un plano en PDF, JPG o PNG';
  if (!archivo.size) return 'El archivo está vacío';
  if (archivo.size > TAMANO_MAXIMO) return 'El plano no debe pasar de 25 MB';
  return '';
}

export const rutaSubida = (proyectoId: string, archivo: File) =>
  `planos?${new URLSearchParams({ proyectoId, nombre: archivo.name.slice(-200) })}`;
/** Sin tipo propio: el servidor lo reconoce por el contenido. */
export const cuerpoSubida = (archivo: File) => archivo.slice(0, archivo.size, 'application/octet-stream');
