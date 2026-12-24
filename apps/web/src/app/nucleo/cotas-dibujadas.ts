import type { Segmento } from './iman';
import type { Texto } from './lectura-plano';

/**
 * AutoCAD exporta las letras SHX como trazos, no como texto. Sus números siguen el alfabeto
 * simple de Hershey, de dominio público: aquí se reconocen por su forma.
 */
const NUMEROS = [
  '9,21 6,20 4,17 3,12 3,9 4,4 6,1 9,0 11,0 14,1 16,4 17,9 17,12 16,17 14,20 11,21 9,21',
  '6,17 8,18 11,21 11,0',
  '4,16 4,17 5,19 6,20 8,21 12,21 14,20 15,19 16,17 16,15 15,13 13,10 3,0 17,0',
  '5,21 16,21 10,13 13,13 15,12 16,11 17,8 17,6 16,3 14,1 11,0 8,0 5,1 4,2 3,4',
  '13,0 13,21 3,7 18,7',
  '15,21 5,21 4,12 5,13 8,14 11,14 14,13 16,11 17,8 17,6 16,3 14,1 11,0 8,0 5,1 4,2 3,4',
  '16,18 15,20 12,21 10,21 7,20 5,17 4,12 4,7 5,3 7,1 10,0 11,0 14,1 16,3 17,6 17,7 16,10 14,12 11,13 10,13 7,12 5,10 4,7',
  '7,0 17,21 3,21',
  '8,21 5,20 4,18 4,16 5,14 7,13 11,12 14,11 16,9 17,7 17,4 16,2 15,1 12,0 8,0 5,1 4,2 3,4 3,7 4,9 6,11 9,12 13,13 15,14 16,16 16,18 15,20 12,21 8,21',
  '16,14 15,11 13,9 10,8 9,8 6,9 4,11 3,14 3,15 4,18 6,20 9,21 10,21 13,20 15,18 16,14 16,9 15,4 13,1 10,0 8,0 5,1 4,3',
];

type P = [number, number];

/** Puntos repartidos por los trazos, con alto 1 y centrados. */
function muestra(segmentos: readonly Segmento[]): { puntos: P[]; ancho: number } {
  const xs = segmentos.flatMap((s) => [s[0], s[2]]);
  const ys = segmentos.flatMap((s) => [s[1], s[3]]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const alto = y1 - y0 || 1;
  const puntos = segmentos.flatMap(([a, b, c, d]) => {
    const n = Math.max(1, Math.ceil((Math.hypot(c - a, d - b) / alto) * 16));
    return Array.from({ length: n + 1 }, (_, i): P => [
      (a + ((c - a) * i) / n - (x0 + x1) / 2) / alto,
      (b + ((d - b) * i) / n - y0) / alto,
    ]);
  });
  return { puntos, ancho: (x1 - x0) / alto };
}

const MODELOS = NUMEROS.map((n) => {
  const p = n.split(' ').map((q) => q.split(',').map(Number) as P);
  return muestra(p.slice(1).map((q, i) => [...p[i]!, ...q] as Segmento));
});

function numero(segmentos: readonly Segmento[]): number | null {
  const g = muestra(segmentos);
  const lejos = (a: readonly P[], b: readonly P[], k: number) =>
    a.reduce((t, p) => t + Math.min(...b.map((q) => Math.hypot(p[0] * k - q[0], p[1] - q[1]))), 0) / a.length;
  const notas = MODELOS.map((m, n) => {
    const k = m.ancho / (g.ancho || 1);
    // La letra puede estar algo más ancha o angosta que el modelo.
    if (k < 0.6 || k > 1.7) return { n, e: 1 };
    const escalado = g.puntos.map(([x, y]): P => [x * k, y]);
    return { n, e: Math.max(lejos(escalado, m.puntos, 1), lejos(m.puntos, escalado, 1)) };
  }).sort((a, b) => a.e - b.e);
  return notas[0]!.e < 0.04 && notas[1]!.e > notas[0]!.e * 1.4 ? notas[0]!.n : null;
}

interface Trazo {
  s: Segmento[];
  x: number;
  y: number;
  /** Diagonal de su caja. */
  d: number;
}

/** Junta los segmentos que se tocan. Un número es un solo trazo. */
function trazosDe(segmentos: readonly Segmento[], maximo: number): Trazo[] {
  const cortos = segmentos.filter((s) => Math.hypot(s[2] - s[0], s[3] - s[1]) <= maximo);
  const raiz = cortos.map((_, i) => i);
  const de = (i: number): number => {
    while (raiz[i] !== i) i = raiz[i] = raiz[raiz[i]!]!;
    return i;
  };
  const puntas = new Map<string, number>();
  cortos.forEach((s, i) => {
    for (const k of [`${s[0].toFixed(2)},${s[1].toFixed(2)}`, `${s[2].toFixed(2)},${s[3].toFixed(2)}`]) {
      const j = puntas.get(k);
      if (j === undefined) puntas.set(k, i);
      else raiz[de(i)] = de(j);
    }
  });
  const grupos = new Map<number, Segmento[]>();
  cortos.forEach((s, i) => {
    const r = de(i);
    const g = grupos.get(r);
    if (g) g.push(s);
    else grupos.set(r, [s]);
  });
  return [...grupos.values()].flatMap((s) => {
    if (s.length > 60) return [];
    const xs = s.flatMap((q) => [q[0], q[2]]);
    const ys = s.flatMap((q) => [q[1], q[3]]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const d = Math.hypot(x1 - x0, y1 - y0);
    return d > maximo * 1.5 ? [] : [{ s, x: (x0 + x1) / 2, y: (y0 + y1) / 2, d }];
  });
}

/** Lee «3.92» en una fila de trazos, en el sentido dado. */
function leer(fila: readonly Trazo[], ux: number, uy: number): { texto: string; alto: number } | null {
  // Ejes de lectura: x hacia la derecha de la letra, y hacia arriba.
  const girar = (x: number, y: number): P => [x * ux + y * uy, x * uy - y * ux];
  const l = fila
    .map(({ s }) => {
      const g = s.map((q) => [...girar(q[0], q[1]), ...girar(q[2], q[3])] as unknown as Segmento);
      const ys = g.flatMap((q) => [q[1], q[3]]);
      const xs = g.flatMap((q) => [q[0], q[2]]);
      return { g, x: (Math.min(...xs) + Math.max(...xs)) / 2, y0: Math.min(...ys), y1: Math.max(...ys) };
    })
    .sort((a, b) => a.x - b.x);
  const base = Math.min(...l.map((q) => q.y0));
  const alto = Math.max(...l.map((q) => q.y1)) - base;
  let texto = '';
  for (const q of l) {
    if (q.y1 - q.y0 < alto * 0.2) {
      // El punto va abajo: así no se confunde 6.09 con 60.9 de cabeza.
      if (q.y0 - base > alto * 0.15) return null;
      texto += '.';
    } else {
      if (q.y1 - q.y0 < alto * 0.85) return null;
      const n = numero(q.g);
      if (n === null) return null;
      texto += n;
    }
  }
  return /^\d{0,2}\.\d{2}$/.test(texto) ? { texto, alto } : null;
}

/** Cotas escritas con trazos. Una línea del dibujo rara vez pasa por número: lo confirma su línea de cota. */
export function cotasDibujadas(segmentos: readonly Segmento[], hoja: { w: number; h: number }): Texto[] {
  const maximo = Math.max(hoja.w, hoja.h) / 40;
  const trazos = trazosDe(segmentos, maximo);
  const celdas = new Map<string, number[]>();
  const clave = (x: number, y: number) => `${Math.floor(x / maximo)},${Math.floor(y / maximo)}`;
  trazos.forEach((t, i) => {
    // Todo número tiene quiebres: una línea suelta no lo es.
    if (t.s.length < 2) return;
    const k = clave(t.x, t.y);
    const c = celdas.get(k);
    if (c) c.push(i);
    else celdas.set(k, [i]);
  });
  const lista: Texto[] = [];
  // Cada punto decimal es el ancla: sus números están en línea a ambos lados.
  for (const punto of trazos) {
    const cerca: Trazo[] = [];
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        for (const k of celdas.get(clave(punto.x + i * maximo, punto.y + j * maximo)) ?? []) {
          const t = trazos[k]!;
          const r = Math.hypot(t.x - punto.x, t.y - punto.y);
          if (t !== punto && t.d > punto.d * 5 && r < t.d * 3) cerca.push(t);
        }
    if (cerca.length < 2 || cerca.length > 30) continue;
    const hallado = lectura(punto, cerca);
    if (hallado) lista.push(hallado);
  }
  return lista;
}

function lectura(punto: Trazo, cerca: readonly Trazo[]): Texto | null {
  const parejas = cerca
    .flatMap((a) => cerca.map((b) => ({ a, b, r: Math.hypot(a.x - b.x, a.y - b.y) })))
    // Dos números vecinos: del mismo tamaño y pegados.
    .filter(({ a, b, r }) => a !== b && r < Math.max(a.d, b.d) * 1.3 && a.d < b.d * 1.6 && b.d < a.d * 1.6);
  for (const { a, b, r } of parejas) {
    const [ux, uy] = [(b.x - a.x) / r, (b.y - a.y) / r];
    const t = (q: Trazo) => (q.x - punto.x) * ux + (q.y - punto.y) * uy;
    // a y b son los dos decimales, a la derecha del punto.
    if (t(a) <= 0 || t(b) <= t(a) || t(a) > a.d * 1.1) continue;
    const enFila = cerca
      .filter((q) => {
        const n = (q.y - a.y) * ux - (q.x - a.x) * uy;
        return q !== a && q !== b && Math.abs(n) < a.d * 0.12 && t(q) < 0 && t(q) > -a.d * 1.7 && q.d < a.d * 1.6;
      })
      .sort((p, q) => t(q) - t(p));
    // Lo que está más lejos es de la cota vecina.
    if (enFila[0] && t(enFila[0]) < -a.d * 0.85) enFila.length = 0;
    for (let n = Math.min(2, enFila.length); n >= 0; n--) {
      const fila = [...enFila.slice(0, n), punto, a, b];
      const l = leer(fila, ux, uy);
      // Si a la izquierda queda un trazo que no es número, la lectura no es segura.
      if (l && (n || !enFila.length))
        return { ...l, x: fila.reduce((s, q) => s + q.x, 0) / fila.length, y: fila.reduce((s, q) => s + q.y, 0) / fila.length };
    }
  }
  return null;
}
