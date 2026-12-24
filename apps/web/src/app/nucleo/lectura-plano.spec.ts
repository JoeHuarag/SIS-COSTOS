import { medir } from '@construct-cost/motor-calculo';
import type { Segmento } from './iman';
import { cotasDibujadas } from './cotas-dibujadas';
import { leerPagina, pisosDe, reunir, type Texto } from './lectura-plano';

const HOJA = { w: 1190, h: 842 };
/** Unidades de página por metro a 1:50. */
const E = 72 / 0.0254 / 50;
type P = [number, number];

/** Dibuja una planta de muros de 15 cm, con sus cotas, a partir de sus esquinas en metros. */
function planta(p: P[], titulo: string, { cotas = true, vano = 0, escala = E, sobrante = 0 } = {}) {
  const [ox, oy] = [200, 200];
  const s: Segmento[] = [];
  const t: Texto[] = [];
  const linea = (a: P, b: P) => s.push([ox + a[0] * escala, oy + a[1] * escala, ox + b[0] * escala, oy + b[1] * escala]);
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const en = (x: number, y: number): P => [a[0] + ux * x - uy * y, a[1] + uy * x + ux * y];
    for (const e of [0, 0.15])
      if (vano && i === 0) {
        linea(en(e, e), en(3, e));
        linea(en(3 + vano, e), en(l - e, e));
      } else linea(en(e, e), en(l - e, e));
    // Cota con sus marcas, a 20 cm del muro: parece otro muro.
    linea(en(-sobrante, -0.2), en(l + sobrante, -0.2));
    for (const x of [0, l]) linea(en(x - 0.05, -0.25), en(x + 0.05, -0.15));
    if (cotas) {
      const [x, y] = en(l / 2, -0.3);
      t.push({ texto: l.toFixed(2), x: ox + x * escala, y: oy + y * escala, alto: 7 });
    }
  });
  const abajo = Math.max(...p.map((q) => q[1]));
  t.push({ texto: titulo, x: ox + 100, y: oy + (abajo + 1.5) * escala, alto: 16 });
  return { s, t };
}
/** Escribe un número con trazos, como una letra SHX. */
const FORMA: Record<string, P[]> = {
  '0': [[9, 21], [6, 20], [4, 17], [3, 12], [3, 9], [4, 4], [6, 1], [9, 0], [11, 0], [14, 1], [16, 4], [17, 9], [17, 12], [16, 17], [14, 20], [11, 21], [9, 21]],
  '1': [[6, 17], [8, 18], [11, 21], [11, 0]],
  '7': [[7, 0], [17, 21], [3, 21]],
  '.': [[5, 2], [4, 1], [5, 0], [6, 1], [5, 2]],
};
function trazar({ texto, x, y }: Texto): Segmento[] {
  const k = 0.45;
  const ancho = [...texto].reduce((w, c) => w + (c === '.' ? 10 : 20), 0) * k;
  let izq = x - ancho / 2;
  return [...texto].flatMap((c) => {
    const f = FORMA[c]!;
    const s = f.slice(1).map((b, i): Segmento => {
      const a = f[i]!;
      return [izq + a[0] * k, y + (10 - a[1]) * k, izq + b[0] * k, y + (10 - b[1]) * k];
    });
    izq += (c === '.' ? 10 : 20) * k;
    return s;
  });
}
const area = (l: ReturnType<typeof leerPagina>) => {
  const { medidas, escalas, sugeridas } = reunir([{ pagina: 1, segmentos: 1, lectura: l }]);
  return medir(medidas[0]!, [...escalas, ...sugeridas][0]);
};
const IRREGULAR: P[] = [[0.42, 2.27], [9.45, 0], [10.9, 7.45], [0.84, 7.45]];

describe('leerPagina', () => {
  it('mide un lote irregular y reconoce sus pisos', () => {
    const { s, t } = planta(IRREGULAR, 'PLANTA TERCER Y CUARTO PISO');
    const l = leerPagina(s, t, HOJA)!;
    expect(l.origen).toBe('COTAS');
    expect(l.contornos).toHaveLength(1);
    expect(l.contornos[0]!.pisos).toEqual([3, 4]);
    expect(l.contornos[0]!.puntos).toHaveLength(4);
    expect(Math.abs(area(l)! - 61.34)).toBeLessThan(0.2);
  });
  it('da prioridad a las cotas si la lámina se imprimió a otro tamaño', () => {
    const { s, t } = planta([[0, 0], [10, 0], [10, 8], [0, 8]], 'PLANTA 1ER PISO', { escala: E * 0.7 });
    const l = leerPagina(s, [...t, { texto: 'ESC. 1:50', x: 900, y: 700, alto: 8 }], HOJA)!;
    expect(l.origen).toBe('COTAS');
    expect(Math.abs(area(l)! - 80)).toBeLessThan(0.3);
  });
  it('lee cotas dibujadas con trazos, aunque el rótulo diga otra escala', () => {
    const escala = E * 1.4;
    const { s, t } = planta([[0, 0], [10, 0], [10, 7], [0, 7]], 'PLANTA 2DO PISO', { escala, sobrante: 0.1 });
    for (const c of t.splice(0, 4)) s.push(...trazar(c));
    const cotas = cotasDibujadas(s, HOJA);
    expect(cotas.map((c) => c.texto).sort()).toEqual(['10.00', '10.00', '7.00', '7.00']);
    const l = leerPagina(s, [...t, ...cotas, { texto: 'ESC. 1:50', x: 900, y: 800, alto: 8 }], HOJA)!;
    expect(l).toMatchObject({ origen: 'COTAS', otroTamano: true });
    expect(Math.abs(area(l)! / 70 - 1)).toBeLessThan(0.01);
  });
  it('sin cotas legibles usa el rótulo y lo dice', () => {
    const { s, t } = planta([[0, 0], [10, 0], [10, 8], [0, 8]], 'PLANTA 1ER PISO ESC. 1:50', { cotas: false });
    const l = leerPagina(s, t, HOJA)!;
    expect(l.origen).toBe('ROTULO');
    expect(Math.abs(area(l)! - 80)).toBeLessThan(0.3);
    const r = reunir([{ pagina: 1, segmentos: 1, lectura: l }]);
    expect(r.avisos[0]).toContain('rótulo');
    expect(r.escalas).toEqual([]);
  });
  it('cierra una cochera abierta', () => {
    const { s, t } = planta([[0, 0], [10, 0], [10, 8], [0, 8]], 'PRIMER PISO', { vano: 3 });
    expect(Math.abs(area(leerPagina(s, t, HOJA))! - 80)).toBeLessThan(0.3);
  });
  it('conserva la forma en L', () => {
    const { s, t } = planta([[0, 0], [9, 0], [9, 7], [5, 7], [5, 10], [0, 10]], 'SEGUNDO NIVEL');
    expect(Math.abs(area(leerPagina(s, t, HOJA))! - 78)).toBeLessThan(0.3);
  });
  it('no toma un corte ni inventa una escala', () => {
    const corte = planta([[0, 0], [10, 0], [10, 8], [0, 8]], 'CORTE A-A');
    expect(leerPagina(corte.s, corte.t, HOJA)).toBeNull();
    const muda = planta([[0, 0], [10, 0], [10, 8], [0, 8]], 'PRIMER PISO', { cotas: false });
    expect(leerPagina(muda.s, muda.t, HOJA)).toBeNull();
  });
});

describe('pisosDe', () => {
  it.each([
    ['PLANTA TERCER Y CUARTO PISO', [3, 4]],
    ['PISO-3°, 4°', [3, 4]],
    ['Planta típica 2do al 5to piso', [2, 3, 4, 5]],
    ['PRIMERA PLANTA', [1]],
    ['PLANTA BAJA', [1]],
    ['PLANTA 1ER PISO ESC. 1:50', [1]],
    ['PLANTA DE TECHOS', []],
    ['VIVIENDA DE 5 PISOS', []],
    ['PISO CERAMICO 45 X 45', []],
    ['NPT. +5.57m', []],
  ])('%s', (t, pisos) => expect(pisosDe(t)).toEqual(pisos));
});

describe('reunir', () => {
  const lectura = (pisos: number[]) => ({
    factor: 0.1,
    origen: 'COTAS' as const,
    contornos: [{ puntos: [[0, 0], [100, 0], [100, 80], [0, 80]] as P[], pisos }],
  });
  it('cuenta una vez cada piso y avisa los que faltan', () => {
    const r = reunir([
      { pagina: 1, segmentos: 9, lectura: lectura([3, 4]) },
      { pagina: 2, segmentos: 9, lectura: lectura([3]) },
      { pagina: 3, segmentos: 9, lectura: lectura([]) },
    ]);
    expect(r.medidas.map((m) => m.pisos)).toEqual([[3, 4]]);
    expect(r.escalas).toEqual([{ pagina: 1, a: [0, 0], b: [100, 0], metros: '10' }]);
    expect(r.avisos.join(' ')).toMatch(/página 3.*pisos 1 y 2/);
  });
  it('explica por qué no leyó', () => {
    expect(reunir([{ pagina: 1, segmentos: 0, lectura: null }]).avisos[0]).toContain('imagen');
    expect(reunir([{ pagina: 1, segmentos: 5, lectura: null }]).avisos[0]).toContain('a mano');
  });
});
