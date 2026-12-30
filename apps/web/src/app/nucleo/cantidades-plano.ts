import type { ClaseCantidad, Punto } from '@construct-cost/motor-calculo';
import type { Trazo } from './iman';
import type { Texto } from './lectura-plano';

/** Algo reconocido dentro de una planta. Las medidas están en metros y el lugar, en unidades de la página. */
export interface Hallazgo {
  clase: ClaseCantidad;
  codigo: string;
  /** Unidades, o metros en un muro. */
  cantidad: number;
  ancho: number | null;
  /** El largo de la sección en una columna; en lo demás, la altura, que una planta no trae. */
  alto: number | null;
  /** Se ve sin duda en el dibujo. Si no, la persona lo confirma antes de usarlo. */
  claro: boolean;
  lugares: Punto[];
}

type S = [number, number, number, number];
type P = readonly [number, number];
interface Linea {
  s: S;
  capa: string;
}
interface Tramo {
  a: P;
  b: P;
  espesor: number;
  bajo: boolean;
}

const llano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
/** Capas que nunca son obra: amoblamiento, cotas, textos, escaleras. */
const AJENA = /MUEBLE|MOBILI|FURNI|ESCALER|STAIR|COTA|DIMEN|PROYEC|TEXT|ACHUR|HATCH|SIMBOL|ARBOL|VEGET/;
const DE_VANO = /PUERTA|DOOR|VENTAN|WINDOW|CARPINT|MAMPARA|VIDRIO|ALUMIN/;
const DE_VENTANA = /VENTAN|WINDOW|CARPINT|MAMPARA|VIDRIO|ALUMIN/;
const DE_COLUMNA = /COLUMN/;
const DE_APARATO = /SANIT|APARATO/;
const MURO_BAJO = /BAJO|PARAPET|ALFEIZ/;
const BANO = /^(SS\.? ?HH\.?|S\.H\.?|BANO|MEDIO BANO|TOILET)( |$|\d)/;
const CODIGO = /^([PVM])[-. ]?(\d{1,2})([A-Z]?)$/;

const largo = ([a, b, c, d]: S) => Math.hypot(c - a, d - b);
const dista = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cm = (v: number) => Math.round(v * 100) / 100;
/** Los vanos se construyen de 5 en 5 cm. */
const a5 = (v: number) => Math.round(v * 20) / 20;
const media = (l: readonly P[]): P => [l.reduce((t, p) => t + p[0], 0) / l.length, l.reduce((t, p) => t + p[1], 0) / l.length];

/** Más trazos que esto son tramas: ahí no se distingue un muro de un achurado. */
const TRAZOS_MAXIMOS = 12_000;

/** Nulo si la planta tiene demasiadas líneas para reconocer algo con seguridad. */
export function leerCantidades(
  trazos: readonly Trazo[],
  textos: readonly Texto[],
  contorno: readonly Punto[],
  factor: number,
): Hallazgo[] | null {
  const m = ([x, y]: Punto): P => [x * factor, y * factor];
  const borde = contorno.map(m);
  const dentro = (p: P, margen = 0.3) => enPoligono(p, borde) || distanciaABorde(p, borde) < margen;
  const planta = trazos
    .map((t) => ({ capa: llano(t.capa), curvo: t.curvo, p: t.puntos.map(m) }))
    .filter((t) => t.p.length > 1 && t.p.some((p) => dentro(p)));
  if (planta.length > TRAZOS_MAXIMOS) return null;
  const letras = textos
    .map((t) => ({ texto: llano(t.texto).trim(), p: m([t.x, t.y]) }))
    .filter((t) => dentro(t.p));
  const obra = planta.filter((t) => !AJENA.test(t.capa));

  const columnas = planta.filter((t) => DE_COLUMNA.test(t.capa) && esCerrado(t.p)).flatMap((t) => columnaDe(t.p));
  // Un aparato son curvas y rectas juntas: sus rectas no son muros.
  const duchas = duchasDe(obra);
  const aparatos = aparatosDe(obra.filter((t) => !DE_VANO.test(t.capa) && !DE_COLUMNA.test(t.capa))).filter(
    (a) => !duchas.some((d) => dista(d, a.p) < 0.6 && a.trazos.some((t) => t.p.length > 5 && dista(media(t.p), d) < 0.05)),
  );
  const deAparato = new Set(aparatos.flatMap((a) => a.trazos));
  const lineas = obra.filter((t) => !deAparato.has(t)).flatMap((t) => (t.curvo ? [] : rectasDe(t.p).map((s): Linea => ({ s, capa: t.capa }))));
  const tramos = murosDe(
    lineas.filter((l) => !DE_VANO.test(l.capa) && !DE_COLUMNA.test(l.capa) && !DE_APARATO.test(l.capa) && largo(l.s) > 0.12),
    columnas.map((c) => c.p),
  ).filter((t) => !columnas.some((c) => enPoligono(media([t.a, t.b]), c.p)));

  const hallazgos: Hallazgo[] = [];
  const poner = (
    clase: ClaseCantidad,
    codigo: string,
    lugares: readonly P[],
    claro: boolean,
    { cantidad = 1, ancho = null, alto = null }: { cantidad?: number; ancho?: number | null; alto?: number | null } = {},
  ) => {
    const punto = (p: P): Punto => [cm(p[0] / factor), cm(p[1] / factor)];
    const igual = hallazgos.find(
      (h) => h.clase === clase && h.codigo === codigo && h.ancho === ancho && h.alto === alto && h.claro === claro,
    );
    if (igual) {
      igual.cantidad = cm(igual.cantidad + cantidad);
      igual.lugares.push(...lugares.map(punto));
    } else hallazgos.push({ clase, codigo, cantidad: cm(cantidad), ancho, alto, claro, lugares: lugares.map(punto) });
  };

  const codigos = letras.flatMap((t) => {
    const c = CODIGO.exec(t.texto);
    return c ? [{ tipo: c[1]!, codigo: `${c[1]}${c[2]}${c[3]}`, p: t.p }] : [];
  });

  // Puertas: el giro de la hoja da el ancho; el código, el tipo.
  const giros = girosDe(obra.filter((t) => !DE_APARATO.test(t.capa) && !deAparato.has(t)).map((t) => t.p)).filter((g) =>
    dentro(g.medio, 0.1),
  );
  const puertas = parejas(codigos.filter((c) => c.tipo === 'P'), giros, (c, g) => dista(c.p, g.medio), 1.2);
  // Un mismo código es un mismo tipo: una diferencia de trazo no lo parte en dos.
  const anchoDe = (codigo: string, radio: number) =>
    a5(Math.max(...puertas.flatMap(([c, g]) => (c?.codigo === codigo && g && Math.abs(g.radio - radio) < 0.08 ? [g.radio] : []))));
  for (const [c, g] of puertas)
    if (c && g) poner('PUERTA', c.codigo, [c.p], true, { ancho: anchoDe(c.codigo, g.radio) });
    else if (c) poner('PUERTA', c.codigo, [c.p], false);
    else poner('PUERTA', '', [g!.medio], false, { ancho: a5(g!.radio) });

  // Ventanas y mamparas: el ancho es la línea del vano junto al código.
  const vidrios = unirRectas(lineas.filter((l) => DE_VENTANA.test(l.capa)).map((l) => l.s));
  const ventanas = marcosDe(vidrios);
  const sueltas = unirRectas(
    lineas.filter((l) => !DE_VANO.test(l.capa) && !DE_COLUMNA.test(l.capa) && !DE_APARATO.test(l.capa)).map((l) => l.s),
  ).filter((s) => largo(s) >= 0.9 && !tramos.some((t) => esCara(s, t)));
  const usadas = new Set<S>();
  const deVidrio = codigos.filter((c) => c.tipo !== 'P');
  for (const [c, v] of parejas(deVidrio, ventanas, (c, v) => distanciaA(v, c.p), 0.7)) {
    if (c) {
      const clase = c.tipo === 'V' ? 'VENTANA' : 'MAMPARA';
      const linea = v ?? (clase === 'MAMPARA' ? cercana(sueltas.filter((s) => !usadas.has(s)), c.p, 0.7) : undefined);
      if (linea) usadas.add(linea);
      // Bajo y sobre una ventana hay muro: el tramo se cuenta entero y su hueco se descuenta con la altura.
      if (linea && clase === 'VENTANA' && !tramos.some((t) => esCara(linea, t)))
        tramos.push({ a: [linea[0], linea[1]], b: [linea[2], linea[3]], espesor: 0.15, bajo: false });
      poner(clase, c.codigo, [c.p], !!linea, { ancho: linea ? cm(largo(linea)) : null });
    } else if (largo(v!) >= 0.3) poner('VENTANA', '', [medioDe(v!)], false, { ancho: cm(largo(v!)) });
  }

  const balcones = letras.filter((t) => /^(BALCON|TERRAZA|AZOTEA)/.test(t.texto));
  /** Mira de frente al tramo, sin otro muro en medio. */
  const frente = (t: Tramo, p: P) => {
    const s: S = [...t.a, ...t.b];
    const k = proyectar(s, p) / largo(s);
    const pie: P = [s[0] + k * (s[2] - s[0]), s[1] + k * (s[3] - s[1])];
    return k > 0 && k < 1 && !tramos.some((o) => o !== t && corta(p, pie, o.a, o.b));
  };
  for (const t of tramos) {
    const l = dista(t.a, t.b);
    const medio = media([t.a, t.b]);
    if (!dentro(medio, 0.05)) continue;
    const perimetro = distanciaABorde(medio, borde) < t.espesor / 2 + 0.1;
    // El borde de un balcón es un parapeto o una baranda, no un muro de piso a techo.
    const balcon = perimetro && balcones.some((b) => distanciaA([...t.a, ...t.b], b.p) < 1.2 && frente(t, b.p));
    const clase = t.bajo || balcon ? 'MURO_BAJO' : perimetro ? 'MURO_PERIMETRO' : 'MURO';
    poner(clase, '', [medio], !balcon, { cantidad: l, ancho: t.espesor < 0.2 ? 0.15 : 0.25 });
  }
  for (const c of columnas) poner('COLUMNA', '', [media(c.p)], true, { ancho: c.ancho, alto: c.largo });

  // Aparatos: solo dentro de un baño con nombre, sin un muro de por medio.
  const banos = letras.filter((t) => BANO.test(t.texto));
  const alLado = (p: P) => banos.some((b) => dista(b.p, p) < 3 && !tramos.some((t) => corta(b.p, p, t.a, t.b)));
  for (const p of duchas) if (alLado(p)) poner('DUCHA', '', [p], true);
  for (const a of aparatos) if (alLado(a.p)) poner(a.clase, '', [a.p], true);
  return hallazgos;
}

/** Une lo más cercano entre sí, una sola vez cada uno. Lo que queda solo va sin pareja. */
function parejas<A, B>(a: readonly A[], b: readonly B[], d: (a: A, b: B) => number, limite: number): [A | null, B | null][] {
  const todas = a
    .flatMap((x) => b.map((y) => ({ x, y, d: d(x, y) })))
    .filter((k) => k.d <= limite)
    .sort((p, q) => p.d - q.d);
  const [conA, conB] = [new Map<A, B>(), new Set<B>()];
  for (const { x, y } of todas)
    if (!conA.has(x) && !conB.has(y)) {
      conA.set(x, y);
      conB.add(y);
    }
  return [...a.map((x): [A, B | null] => [x, conA.get(x) ?? null]), ...b.filter((y) => !conB.has(y)).map((y): [null, B] => [null, y])];
}

const esCerrado = (p: readonly P[]) => p.length >= 4 && dista(p[0]!, p.at(-1)!) < 0.01;
const rectasDe = (p: readonly P[]) => p.slice(1).map((b, i): S => [...p[i]!, ...b]).filter((s) => largo(s) > 0.001);
const medioDe = (s: S): P => [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2];

function areaDe(p: readonly P[]) {
  return Math.abs(p.reduce((t, a, i) => t + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0)) / 2;
}
function columnaDe(p: readonly P[]): { p: readonly P[]; ancho: number; largo: number }[] {
  const area = areaDe(p);
  const mitad = rectasDe(p).reduce((t, s) => t + largo(s), 0) / 2;
  if (area < 0.03 || area > 1.5) return [];
  // Rectángulo con la misma área y el mismo contorno: vale para columnas algo torcidas.
  const raiz = Math.sqrt(Math.max(0, mitad * mitad - 4 * area));
  return [{ p, ancho: cm((mitad - raiz) / 2), largo: cm((mitad + raiz) / 2) }];
}

function enPoligono([x, y]: P, p: readonly P[]) {
  let si = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = [p[i]!, p[j]!];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) si = !si;
  }
  return si;
}
function distanciaA([x1, y1, x2, y2]: S, [x, y]: P) {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const t = Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x1 + t * dx - x, y1 + t * dy - y);
}
const distanciaABorde = (q: P, p: readonly P[]) => Math.min(...p.map((a, i) => distanciaA([...a, ...p[(i + 1) % p.length]!], q)));
function corta(a: P, b: P, c: P, d: P) {
  const lado = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0;
}
/** La línea más próxima que pasa frente al punto. */
function cercana(l: readonly S[], p: P, limite: number): S | undefined {
  return l
    .map((s) => ({ s, d: distanciaA(s, p) }))
    .filter(({ s, d }) => d <= limite && proyectar(s, p) > 0 && proyectar(s, p) < largo(s))
    .sort((a, b) => a.d - b.d)[0]?.s;
}
const proyectar = (s: S, p: P) => ((p[0] - s[0]) * (s[2] - s[0]) + (p[1] - s[1]) * (s[3] - s[1])) / largo(s);

/** Junta los trozos de una misma recta: líneas segmentadas o dibujadas por partes. */
function unirRectas(l: readonly S[], hueco = 0.06): S[] {
  const grupos: { u: P; n: number; tramos: [number, number][] }[] = [];
  for (const s of [...l].sort((a, b) => largo(b) - largo(a))) {
    const d = largo(s);
    let u: P = [(s[2] - s[0]) / d, (s[3] - s[1]) / d];
    if (u[0] < -1e-6 || (Math.abs(u[0]) <= 1e-6 && u[1] < 0)) u = [-u[0], -u[1]];
    // Un trozo muy corto no da un rumbo fiable: se une al grupo por la distancia a su recta.
    const g = grupos.find(
      (x) =>
        Math.abs(x.u[0] * u[1] - x.u[1] * u[0]) < 0.02 &&
        Math.abs(s[1] * x.u[0] - s[0] * x.u[1] - x.n) < 0.01 &&
        Math.abs(s[3] * x.u[0] - s[2] * x.u[1] - x.n) < 0.01,
    ) ?? grupos[grupos.push({ u, n: s[1] * u[0] - s[0] * u[1], tramos: [] }) - 1]!;
    const t = (x: number, y: number) => x * g.u[0] + y * g.u[1];
    g.tramos.push([t(s[0], s[1]), t(s[2], s[3])].sort((a, b) => a - b) as [number, number]);
  }
  return grupos.flatMap(({ u, n, tramos }) =>
    unirTramos(tramos, () => hueco).map(([a, b]): S => [a * u[0] - n * u[1], a * u[1] + n * u[0], b * u[0] - n * u[1], b * u[1] + n * u[0]]),
  );
}
function unirTramos(l: [number, number][], hueco: (a: number, b: number) => number) {
  const r: [number, number][] = [];
  for (const [a, b] of [...l].sort((x, y) => x[0] - y[0])) {
    const u = r.at(-1);
    if (u && a - u[1] <= hueco(u[1], a)) u[1] = Math.max(u[1], b);
    else r.push([a, b]);
  }
  return r;
}

/** Una ventana son varias paralelas juntas: queda la más larga de cada grupo. */
function marcosDe(l: readonly S[]): S[] {
  const r: S[] = [];
  for (const s of [...l].filter((x) => largo(x) >= 0.25).sort((a, b) => largo(b) - largo(a)))
    if (!r.some((o) => distanciaA(o, medioDe(s)) < 0.3 && paralelas(o, s))) r.push(s);
  return r;
}
const paralelas = (a: S, b: S) =>
  Math.abs((a[2] - a[0]) * (b[3] - b[1]) - (a[3] - a[1]) * (b[2] - b[0])) < 0.05 * largo(a) * largo(b);
const esCara = (s: S, t: Tramo) =>
  paralelas(s, [...t.a, ...t.b]) &&
  distanciaA([...t.a, ...t.b], medioDe(s)) < t.espesor &&
  largo(s) < dista(t.a, t.b) * 1.6 + 0.3;

/** Un muro son dos líneas paralelas separadas por su espesor. Cada tramo se cuenta una vez. */
function murosDe(lineas: readonly Linea[], columnas: readonly (readonly P[])[]): Tramo[] {
  const l = [...lineas].sort((a, b) => largo(b.s) - largo(a.s));
  const grupos: { u: P; n: number; espesor: number; bajo: boolean; tramos: [number, number][] }[] = [];
  for (let i = 0; i < l.length; i++) {
    const a = l[i]!;
    const la = largo(a.s);
    const u: P = [(a.s[2] - a.s[0]) / la, (a.s[3] - a.s[1]) / la];
    const de = (x: number, y: number): P => [(x - a.s[0]) * u[0] + (y - a.s[1]) * u[1], (y - a.s[1]) * u[0] - (x - a.s[0]) * u[1]];
    for (let j = i + 1; j < l.length; j++) {
      const b = l[j]!;
      let [p, q] = [de(b.s[0], b.s[1]), de(b.s[2], b.s[3])];
      if (p[0] > q[0]) [p, q] = [q, p];
      const e = Math.abs(p[1] + q[1]) / 2;
      if (e < 0.08 || e > 0.28 || Math.abs(p[1] - q[1]) > 0.03 * (q[0] - p[0]) + 0.002) continue;
      const [t, T] = [Math.max(0, p[0]), Math.min(la, q[0])];
      if (T - t < Math.max(0.12, e * 0.9)) continue;
      const eje = (p[1] + q[1]) / 4;
      const en = (x: number): P => [a.s[0] + x * u[0] - eje * u[1], a.s[1] + x * u[1] + eje * u[0]];
      const [m, n] = [en(t), en(T)];
      const bajo = MURO_BAJO.test(a.capa) || MURO_BAJO.test(b.capa);
      const g =
        grupos.find(
          (x) =>
            Math.abs(x.u[0] * u[1] - x.u[1] * u[0]) < 0.03 &&
            [m, n].every((k) => Math.abs(k[1] * x.u[0] - k[0] * x.u[1] - x.n) < 0.06) &&
            x.bajo === bajo &&
            Math.abs(x.espesor - e) < 0.05,
        ) ?? grupos[grupos.push({ u, n: m[1] * u[0] - m[0] * u[1], espesor: e, bajo, tramos: [] }) - 1]!;
      const pos = (k: P) => k[0] * g.u[0] + k[1] * g.u[1];
      g.tramos.push([pos(m), pos(n)].sort((x, y) => x - y) as [number, number]);
    }
  }
  const muros = grupos.flatMap(({ u, n, espesor, bajo, tramos }) => {
    const en = (t: number): P => [t * u[0] - n * u[1], t * u[1] + n * u[0]];
    // El cruce con otro muro interrumpe una cara, no el muro. Una columna sí lo interrumpe.
    const unidos = unirTramos(tramos, (a, b) => (columnas.some((c) => enPoligono(en((a + b) / 2), c)) ? 0.01 : 0.3));
    return unidos.filter(([a, b]) => b - a >= 0.25).map(([a, b]): Tramo => ({ a: en(a), b: en(b), espesor, bajo }));
  });
  return muros.filter((t) => !esPeldano(t, muros));
}

/** Paralelas seguidas a la misma distancia: pasos de escalera o un achurado, no muros. */
function esPeldano(t: Tramo, muros: readonly Tramo[]) {
  const s: S = [...t.a, ...t.b];
  const l = largo(s);
  const lados = muros.flatMap((o) => {
    const p = media([o.a, o.b]);
    const n = ((p[1] - s[1]) * (s[2] - s[0]) - (p[0] - s[0]) * (s[3] - s[1])) / l;
    const veces = Math.abs(n) / t.espesor;
    const mismo =
      paralelas(s, [...o.a, ...o.b]) &&
      Math.abs(o.espesor - t.espesor) < 0.02 &&
      Math.abs(dista(o.a, o.b) - l) < 0.25 * l &&
      Math.abs(dista(media([t.a, t.b]), p) - Math.abs(n)) < 0.25 * l;
    return mismo && veces > 0.85 && veces < 2.15 ? [Math.round(n / t.espesor)] : [];
  });
  return new Set(lados).size >= 2;
}

/** Cuartos de círculo de 55 cm a 1.30 m: el giro de una hoja, entero o a trazos. */
function girosDe(trazos: readonly (readonly P[])[]): { radio: number; medio: P }[] {
  const grupos: { c: P; r: number; puntos: P[] }[] = [];
  const arcos = trazos.flatMap((p) => {
    const l = p.slice(1).reduce((t, b, i) => t + dista(p[i]!, b), 0);
    if (p.length < 3 || l < 0.05 || dista(p[0]!, p.at(-1)!) < l * 0.6) return [];
    const c = centroDe(p[0]!, p[Math.floor(p.length / 2)]!, p.at(-1)!);
    if (!c) return [];
    const r = dista(c, p[0]!);
    return r >= 0.45 && r <= 1.35 && p.every((q) => Math.abs(dista(c, q) - r) < 0.03) ? [{ c, r, l, p }] : [];
  });
  for (const a of arcos.sort((x, y) => y.l - x.l)) {
    const g = grupos.find((x) => dista(x.c, a.c) < 0.12 && a.p.every((q) => Math.abs(dista(x.c, q) - x.r) < 0.03));
    if (g) g.puntos.push(...a.p);
    else grupos.push({ c: a.c, r: a.r, puntos: [...a.p] });
  }
  return grupos.flatMap(({ c, r, puntos }) => {
    const base = Math.atan2(puntos[0]![1] - c[1], puntos[0]![0] - c[0]);
    const giros = puntos.map((q) => {
      const d = Math.atan2(q[1] - c[1], q[0] - c[0]) - base;
      return Math.atan2(Math.sin(d), Math.cos(d));
    });
    const [a, b] = [Math.min(...giros), Math.max(...giros)];
    if (b - a < 1 || b - a > 1.9) return [];
    const m = base + (a + b) / 2;
    // El código suele ir en el paso: entre el eje y el arco.
    return [{ radio: r, medio: [c[0] + Math.cos(m) * r * 0.7, c[1] + Math.sin(m) * r * 0.7] as P }];
  });
}
function centroDe(a: P, b: P, c: P): P | null {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-6) return null;
  const [x, y, z] = [a, b, c].map((p) => p[0] ** 2 + p[1] ** 2) as [number, number, number];
  return [
    (x * (b[1] - c[1]) + y * (c[1] - a[1]) + z * (a[1] - b[1])) / d,
    (x * (c[0] - b[0]) + y * (a[0] - c[0]) + z * (b[0] - a[0])) / d,
  ];
}

const cajaDe = (p: readonly P[]) => {
  const [x, y] = [p.map((q) => q[0]), p.map((q) => q[1])];
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] as const;
};

/** Un sumidero pequeño al que llegan las pendientes del piso. */
function duchasDe(trazos: readonly { p: readonly P[] }[]): P[] {
  const rectas = trazos.flatMap((t) => (t.p.length === 2 ? rectasDe(t.p) : [])).filter((s) => largo(s) > 0.25);
  const r: P[] = [];
  for (const { p } of trazos) {
    if (p.length < 6 || dista(p[0]!, p.at(-1)!) > 0.02) continue;
    const [a, b, c, d] = cajaDe(p);
    if (c - a < 0.03 || c - a > 0.16 || Math.abs(c - a - (d - b)) > 0.02) continue;
    const centro: P = [(a + c) / 2, (b + d) / 2];
    const llegan = rectas.filter((s) => Math.min(dista([s[0], s[1]], centro), dista([s[2], s[3]], centro)) < (c - a) / 2 + 0.03);
    if (llegan.length >= 3 && !r.some((q) => dista(q, centro) < 0.4)) r.push(centro);
  }
  return r;
}

interface Aparato<T> {
  clase: 'INODORO' | 'LAVATORIO';
  p: P;
  trazos: T[];
}
/** Inodoros y lavatorios por su tamaño y su forma, estén como estén girados. */
function aparatosDe<T extends { capa: string; curvo: boolean; p: readonly P[] }>(
  trazos: readonly T[],
): Aparato<T>[] {
  const chicos = trazos.filter((t) => {
    const [a, b, c, d] = cajaDe(t.p);
    return Math.hypot(c - a, d - b) < 1.05;
  });
  const cajas = chicos.map((t) => cajaDe(t.p));
  const grupo = chicos.map((_, i) => i);
  const raiz = (i: number): number => (grupo[i] === i ? i : (grupo[i] = raiz(grupo[i]!)));
  for (let i = 0; i < chicos.length; i++)
    for (let j = i + 1; j < chicos.length; j++) {
      const [a, b] = [cajas[i]!, cajas[j]!];
      if (chicos[i]!.capa !== chicos[j]!.capa) continue;
      if (a[0] < b[2] + 0.01 && b[0] < a[2] + 0.01 && a[1] < b[3] + 0.01 && b[1] < a[3] + 0.01) grupo[raiz(j)] = raiz(i);
    }
  const juntos = new Map<number, typeof chicos>();
  chicos.forEach((t, i) => juntos.set(raiz(i), [...(juntos.get(raiz(i)) ?? []), t]));
  return [...juntos.values()].flatMap((g): Aparato<T>[] => {
    const puntos = g.flatMap((t) => t.p);
    // Con pocos trazos o sin curvas es un muro, un vano o una letra.
    const redondo = g.some((t) => t.curvo || t.p.length >= 9);
    if (!redondo || puntos.length < 14) return [];
    const caja = cajaGirada(g.flatMap((t) => rectasDe(t.p)), puntos);
    const [corto, extenso] = [Math.min(caja.w, caja.h), Math.max(caja.w, caja.h)];
    const p = caja.centro;
    if (corto >= 0.32 && corto <= 0.58 && extenso >= 0.58 && extenso <= 0.85 && extenso / corto >= 1.22)
      return [{ clase: 'INODORO', p, trazos: g }];
    if (corto >= 0.3 && corto <= 0.6 && extenso >= 0.38 && extenso <= 0.72 && extenso / corto < 1.5)
      return [{ clase: 'LAVATORIO', p, trazos: g }];
    return [];
  });
}
/** Caja según el lado recto más largo del aparato. */
function cajaGirada(rectas: readonly S[], puntos: readonly P[]) {
  const s = rectas.reduce((a, b) => (largo(b) > largo(a) ? b : a));
  const u: P = [(s[2] - s[0]) / largo(s), (s[3] - s[1]) / largo(s)];
  const [a, b, c, d] = cajaDe(puntos.map((p): P => [p[0] * u[0] + p[1] * u[1], p[1] * u[0] - p[0] * u[1]]));
  const [x, y] = [(a + c) / 2, (b + d) / 2];
  return { w: c - a, h: d - b, centro: [x * u[0] - y * u[1], x * u[1] + y * u[0]] as P };
}
