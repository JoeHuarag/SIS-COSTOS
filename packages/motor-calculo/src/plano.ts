/**
 * Medición sobre un plano. Los puntos están en unidades de la página
 * (puntos del PDF o píxeles de la imagen) y la escala sale de una cota conocida.
 * Aquí se trabaja con números binarios: la precisión la pone el trazo a mano.
 * El resultado se redondea a centímetros y entra a la cotización como texto.
 */
export type Punto = readonly [x: number, y: number];
export const TIPOS_MEDIDA = ['AREA', 'VACIO', 'LONGITUD'] as const;
export type TipoMedida = (typeof TIPOS_MEDIDA)[number];
export const PISOS_MAXIMOS_PLANO = 60;

export interface Escala {
  pagina: number;
  a: Punto;
  b: Punto;
  /** Distancia real entre los dos puntos. */
  metros: string;
}
export interface Medida {
  id: string;
  pagina: number;
  tipo: TipoMedida;
  nombre: string;
  /** Un mismo contorno puede valer para varios pisos iguales. */
  pisos: readonly number[];
  puntos: readonly Punto[];
}

const distancia = (a: Punto, b: Punto) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Metros por unidad de página, o nulo si la escala no sirve. */
export function factorEscala(e: Escala | undefined): number | null {
  if (!e) return null;
  const f = Number(e.metros) / distancia(e.a, e.b);
  return Number.isFinite(f) && f > 0 ? f : null;
}

/** Un contorno que se cruza no tiene un área definida. */
export function seCruza(p: readonly Punto[]): boolean {
  const n = p.length;
  const lado = (a: Punto, b: Punto, c: Punto) =>
    Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [p[i]!, p[i + 1]!, p[j]!, p[(j + 1) % n]!];
      if (lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0) return true;
    }
  return false;
}

/** m² para un contorno y m para una longitud. Nulo si aún no se puede medir. */
export function medir(m: Pick<Medida, 'tipo' | 'puntos'>, escala: Escala | undefined): number | null {
  const f = factorEscala(escala);
  if (f === null) return null;
  const p = m.puntos;
  if (m.tipo === 'LONGITUD')
    return p.slice(1).reduce((t, x, i) => t + distancia(p[i]!, x), 0) * f;
  if (p.length < 3 || seCruza(p)) return null;
  const doble = p.reduce((t, [x, y], i) => {
    const [x2, y2] = p[(i + 1) % p.length]!;
    return t + x * y2 - x2 * y;
  }, 0);
  return (Math.abs(doble) / 2) * f * f;
}

export interface ResumenPlano {
  /** m² techados de cada piso, del primero al último. */
  areas: string[];
  /** Qué impide cotizar con estas áreas. */
  pendientes: string[];
}

export function resumirPlano(medidas: readonly Medida[], escalas: readonly Escala[]): ResumenPlano {
  const pendientes: string[] = [];
  const contornos = medidas.filter((m) => m.tipo !== 'LONGITUD');
  if (!contornos.some((m) => m.tipo === 'AREA')) return { areas: [], pendientes: ['Marque el contorno de cada piso.'] };

  const pisos = Math.max(...contornos.flatMap((m) => m.pisos), 0);
  const suma = Array.from({ length: pisos }, () => 0);
  const sinEscala = new Set<number>();
  for (const m of contornos) {
    const escala = escalas.find((e) => e.pagina === m.pagina);
    const valor = medir(m, escala);
    if (factorEscala(escala) === null) sinEscala.add(m.pagina);
    else if (valor === null) pendientes.push(`El contorno de ${m.nombre} se cruza. Corrija sus puntos.`);
    if (!m.pisos.length) pendientes.push(`Indique a qué piso pertenece ${m.nombre}.`);
    for (const p of m.pisos) suma[p - 1]! += (m.tipo === 'VACIO' ? -1 : 1) * (valor ?? 0);
  }
  for (const p of sinEscala) pendientes.unshift(`Falta la escala de la página ${p}.`);
  const areas = suma.map((a) => Math.max(a, 0).toFixed(2));
  if (!pendientes.length)
    areas.forEach((a, i) => {
      if (Number(a) === 0) pendientes.push(`El piso ${i + 1} no tiene área.`);
      else if (Number(a) >= 1_000_000) pendientes.push(`El área del piso ${i + 1} es demasiado grande. Revise la escala.`);
    });
  return { areas, pendientes };
}
