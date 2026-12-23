import { Decimal, decimal, redondear } from './decimal.js';

export const TIPOS_RECURSO = [
  'MATERIAL',
  'MANO_OBRA',
  'EQUIPO',
  'HERRAMIENTA',
  'TRANSPORTE',
  'SUBCONTRATO',
] as const;
export type TipoRecurso = (typeof TIPOS_RECURSO)[number];

/**
 * CANTIDAD:      `valor` es el consumo por unidad de partida.
 * CUADRILLA:     `valor` es el número de trabajadores o equipos;
 *                consumo = valor × horas de jornada / rendimiento diario.
 * PORCENTAJE_MO: `valor` es un porcentaje de la mano de obra de la partida.
 */
export const MODOS_LINEA = ['CANTIDAD', 'CUADRILLA', 'PORCENTAJE_MO'] as const;
export type ModoLinea = (typeof MODOS_LINEA)[number];

export interface LineaApu {
  tipo: TipoRecurso;
  modo: ModoLinea;
  valor: string;
  /** Porcentaje adicional de consumo. */
  desperdicio: string;
  precio: string;
}

export interface DatosApu {
  horasJornada: string;
  /** Unidades de partida que produce la cuadrilla por jornada. */
  rendimiento: string | null;
  lineas: readonly LineaApu[];
}

export interface ResultadoApu {
  /** Consumo final por unidad (o el porcentaje) y su costo, en el orden recibido. */
  lineas: { cantidad: string; parcial: string }[];
  /** Suma exactamente `precioUnitario`. */
  porTipo: Record<TipoRecurso, string>;
  precioUnitario: string;
}

/** Hay un insumo sin precio: el precio unitario está incompleto. Los porcentajes no usan precio. */
export const faltaPrecio = (lineas: readonly Pick<LineaApu, 'modo' | 'precio'>[]): boolean =>
  lineas.some((l) => l.modo !== 'PORCENTAJE_MO' && decimal(l.precio).eq(0));

const DECIMALES_CONSUMO = 6;
const DECIMALES_CUADRILLA = 4;

export function calcularApu(datos: DatosApu): ResultadoApu {
  const rendimiento = decimal(datos.rendimiento);
  const jornada = decimal(datos.horasJornada);
  const cero = new Decimal(0);

  const consumos = datos.lineas.map((l) => {
    const valor = decimal(l.valor);
    if (l.modo === 'PORCENTAJE_MO') return valor;
    const base =
      l.modo === 'CANTIDAD'
        ? valor
        : rendimiento.gt(0)
          ? valor.times(jornada).div(rendimiento).round(DECIMALES_CUADRILLA)
          : cero;
    return base.times(decimal(l.desperdicio).div(100).plus(1));
  });

  const directos = datos.lineas.map((l, i) =>
    l.modo === 'PORCENTAJE_MO' ? null : consumos[i]!.times(decimal(l.precio)),
  );
  // Una línea porcentual nunca forma parte de su propia base.
  const manoObra = datos.lineas.reduce(
    (t, l, i) => (l.tipo === 'MANO_OBRA' ? t.plus(directos[i] ?? 0) : t),
    cero,
  );
  const parciales = directos.map((d, i) => d ?? manoObra.times(consumos[i]!).div(100));

  // Se redondea solo el total: redondear cada línea acumularía diferencias.
  const total = parciales.reduce((t, p) => t.plus(p), cero).round(2);

  const exactos = Object.fromEntries(TIPOS_RECURSO.map((t) => [t, cero])) as Record<
    TipoRecurso,
    Decimal
  >;
  datos.lineas.forEach((l, i) => (exactos[l.tipo] = exactos[l.tipo].plus(parciales[i]!)));
  const redondos = TIPOS_RECURSO.map((t) => ({ tipo: t, valor: exactos[t].round(2) }));
  // La diferencia de céntimos va al rubro más alto, para que el desglose cuadre.
  const diferencia = total.minus(redondos.reduce((t, r) => t.plus(r.valor), cero));
  const mayor = redondos.reduce((a, b) => (b.valor.gt(a.valor) ? b : a));
  mayor.valor = mayor.valor.plus(diferencia);

  return {
    lineas: datos.lineas.map((_, i) => ({
      cantidad: consumos[i]!.round(DECIMALES_CONSUMO).toFixed(),
      parcial: redondear(parciales[i]!),
    })),
    porTipo: Object.fromEntries(redondos.map((r) => [r.tipo, redondear(r.valor)])) as Record<
      TipoRecurso,
      string
    >,
    precioUnitario: redondear(total),
  };
}
