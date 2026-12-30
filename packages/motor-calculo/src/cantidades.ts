import { Decimal, decimal } from './decimal.js';
import type { Medida, Punto } from './plano.js';

/** Lo que se reconoce en una planta. Los muros van en metros; lo demás, en unidades. */
export const CLASES_CANTIDAD = [
  'PUERTA',
  'VENTANA',
  'MAMPARA',
  'MURO',
  'MURO_PERIMETRO',
  'MURO_BAJO',
  'COLUMNA',
  'INODORO',
  'LAVATORIO',
  'DUCHA',
] as const;
export type ClaseCantidad = (typeof CLASES_CANTIDAD)[number];

export interface Cantidad {
  id: string;
  /** Contorno al que pertenece: de ahí salen los pisos en los que se repite. */
  medidaId: string;
  clase: ClaseCantidad;
  codigo: string;
  /** En un piso. */
  cantidad: string;
  /** Ancho del vano, espesor del muro o lado de la columna, en metros. */
  ancho: string | null;
  /** Altura, o el otro lado de la columna. */
  alto: string | null;
  /** Solo lo confirmado entra al presupuesto. */
  confirmada: boolean;
  lugares: readonly Punto[];
}

/** Metrados que salen de las cantidades. Cada partida del catálogo puede usar uno. */
export const METRADOS_PLANO = [
  'PUERTAS',
  'VENTANAS',
  'MAMPARAS',
  'MURO_SOGA',
  'MURO_CABEZA',
  'TARRAJEO_INTERIOR',
  'EMPASTADO',
  'PINTURA_INTERIOR',
  'CONCRETO_COLUMNAS',
  'ENCOFRADO_COLUMNAS',
  'INODOROS',
  'LAVATORIOS',
  'DUCHAS',
] as const;
export type MetradoPlano = (typeof METRADOS_PLANO)[number];
export const UNIDAD_METRADO: Record<MetradoPlano, string> = {
  PUERTAS: 'und',
  VENTANAS: 'm²',
  MAMPARAS: 'm²',
  MURO_SOGA: 'm²',
  MURO_CABEZA: 'm²',
  TARRAJEO_INTERIOR: 'm²',
  EMPASTADO: 'm²',
  PINTURA_INTERIOR: 'm²',
  CONCRETO_COLUMNAS: 'm³',
  ENCOFRADO_COLUMNAS: 'm²',
  INODOROS: 'und',
  LAVATORIOS: 'und',
  DUCHAS: 'und',
};

export interface ResumenCantidades {
  /** Lo que no aparece aquí se sigue estimando por área. */
  metrados: Partial<Record<MetradoPlano, string>>;
  /** Qué falta para usar más de lo leído. */
  pendientes: string[];
}

const cero = new Decimal(0);
/** Desde este espesor el muro es de cabeza. */
const ESPESOR_CABEZA = 0.2;

export function resumirCantidades(
  cantidades: readonly Cantidad[],
  medidas: readonly Medida[],
  areas: readonly string[],
  alturaMuros: string | null,
): ResumenCantidades {
  const metrados: ResumenCantidades['metrados'] = {};
  const pendientes: string[] = [];
  if (!cantidades.length) return { metrados, pendientes };

  const pisosDe = new Map(medidas.filter((m) => m.tipo === 'AREA').map((m) => [m.id, m.pisos]));
  const cubiertos = new Set(cantidades.filter((c) => c.confirmada).flatMap((c) => pisosDe.get(c.medidaId) ?? []));
  const faltan = areas.map((_, i) => i + 1).filter((n) => !cubiertos.has(n));
  const porConfirmar = cantidades.filter((c) => !c.confirmada).length;
  if (porConfirmar) pendientes.push(`${porConfirmar} por confirmar. No entran al presupuesto hasta marcarlas.`);
  // Con un piso sin leer, la suma quedaría corta: se sigue estimando todo.
  if (faltan.length) {
    pendientes.push(`Faltan las cantidades del piso ${faltan.join(', ')}. Mientras tanto todo se estima por área.`);
    return { metrados, pendientes };
  }

  const de = (...clases: ClaseCantidad[]) =>
    cantidades
      .filter((c) => c.confirmada && clases.includes(c.clase))
      .map((c) => ({ ...c, total: decimal(c.cantidad).times(pisosDe.get(c.medidaId)?.length ?? 0) }));
  type Fila = ReturnType<typeof de>[number];
  const suma = (l: readonly Fila[], valor: (c: Fila) => Decimal) => l.reduce((t, c) => t.plus(valor(c)), cero);
  const unidades = (clave: MetradoPlano, clase: ClaseCantidad) => {
    const l = de(clase);
    if (l.length) metrados[clave] = suma(l, (c) => c.total).toFixed(3);
  };
  unidades('PUERTAS', 'PUERTA');
  unidades('INODOROS', 'INODORO');
  unidades('LAVATORIOS', 'LAVATORIO');
  unidades('DUCHAS', 'DUCHA');

  const area = (c: Fila) => c.total.times(decimal(c.ancho)).times(decimal(c.alto));
  const vanos = (clave: MetradoPlano, clase: ClaseCantidad, nombre: string) => {
    const l = de(clase);
    const sin = l.filter((c) => !c.ancho || !c.alto);
    if (sin.length)
      pendientes.push(`Falta el ancho o el alto de ${[...new Set(sin.map((c) => c.codigo || nombre))].join(', ')}.`);
    else if (l.length) metrados[clave] = suma(l, area).toFixed(3);
  };
  vanos('VENTANAS', 'VENTANA', 'una ventana');
  vanos('MAMPARAS', 'MAMPARA', 'una mampara');

  const columnas = de('COLUMNA');
  const muros = de('MURO', 'MURO_PERIMETRO');
  if (!alturaMuros) {
    if (columnas.length || muros.length) pendientes.push('Escriba la altura de piso a techo para medir muros y columnas.');
    return { metrados, pendientes };
  }
  const h = decimal(alturaMuros);
  if (columnas.some((c) => !c.ancho || !c.alto)) pendientes.push('Faltan los lados de una columna.');
  else if (columnas.length) {
    metrados.CONCRETO_COLUMNAS = suma(columnas, (c) => area(c).times(h)).toFixed(3);
    metrados.ENCOFRADO_COLUMNAS = suma(columnas, (c) =>
      c.total.times(decimal(c.ancho).plus(decimal(c.alto))).times(2).times(h),
    ).toFixed(3);
  }
  if (!muros.length) return { metrados, pendientes };
  const bajos = de('MURO_BAJO');
  if (bajos.some((c) => !c.alto)) {
    pendientes.push('Falta la altura del muro bajo o parapeto.');
    return { metrados, pendientes };
  }
  // El largo de los muros incluye sus ventanas y no incluye puertas ni mamparas.
  const huecos = suma(de('VENTANA'), area);
  const esCabeza = (c: Fila) => Number(c.ancho ?? 0) >= ESPESOR_CABEZA;
  const areaMuro = (c: Fila) => c.total.times(c.clase === 'MURO_BAJO' ? decimal(c.alto) : h);
  const todos = [...muros, ...bajos];
  let soga = suma(todos.filter((c) => !esCabeza(c)), areaMuro);
  let cabeza = suma(todos.filter(esCabeza), areaMuro);
  const positivo = (v: Decimal) => (v.lt(0) ? cero : v);
  if (soga.gt(0)) soga = positivo(soga.minus(huecos));
  else cabeza = positivo(cabeza.minus(huecos));
  metrados.MURO_SOGA = soga.toFixed(3);
  metrados.MURO_CABEZA = cabeza.toFixed(3);
  // Un muro interior se tarrajea por dos caras; el del perímetro y el bajo, por una.
  const caras = positivo(suma(todos, (c) => areaMuro(c).times(c.clase === 'MURO' ? 2 : 1)).minus(huecos));
  metrados.TARRAJEO_INTERIOR = caras.toFixed(3);
  metrados.PINTURA_INTERIOR = caras.toFixed(3);
  // El empastado incluye el cielo raso.
  metrados.EMPASTADO = caras.plus(areas.reduce((t, a) => t.plus(decimal(a)), cero)).toFixed(3);
  return { metrados, pendientes };
}
