import type { Escala, Medida, Punto } from '@construct-cost/motor-calculo';
import type { Segmento } from './iman';

/** Texto del plano, con el centro y el alto en unidades de la página. */
export interface Texto {
  texto: string;
  x: number;
  y: number;
  alto: number;
}
export interface LecturaPagina {
  /** Metros por unidad de página. */
  factor: number;
  /** COTAS: comprobada con las cotas. ROTULO: solo la dice el plano, hay que confirmarla. */
  origen: 'COTAS' | 'ROTULO';
  contornos: { puntos: Punto[]; pisos: number[] }[];
  /** El rótulo dice otra escala que las cotas. */
  otroTamano?: boolean;
}

const largo = ([a, b, c, d]: Segmento) => Math.hypot(c - a, d - b);
const PUNTO_PDF = 0.0254 / 72;

// ---------- Escala ----------

/**
 * Compara cada cota escrita con la línea que acota. En muchos estilos la línea sobresale
 * de las marcas, siempre lo mismo: largo = metros × k + sobrante. Gana la recta en que
 * coinciden más cotas.
 */
function escalaPorCotas(segmentos: readonly Segmento[], textos: readonly Texto[]): { f: number; extremos: Punto[] } | null {
  type Voto = { s: Segmento; lejos: number; v: number; l: number; cota: number; alto: number };
  let votos: Voto[] = [];
  textos.forEach((t, cota) => {
    if (!/^\d{0,2}[.,]\d{2}$/.test(t.texto)) return;
    const v = Number(t.texto.replace(',', '.'));
    if (v < 0.5) return;
    const alto = Math.max(t.alto, 2);
    for (const s of segmentos) {
      const l = largo(s);
      if (l < alto * 2) continue;
      const [ux, uy] = [(s[2] - s[0]) / l, (s[3] - s[1]) / l];
      const [dx, dy] = [t.x - (s[0] + s[2]) / 2, t.y - (s[1] + s[3]) / 2];
      const lejos = Math.abs(dx * uy - dy * ux);
      if (lejos < alto * 2 && Math.abs(dx * ux + dy * uy) < l * 0.12)
        votos.push({ s, lejos, v, l, cota, alto });
    }
  });
  // Las cotas largas son las más exactas.
  votos = votos.sort((a, b) => b.v - a.v).slice(0, 150);
  let mejor: { n: number; error: number; k: number; c: number; iguales: Voto[] } | null = null;
  const probar = (k: number, c: number, minimo: number) => {
    const iguales = votos.filter((o) => Math.abs(o.l - k * o.v - c) < 1 + 0.004 * o.l);
    const n = new Set(iguales.map((o) => o.cota)).size;
    if (n < minimo || n < (mejor?.n ?? 0)) return;
    const m = iguales.length;
    const [sv, sl] = [iguales.reduce((s, o) => s + o.v, 0) / m, iguales.reduce((s, o) => s + o.l, 0) / m];
    const vv = iguales.reduce((s, o) => s + (o.v - sv) ** 2, 0);
    // Ajuste fino con todas las que coinciden.
    const fino = c && vv > 0.5 ? iguales.reduce((s, o) => s + (o.v - sv) * (o.l - sl), 0) / vv : c ? k : sl / sv;
    const error = iguales.reduce((s, o) => s + Math.abs(o.l - k * o.v - c), 0) / m;
    if (n > (mejor?.n ?? 0) || error < mejor!.error) mejor = { n, error, k: fino, c, iguales };
  };
  for (const a of votos) probar(a.l / a.v, 0, 3);
  for (const [i, a] of votos.entries())
    for (const b of votos.slice(i + 1)) {
      if (a.v - b.v < 0.3) continue;
      const k = (a.l - b.l) / (a.v - b.v);
      const c = a.l - k * a.v;
      if (k > 0 && c > 0 && c < Math.min(a.alto, b.alto) * 4) probar(k, c, 4);
    }
  const m = mejor as { k: number; c: number; iguales: Voto[] } | null;
  if (!m) return null;
  // Dónde empieza y termina cada cota reconocida, sin el sobrante.
  // Un muro puede medir lo mismo: la línea de la cota es la más cercana al número.
  const suyas = m.iguales.filter((a) => !m.iguales.some((b) => b.cota === a.cota && b.lejos < a.lejos));
  const extremos = suyas.flatMap(({ s, l }): Punto[] => {
    const [x, y] = [((s[2] - s[0]) / l) * (m.c / 2), ((s[3] - s[1]) / l) * (m.c / 2)];
    return [[s[0] + x, s[1] + y], [s[2] - x, s[3] - y]];
  });
  return { f: 1 / m.k, extremos };
}

function escalaPorRotulo(textos: readonly Texto[]): number | null {
  const veces = new Map<number, number>();
  for (const t of textos)
    for (const m of t.texto.matchAll(/(?:^|[^\d])1\s*[:/]\s*(\d{2,3})(?!\d)/g)) {
      const n = Number(m[1]);
      if (n >= 20 && n <= 500) veces.set(n, (veces.get(n) ?? 0) + 1);
    }
  const [n] = [...veces].sort((a, b) => b[1] - a[1])[0] ?? [];
  return n ? n * PUNTO_PDF : null;
}

// ---------- Pisos ----------

const llano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();

const ORDINALES = [
  'PRIMER', 'SEGUND', 'TERCER', 'CUART', 'QUINT', 'SEXT', 'SEPTIM', 'OCTAV', 'NOVEN', 'DECIM',
];

/** «PLANTA TERCER Y CUARTO PISO» → 3 y 4. «TÍPICA 2DO AL 5TO PISO» → 2 a 5. */
export function pisosDe(texto: string): number[] {
  const t = llano(texto)
    .replace(/(ESC\w*\W*)?\d+\s*[:/]\s*\d+/g, ' ')
    .replace(/\bN\.?P\.?T.*/, ' ');
  if (!/\b(PISOS?|NIVEL(ES)?|PLANTA)\b/.test(t) || ACABADO.test(t)) return [];
  if (/^\W*PLANTA BAJA\W*$/.test(t)) return [1];
  const hallados: { n: number; i: number }[] = [];
  ORDINALES.forEach((o, k) => {
    for (const m of t.matchAll(new RegExp(`\\b${o}[OA]?\\b`, 'g'))) hallados.push({ n: k + 1, i: m.index });
  });
  for (const m of t.matchAll(/(?<![\d.,+]|X\s?|\s-)(\d{1,2})\s*(?:ER|DO|RO|TO|MO|VO|NO|°|º|\*)?(?![\d.,A-Z]|\s?X\b)/g)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 60) hallados.push({ n, i: m.index });
  }
  hallados.sort((a, b) => a.i - b.i);
  // «Vivienda de 5 pisos» dice cuántos son, no cuál es.
  if (hallados.length === 1 && /\b(PISOS|NIVELES)\b/.test(t)) return [];
  const [a, b] = hallados;
  if (hallados.length === 2 && a!.n < b!.n && /\bAL?\b/.test(t.slice(a!.i, b!.i)))
    return Array.from({ length: b!.n - a!.n + 1 }, (_, i) => a!.n + i);
  return [...new Set(hallados.map((h) => h.n))].sort((x, y) => x - y);
}

/** «Piso cerámico 45 x 45» es un material. */
const ACABADO = /CERAMIC|PORCELAN|LAMINAD|MADERA|ACABAD|VINIL|CEMENTO|PULIDO|PARQUET|TERMINAD/;
const NO_ES_PLANTA = /\b(CORTE|SECCION|ELEVACION|FACHADA|UBICACION|LOCALIZACION|DETALLE|ISOMETRI)/;
const ROTULO = /\b(LAMINA|ESCALA|PROYECTO|PROPIETARI|PROFESIONAL|FECHA|DIBUJO|PLANO|FIRMA)/;

// ---------- Contorno ----------

/** Lado de cada celda, en metros. */
const CELDA = 0.05;
const MURO_MIN = 0.08;
const MURO_MAX = 0.28;
const AREA_MINIMA = 15;
/** Aire alrededor de la hoja, para las plantas pegadas al borde. */
const MARGEN = 2;
const CELDAS_MAXIMAS = 6e6;

type S = [number, number, number, number];
type P2 = readonly [number, number];

/** Hasta dónde puede sobresalir una línea de su marca, en metros. */
const SOBRANTE = 0.25;

/**
 * Descarta las cotas: líneas con una marca a 45° cerca de cada extremo, o con su número leído,
 * y las auxiliares que terminan en esas marcas. Dos auxiliares de «.15» parecen un muro.
 */
function sinCotas(segmentos: readonly S[], extremos: readonly P2[]): S[] {
  const marcas: { x: number; y: number; r: number | null }[] = extremos.map(([x, y]) => ({ x, y, r: null }));
  for (const s of segmentos) {
    const l = largo(s);
    if (l >= 0.03 && l <= 0.4)
      marcas.push({ x: (s[0] + s[2]) / 2, y: (s[1] + s[3]) / 2, r: Math.atan2(s[3] - s[1], s[2] - s[0]) });
  }
  const celdas = new Map<string, number[]>();
  const clave = (x: number, y: number) => `${Math.floor(x / SOBRANTE)},${Math.floor(y / SOBRANTE)}`;
  marcas.forEach((m, i) => {
    const k = clave(m.x, m.y);
    const c = celdas.get(k);
    if (c) c.push(i);
    else celdas.set(k, [i]);
  });
  /** Marcas que están sobre la línea, junto a su primer extremo. */
  const junto = ([a, b, c, d]: readonly number[], inclinadas: boolean, sirve: (i: number) => boolean) => {
    const l = Math.hypot(c! - a!, d! - b!);
    const [ux, uy] = [(c! - a!) / l, (d! - b!) / l];
    const lista: number[] = [];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const k of celdas.get(clave(a! + i * SOBRANTE, b! + j * SOBRANTE)) ?? []) {
          const m = marcas[k]!;
          const t = (m.x - a!) * ux + (m.y - b!) * uy;
          const n = (m.y - b!) * ux - (m.x - a!) * uy;
          if (t < -0.02 || t > Math.min(SOBRANTE, l * 0.45) || Math.abs(n) > 0.02 || !sirve(k)) continue;
          const seno = m.r === null ? 0.7 : Math.abs(Math.sin(m.r - Math.atan2(uy, ux)));
          if (!inclinadas || (seno > 0.4 && seno < 0.92)) lista.push(k);
        }
    return lista;
  };
  const alReves = (s: S) => [s[2], s[3], s[0], s[1]];
  const deCota = new Set<number>();
  const todas = () => true;
  const quedan = segmentos.filter((s) => {
    if (largo(s) <= 0.2) return false;
    const a = junto(s, true, todas);
    const b = a.length ? junto(alReves(s), true, todas) : [];
    if (!b.length) return true;
    for (const k of [...a, ...b]) deCota.add(k);
    return false;
  });
  const usada = (k: number) => deCota.has(k);
  // Las largas se conservan: en una esquina entrante la cota nace sobre el propio muro.
  return quedan.filter((s) => largo(s) > 1.5 || (!junto(s, false, usada).length && !junto(alReves(s), false, usada).length));
}

class Malla {
  readonly d: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
    d?: Uint8Array,
  ) {
    this.d = d ?? new Uint8Array(w * h);
  }

  private n?: number;
  get celdas() {
    return (this.n ??= this.d.reduce((t, v) => t + v, 0));
  }
  /** Si la mayor parte de la otra mancha está en esta. */
  contiene(otra: Malla) {
    let comunes = 0;
    for (let i = 0; i < this.d.length; i++) comunes += this.d[i]! & otra.d[i]!;
    return comunes > otra.celdas / 2;
  }

  /** Rellena la franja entre dos líneas paralelas. */
  franja(q: readonly (readonly [number, number])[]) {
    const ys = q.map((p) => p[1] / CELDA);
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const y1 = Math.min(this.h - 1, Math.floor(Math.max(...ys)));
    const n = Math.max(2, Math.ceil((Math.hypot(q[1]![0] - q[0]![0], q[1]![1] - q[0]![1]) / CELDA) * 2));
    const m = Math.max(2, Math.ceil((Math.hypot(q[3]![0] - q[0]![0], q[3]![1] - q[0]![1]) / CELDA) * 2));
    if (y1 < y0) return;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const [u, v] = [i / n, j / m];
        const en = (k: 0 | 1) =>
          (1 - v) * ((1 - u) * q[0]![k] + u * q[1]![k]) + v * ((1 - u) * q[3]![k] + u * q[2]![k]);
        const [x, y] = [Math.floor(en(0) / CELDA), Math.floor(en(1) / CELDA)];
        if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = 1;
      }
  }

  /** Distancia aproximada (3-4) a la celda más cercana con el valor dado. */
  private distancia(valor: 0 | 1): Uint16Array {
    const { w, h, d } = this;
    const r = new Uint16Array(w * h);
    for (let i = 0; i < r.length; i++) r[i] = d[i] === valor ? 0 : 60000;
    const ver = (i: number, x: number, y: number, dx: number, dy: number, c: number) => {
      const [a, b] = [x + dx, y + dy];
      const fuera = a < 0 || b < 0 || a >= w || b >= h;
      const v = fuera ? (valor === 0 ? 0 : 60000) : r[b * w + a]!;
      if (v + c < r[i]!) r[i] = v + c;
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        ver(i, x, y, -1, 0, 3); ver(i, x, y, 0, -1, 3); ver(i, x, y, -1, -1, 4); ver(i, x, y, 1, -1, 4);
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        ver(i, x, y, 1, 0, 3); ver(i, x, y, 0, 1, 3); ver(i, x, y, 1, 1, 4); ver(i, x, y, -1, 1, 4);
      }
    return r;
  }
  engordar(metros: number) {
    const lim = (metros / CELDA) * 3;
    return new Malla(this.w, this.h, Uint8Array.from(this.distancia(1), (v) => (v <= lim ? 1 : 0)));
  }
  adelgazar(metros: number) {
    const lim = (metros / CELDA) * 3;
    return new Malla(this.w, this.h, Uint8Array.from(this.distancia(0), (v) => (v > lim ? 1 : 0)));
  }

  /** Todo lo que el exterior no alcanza es interior. */
  rellenar() {
    const { w, h, d } = this;
    const fuera = new Uint8Array(w * h);
    const pila: number[] = [];
    const entrar = (i: number) => {
      if (!d[i] && !fuera[i]) {
        fuera[i] = 1;
        pila.push(i);
      }
    };
    for (let x = 0; x < w; x++) (entrar(x), entrar((h - 1) * w + x));
    for (let y = 0; y < h; y++) (entrar(y * w), entrar(y * w + w - 1));
    for (let i = pila.pop(); i !== undefined; i = pila.pop()) {
      const x = i % w;
      if (x) entrar(i - 1);
      if (x < w - 1) entrar(i + 1);
      if (i >= w) entrar(i - w);
      if (i < w * (h - 1)) entrar(i + w);
    }
    return new Malla(w, h, fuera.map((v) => 1 - v));
  }

  /** Cada mancha por separado, de mayor a menor. */
  piezas(minimo: number): Malla[] {
    const { w, d } = this;
    const vista = new Uint8Array(d.length);
    const lista: { n: number; m: Malla }[] = [];
    for (let s = 0; s < d.length; s++) {
      if (!d[s] || vista[s]) continue;
      const celdas = [s];
      vista[s] = 1;
      for (let k = 0; k < celdas.length; k++) {
        const i = celdas[k]!;
        const x = i % w;
        for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
          if (j >= 0 && j < d.length && d[j] && !vista[j]) {
            vista[j] = 1;
            celdas.push(j);
          }
      }
      if (celdas.length < minimo) continue;
      const m = new Malla(w, this.h);
      for (const i of celdas) m.d[i] = 1;
      lista.push({ n: celdas.length, m });
    }
    return lista.sort((a, b) => b.n - a.n).map((x) => x.m);
  }

  /** Recorre el borde exterior de una mancha sin huecos. */
  borde(): [number, number][] {
    const { w, h, d } = this;
    const lleno = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[y * w + x] === 1;
    const s = d.indexOf(1);
    const inicio: [number, number] = [s % w, Math.floor(s / w)];
    const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
    const borde: [number, number][] = [];
    let [x, y] = inicio;
    let dir = 0;
    do {
      borde.push([x * CELDA, y * CELDA]);
      [x, y] = [x + DIR[dir]![0], y + DIR[dir]![1]];
      // Con el interior a la derecha del avance: se gira a la izquierda, sigue o a la derecha.
      const izq = dir === 0 ? lleno(x, y - 1) : dir === 1 ? lleno(x, y) : dir === 2 ? lleno(x - 1, y) : lleno(x - 1, y - 1);
      const der = dir === 0 ? lleno(x, y) : dir === 1 ? lleno(x - 1, y) : dir === 2 ? lleno(x - 1, y - 1) : lleno(x, y - 1);
      if (izq) dir = (dir + 3) % 4;
      else if (!der) dir = (dir + 1) % 4;
    } while ((x !== inicio[0] || y !== inicio[1]) && borde.length < 4 * (w + h) * 10);
    return borde;
  }
}

/** Un muro son dos líneas paralelas separadas por su espesor. */
function murosEn(malla: Malla, segmentos: readonly S[]) {
  const paso = MURO_MAX + 0.02;
  const celdas = new Map<number, number[]>();
  const clave = (x: number, y: number) => Math.floor(x / paso) * 100003 + Math.floor(y / paso);
  const muestras = (s: S, cada: (x: number, y: number) => void) => {
    const n = Math.max(1, Math.ceil((largo(s) / paso) * 2));
    for (let i = 0; i <= n; i++) cada(s[0] + ((s[2] - s[0]) * i) / n, s[1] + ((s[3] - s[1]) * i) / n);
  };
  segmentos.forEach((s, i) =>
    muestras(s, (x, y) => {
      const k = clave(x, y);
      const l = celdas.get(k);
      if (!l) celdas.set(k, [i]);
      else if (l.at(-1) !== i) l.push(i);
    }),
  );
  segmentos.forEach((a, i) => {
    const vecinas = new Set<number>();
    muestras(a, (x, y) => {
      for (let p = -1; p <= 1; p++)
        for (let q = -1; q <= 1; q++)
          for (const j of celdas.get(clave(x + p * paso, y + q * paso)) ?? []) if (j > i) vecinas.add(j);
    });
    const la = largo(a);
    const [ux, uy] = [(a[2] - a[0]) / la, (a[3] - a[1]) / la];
    const de = (x: number, y: number): [number, number] => [
      (x - a[0]) * ux + (y - a[1]) * uy,
      (y - a[1]) * ux - (x - a[0]) * uy,
    ];
    for (const j of vecinas) {
      const b = segmentos[j]!;
      let [t1, n1] = de(b[0], b[1]);
      let [t2, n2] = de(b[2], b[3]);
      if (t1 > t2) [t1, n1, t2, n2] = [t2, n2, t1, n1];
      if (Math.abs(n2 - n1) > 0.03 * (t2 - t1)) continue;
      const [t, T] = [Math.max(0, t1), Math.min(la, t2)];
      if (T - t < 0.15) continue;
      const e = Math.abs((n1 + n2) / 2);
      if (e < MURO_MIN || e > MURO_MAX || n1 * n2 <= 0) continue;
      const n = (x: number) => n1 + ((n2 - n1) * (x - t1)) / (t2 - t1);
      const en = (x: number, y: number) => [a[0] + x * ux - y * uy, a[1] + x * uy + y * ux] as const;
      malla.franja([en(t, 0), en(T, 0), en(T, n(T)), en(t, n(t))]);
    }
  });
}

function simplificar(p: [number, number][], tolerancia: number): [number, number][] {
  const recta = (l: [number, number][]): [number, number][] => {
    if (l.length < 3) return l;
    const [a, b] = [l[0]!, l.at(-1)!];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let [peor, k] = [0, 0];
    for (let i = 1; i < l.length - 1; i++) {
      const q = l[i]!;
      const e = d
        ? Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / d
        : Math.hypot(q[0] - a[0], q[1] - a[1]);
      if (e > peor) [peor, k] = [e, i];
    }
    return peor <= tolerancia ? [a, b] : [...recta(l.slice(0, k + 1)).slice(0, -1), ...recta(l.slice(k))];
  };
  // Se empieza en una esquina de verdad: el punto más lejano del centro.
  const c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
  const lejos = (o: readonly number[]) =>
    p.reduce((m, q, i) => (Math.hypot(q[0] - o[0]!, q[1] - o[1]!) > Math.hypot(p[m]![0] - o[0]!, p[m]![1] - o[1]!) ? i : m), 0);
  const i = lejos(c);
  const giro = [...p.slice(i), ...p.slice(0, i)];
  let k = 0;
  giro.forEach((q, n) => {
    if (Math.hypot(q[0] - giro[0]![0], q[1] - giro[0]![1]) > Math.hypot(giro[k]![0] - giro[0]![0], giro[k]![1] - giro[0]![1])) k = n;
  });
  return [...recta(giro.slice(0, k + 1)).slice(0, -1), ...recta([...giro.slice(k), giro[0]!]).slice(0, -1)];
}

/** Lleva cada lado a la cara exterior del muro dibujado y recalcula las esquinas. */
function ajustarALineas(p: [number, number][], segmentos: readonly S[]): [number, number][] {
  const n0 = p.length;
  const hallados = p.flatMap((a, i) => {
    const b = p[(i + 1) % n0]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Los tramos muy cortos son esquinas redondeadas por la malla.
    if (l < 0.35) return [];
    const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const cerca = segmentos.flatMap((s) => {
      const t = (x: number, y: number) => (x - a[0]) * ux + (y - a[1]) * uy;
      const n = (x: number, y: number) => (y - a[1]) * ux - (x - a[0]) * uy;
      const [t1, t2] = [t(s[0], s[1]), t(s[2], s[3])].sort((x, y) => x - y) as [number, number];
      const [n1, n2] = [n(s[0], s[1]), n(s[2], s[3])];
      const comun = Math.min(t2, l) - Math.max(t1, 0);
      const ls = largo(s);
      if (comun < Math.min(0.5, l * 0.5) || Math.abs(n1 - n2) > 0.06 * ls) return [];
      const medio = (n1 + n2) / 2;
      return Math.abs(medio) < 0.16 ? [{ s, comun, medio }] : [];
    });
    // Un chaflán corto sin línea que lo respalde es una esquina recortada por la malla.
    if (!cerca.length) return l < 1.6 ? [] : [{ o: a, u: [ux, uy] as const, comun: 0 }];
    const mayor = Math.max(...cerca.map((c) => c.comun));
    // El interior queda a la derecha del avance (n positivo): la cara exterior es la de menor n.
    const { s } = cerca.filter((c) => c.comun > mayor * 0.6).reduce((m, c) => (c.medio < m.medio ? c : m));
    const ls = largo(s);
    const signo = (s[2] - s[0]) * ux + (s[3] - s[1]) * uy < 0 ? -1 : 1;
    return [
      { o: [s[0], s[1]] as [number, number], u: [((s[2] - s[0]) / ls) * signo, ((s[3] - s[1]) / ls) * signo] as const, comun: mayor },
    ];
  });
  // Dos tramos casi alineados son el mismo muro: manda el que tiene más línea detrás.
  const lados = [...hallados];
  for (let i = 0; i < lados.length && lados.length > 3; ) {
    const [a, b] = [lados[i]!, lados[(i + 1) % lados.length]!];
    const [x, y] = [b.o[0] - a.o[0], b.o[1] - a.o[1]];
    const mismo =
      Math.abs(a.u[0] * b.u[1] - a.u[1] * b.u[0]) < 0.08 &&
      a.u[0] * b.u[0] + a.u[1] * b.u[1] > 0 &&
      Math.abs(y * a.u[0] - x * a.u[1]) < 0.12;
    if (mismo) lados.splice(a.comun >= b.comun ? (i + 1) % lados.length : i, 1);
    else i++;
  }
  if (lados.length < 3) return p;
  const esquinas = lados.flatMap((a, i): [number, number][] => {
    const b = lados[(i + 1) % lados.length]!;
    const den = a.u[0] * b.u[1] - a.u[1] * b.u[0];
    if (Math.abs(den) < 0.08) {
      // Casi en línea: un escalón pequeño se conserva y uno nulo se une.
      const e = (b.o[1] - a.o[1]) * a.u[0] - (b.o[0] - a.o[0]) * a.u[1];
      if (Math.abs(e) < 0.03) return [];
      const q = p.find((x) => Math.abs((x[1] - a.o[1]) * a.u[0] - (x[0] - a.o[0]) * a.u[1]) < 0.2) ?? b.o;
      const t = (q[0] - a.o[0]) * a.u[0] + (q[1] - a.o[1]) * a.u[1];
      const c: [number, number] = [a.o[0] + t * a.u[0], a.o[1] + t * a.u[1]];
      return [c, [c[0] - e * a.u[1], c[1] + e * a.u[0]]];
    }
    const t = ((b.o[0] - a.o[0]) * b.u[1] - (b.o[1] - a.o[1]) * b.u[0]) / den;
    return [[a.o[0] + t * a.u[0], a.o[1] + t * a.u[1]]];
  });
  // Si el ajuste se aleja de lo que se vio en la malla, vale la malla.
  const [antes, despues] = [areaDe(p), areaDe(esquinas)];
  return esquinas.length >= 3 && Math.abs(despues / antes - 1) < 0.08 ? esquinas : p;
}

/** Une un lado que solo se interrumpe por la muesca de un vano grande. */
function sinMuescas(p: [number, number][]): [number, number][] {
  const n = p.length;
  const rumbo = (a: readonly number[], b: readonly number[]) => Math.atan2(b[1]! - a[1]!, b[0]! - a[0]!);
  const iguales = (x: number, y: number) => Math.abs(Math.sin(x - y)) < 0.03 && Math.cos(x - y) > 0;
  for (let i = 0; i < n; i++)
    for (let k = 4; k >= 2 && n - k >= 2; k--) {
      const q = [...p.slice(i), ...p.slice(0, i)];
      const [a, b] = [q[0]!, q[k]!];
      const r = rumbo(a, b);
      if (!iguales(rumbo(q[n - 1]!, a), r) && !iguales(r, rumbo(b, q[(k + 1) % n]!))) continue;
      const resto = [a, ...q.slice(k)];
      const crece = areaDe(resto) - areaDe(p);
      if (resto.length >= 3 && crece >= 0 && crece < 2.5) return sinMuescas(resto);
    }
  return p;
}

const areaDe = (p: readonly (readonly number[])[]) =>
  Math.abs(p.reduce((s, a, i) => s + a[0]! * p[(i + 1) % p.length]![1]! - p[(i + 1) % p.length]![0]! * a[1]!, 0)) / 2;

/** Lee una página sin ayuda. Nulo si no hay líneas, escala o muros reconocibles. */
export function leerPagina(
  segmentos: readonly Segmento[],
  textos: readonly Texto[],
  hoja: { w: number; h: number },
): LecturaPagina | null {
  const rotulo = escalaPorRotulo(textos);
  const acotado = escalaPorCotas(segmentos, textos);
  const cotas = acotado?.f ?? null;
  // Las cotas mandan. Si coinciden con el rótulo, este da el valor exacto.
  const factor = cotas && rotulo && Math.abs(cotas / rotulo - 1) < 0.015 ? rotulo : (cotas ?? rotulo);
  if (!factor) return null;
  const [w, h] = [hoja.w * factor + 2 * MARGEN, hoja.h * factor + 2 * MARGEN];
  if ((w * h) / CELDA ** 2 > CELDAS_MAXIMAS) return null;

  const enMetros = segmentos
    // El marco de la lámina.
    .filter((s) => Math.abs(s[2] - s[0]) < hoja.w * 0.75 && Math.abs(s[3] - s[1]) < hoja.h * 0.85)
    .map((s) => s.map((v) => v * factor + MARGEN) as S);
  const lineas = sinCotas(
    enMetros,
    (acotado?.extremos ?? []).map(([x, y]) => [x * factor + MARGEN, y * factor + MARGEN]),
  );
  const malla = new Malla(Math.ceil(w / CELDA), Math.ceil(h / CELDA));
  murosEn(malla, lineas);

  const contornos: LecturaPagina['contornos'] = [];
  const minimo = AREA_MINIMA / CELDA ** 2;
  // Se cierran los vanos y se quitan los muros sueltos que sobresalen.
  const cerrar = (vano: number) =>
    malla.engordar(vano / 2).rellenar().adelgazar(vano / 2).adelgazar(0.4).engordar(0.4).piezas(minimo);
  const normales = cerrar(1.6);
  // Con una cochera abierta el interior queda expuesto: se prueba con vanos grandes.
  const amplias = cerrar(3.6).flatMap((g) => {
    const dentro = normales.filter((p) => g.contiene(p));
    return dentro.length > 1 || (dentro[0] && g.celdas < dentro[0].celdas * 1.15) ? dentro : [g];
  });
  for (const pieza of amplias) {
    const p = sinMuescas(ajustarALineas(simplificar(pieza.borde(), 0.11), lineas)).map((q) =>
      q.map((v) => v - MARGEN),
    ) as [number, number][];
    const xs = p.map((q) => q[0] / factor);
    const ys = p.map((q) => q[1] / factor);
    const caja = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
    const dentro = textos.filter((t) => t.x > caja[0] && t.x < caja[2] && t.y > caja[1] && t.y < caja[3]);
    if (new Set(dentro.map((t) => ROTULO.exec(llano(t.texto))?.[1]).filter(Boolean)).size >= 3) continue;
    // El título va debajo del dibujo, y a veces arriba.
    const titulo = textos
      .filter((t) => t.x > caja[0] - (caja[2] - caja[0]) * 0.4 && t.x < caja[2] + (caja[2] - caja[0]) * 0.2)
      .filter((t) => t.y > caja[3] || t.y < caja[1])
      .filter((t) => pisosDe(t.texto).length || NO_ES_PLANTA.test(llano(t.texto)))
      .map((t) => ({ t, d: t.y > caja[3] ? t.y - caja[3] : (caja[1] - t.y) * 1.5 }))
      .sort((a, b) => a.d - b.d)[0]?.t;
    if (titulo && !pisosDe(titulo.texto).length) continue;
    contornos.push({
      puntos: p.map(([x, y]) => [Math.round((x / factor) * 100) / 100, Math.round((y / factor) * 100) / 100]),
      pisos: titulo ? pisosDe(titulo.texto) : [],
    });
  }
  // Una sola planta en la lámina: también sirve lo que diga el rótulo.
  if (contornos.length === 1 && !contornos[0]!.pisos.length)
    contornos[0]!.pisos = textos.map((t) => pisosDe(t.texto)).find((l) => l.length) ?? [];
  if (!contornos.length) return null;
  return { factor, origen: cotas ? 'COTAS' : 'ROTULO', contornos, otroTamano: !!(cotas && rotulo && factor !== rotulo) };
}

export interface LecturaPlano {
  escalas: Escala[];
  /** Solo las dice el rótulo: no valen hasta que la persona las acepte. */
  sugeridas: Escala[];
  medidas: Medida[];
  /** Lo que la persona debe revisar. */
  avisos: string[];
}

const enLista = (l: readonly (number | string)[]) =>
  l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`;

/** Junta las láminas. Un piso que aparece en varias (arquitectura, instalaciones…) cuenta una sola vez. */
export function reunir(
  paginas: readonly { pagina: number; segmentos: number; lectura: LecturaPagina | null }[],
): LecturaPlano {
  const r: LecturaPlano = { escalas: [], sugeridas: [], medidas: [], avisos: [] };
  const leidas = paginas.flatMap((p) => (p.lectura ? [{ pagina: p.pagina, ...p.lectura }] : []));
  if (!leidas.length) {
    r.avisos.push(
      paginas.some((p) => p.segmentos)
        ? 'No se reconocieron la escala o los muros de este plano. Márquelo a mano.'
        : 'Este archivo es una imagen y no trae líneas que leer. Expórtelo a PDF desde AutoCAD o márquelo a mano.',
    );
    return r;
  }
  const hayPisos = leidas.some((l) => l.contornos.some((c) => c.pisos.length));
  const vistos = new Set<number>();
  const omitidas = new Set<number>();
  for (const { pagina, factor, origen, contornos, otroTamano } of leidas) {
    const nuevas: Medida[] = [];
    for (const c of contornos) {
      const pisos = c.pisos.filter((n) => !vistos.has(n));
      if (hayPisos && !c.pisos.length) omitidas.add(pagina);
      if (hayPisos && !pisos.length) continue;
      pisos.forEach((n) => vistos.add(n));
      nuevas.push({
        id: crypto.randomUUID(),
        pagina,
        tipo: 'AREA',
        nombre: pisos.length ? `Piso ${enLista(pisos)}` : `Planta ${r.medidas.length + nuevas.length + 1}`,
        pisos,
        puntos: c.puntos,
      });
    }
    if (!nuevas.length) continue;
    r.medidas.push(...nuevas);
    // La escala queda sobre el lado más largo: así se compara con su cota.
    const p = nuevas[0]!.puntos;
    const lado = (i: number) => Math.hypot(p[i]![0] - p[(i + 1) % p.length]![0], p[i]![1] - p[(i + 1) % p.length]![1]);
    const i = p.reduce((m, _, k) => (lado(k) > lado(m) ? k : m), 0);
    (origen === 'COTAS' ? r.escalas : r.sugeridas).push({ pagina, a: p[i]!, b: p[(i + 1) % p.length]!, metros: String(Number((lado(i) * factor).toFixed(3))) });
    if (origen === 'ROTULO')
      r.avisos.push(`No se pudieron leer las cotas de la página ${pagina}. Compruebe la escala del rótulo.`);
    if (otroTamano)
      r.avisos.push(`La página ${pagina} no está impresa a la escala de su rótulo. Se usaron las cotas.`);
  }
  if (omitidas.size)
    r.avisos.push(`No se agregaron dibujos sin número de piso en la página ${enLista([...omitidas])}.`);
  const ultimo = Math.max(0, ...vistos);
  const faltan = Array.from({ length: ultimo }, (_, i) => i + 1).filter((n) => !vistos.has(n));
  if (faltan.length)
    r.avisos.push(
      `Este archivo no trae la planta ${faltan.length > 1 ? 'de los pisos' : 'del piso'} ${enLista(faltan)}. Exporte todas las láminas en un solo PDF.`,
    );
  return r;
}
