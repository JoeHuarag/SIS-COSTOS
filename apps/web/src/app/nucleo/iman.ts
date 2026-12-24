import type { Punto } from '@construct-cost/motor-calculo';

type Matriz = readonly number[];
/** Códigos del lector de PDF que hacen falta para seguir las líneas. */
export type Codigos = Record<
  | 'save'
  | 'restore'
  | 'transform'
  | 'paintFormXObjectBegin'
  | 'paintFormXObjectEnd'
  | 'beginAnnotation'
  | 'endAnnotation'
  | 'constructPath'
  | 'endPath',
  number
>;
/** x1, y1, x2, y2 */
export type Segmento = readonly [number, number, number, number];

const SEGMENTOS_MAXIMOS = 400_000;
/** Más corto suele ser letra, trama o trozo de curva, no una esquina. */
const LARGO_MINIMO = 3;

const por = (a: Matriz, b: Matriz): Matriz => [
  a[0]! * b[0]! + a[2]! * b[1]!,
  a[1]! * b[0]! + a[3]! * b[1]!,
  a[0]! * b[2]! + a[2]! * b[3]!,
  a[1]! * b[2]! + a[3]! * b[3]!,
  a[0]! * b[4]! + a[2]! * b[5]! + a[4]!,
  a[1]! * b[4]! + a[3]! * b[5]! + a[5]!,
];

/** Líneas rectas dibujadas en la página, en las mismas unidades que los contornos. */
export function segmentosDe(
  { fnArray, argsArray }: { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> },
  op: Codigos,
  vista: Matriz,
  largoMinimo = LARGO_MINIMO,
): Segmento[] {
  const lista: Segmento[] = [];
  const pila: Matriz[] = [];
  let m = vista;
  let enNota = false;
  for (let i = 0; i < fnArray.length && lista.length < SEGMENTOS_MAXIMOS; i++) {
    const args = argsArray[i] as unknown[] | null;
    switch (fnArray[i]) {
      case op.save:
        pila.push(m);
        break;
      case op.restore:
      case op.paintFormXObjectEnd:
        m = pila.pop() ?? vista;
        break;
      case op.transform:
        m = por(m, args as number[]);
        break;
      case op.paintFormXObjectBegin:
        pila.push(m);
        if (args?.[0]) m = por(m, args[0] as number[]);
        break;
      case op.beginAnnotation:
        enNota = true;
        break;
      case op.endAnnotation:
        enNota = false;
        break;
      case op.constructPath: {
        const [pintar, [trazos]] = args as [number, [ArrayLike<number> | null]];
        // Sin pintar es solo un recorte: no se ve.
        if (!enNota && pintar !== op.endPath && trazos?.length) recorrer(trazos, m, lista, largoMinimo);
      }
    }
  }
  return lista;
}

/** 0 mover, 1 línea, 2 curva, 3 curva simple, 4 cerrar. */
function recorrer(d: ArrayLike<number>, m: Matriz, lista: Segmento[], largoMinimo: number) {
  const en = (i: number): Punto => [
    m[0]! * d[i]! + m[2]! * d[i + 1]! + m[4]!,
    m[1]! * d[i]! + m[3]! * d[i + 1]! + m[5]!,
  ];
  let inicio: Punto = [0, 0];
  let actual = inicio;
  const linea = (b: Punto) => {
    if (Math.hypot(b[0] - actual[0], b[1] - actual[1]) >= largoMinimo) lista.push([...actual, ...b]);
    actual = b;
  };
  for (let i = 0; i < d.length; ) {
    const tipo = d[i++];
    if (tipo === 0) {
      inicio = actual = en(i);
      i += 2;
    } else if (tipo === 1) {
      linea(en(i));
      i += 2;
    } else if (tipo === 2) {
      actual = en(i + 4);
      i += 6;
    } else if (tipo === 3) {
      actual = en(i + 2);
      i += 4;
    } else if (tipo === 4) linea(inicio);
    else return;
  }
}

const CELDA = 24;
/** Las esquinas de un CAD no siempre se tocan: se admite esta separación. */
const HOLGURA = 1;

/** Encuentra la esquina o el cruce de líneas más cercano al cursor. */
export class Iman {
  private readonly celdas = new Map<number, Segmento[]>();

  constructor(segmentos: readonly Segmento[]) {
    for (const s of segmentos) {
      const pasos = Math.ceil((Math.hypot(s[2] - s[0], s[3] - s[1]) / CELDA) * 2);
      let previa = NaN;
      for (let i = 0; i <= pasos; i++) {
        const clave = this.clave(
          Math.floor((s[0] + ((s[2] - s[0]) * i) / pasos) / CELDA),
          Math.floor((s[1] + ((s[3] - s[1]) * i) / pasos) / CELDA),
        );
        if (clave === previa) continue;
        previa = clave;
        const celda = this.celdas.get(clave);
        if (celda) celda.push(s);
        else this.celdas.set(clave, [s]);
      }
    }
  }

  get vacio() {
    return !this.celdas.size;
  }

  private readonly clave = (x: number, y: number) => x * 1e6 + y;

  buscar([x, y]: Punto, radio: number): Punto | null {
    const cerca = new Set<Segmento>();
    // Un margen de celda: la línea se muestrea y puede rozar la esquina de una celda.
    const r = radio + CELDA / 2;
    for (let i = Math.floor((x - r) / CELDA); i <= Math.floor((x + r) / CELDA); i++)
      for (let j = Math.floor((y - r) / CELDA); j <= Math.floor((y + r) / CELDA); j++)
        for (const s of this.celdas.get(this.clave(i, j)) ?? [])
          if (distanciaA(s, x, y) <= radio) cerca.add(s);

    let mejor: Punto | null = null;
    let menor = radio;
    const probar = (px: number, py: number) => {
      const d = Math.hypot(px - x, py - y);
      if (d < menor) {
        menor = d;
        mejor = [px, py];
      }
    };
    const l = [...cerca].slice(0, 400);
    for (const [i, a] of l.entries()) {
      probar(a[0], a[1]);
      probar(a[2], a[3]);
      for (let j = i + 1; j < l.length; j++) {
        const c = cruce(a, l[j]!);
        if (c) probar(...c);
      }
    }
    return mejor;
  }
}

function distanciaA([x1, y1, x2, y2]: Segmento, x: number, y: number) {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const t = Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x1 + t * dx - x, y1 + t * dy - y);
}

function cruce(a: Segmento, b: Segmento): [number, number] | null {
  const [ax, ay] = [a[2] - a[0], a[3] - a[1]];
  const [bx, by] = [b[2] - b[0], b[3] - b[1]];
  const [la, lb] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
  const den = ax * by - ay * bx;
  // Casi paralelas: el cruce sería impreciso.
  if (Math.abs(den) < 0.05 * la * lb) return null;
  const t = ((b[0] - a[0]) * by - (b[1] - a[1]) * bx) / den;
  const u = ((b[0] - a[0]) * ay - (b[1] - a[1]) * ax) / den;
  const [ha, hb] = [HOLGURA / la, HOLGURA / lb];
  if (t < -ha || t > 1 + ha || u < -hb || u > 1 + hb) return null;
  return [a[0] + t * ax, a[1] + t * ay];
}
