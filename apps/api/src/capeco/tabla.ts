/** Costo de hora-hombre en edificación, de la tabla oficial CAPECO-FTCCP. */
export interface TablaCapeco {
  operario: string;
  oficial: string;
  peon: string;
  /** AAAA-MM-DD, ambos incluidos. */
  desde: string;
  hasta: string;
  /** Dirección del PDF. */
  url: string;
}

const PRECIO = String.raw`S\s*\/\s*\.?\s*(\d{1,3}\.\d{2})`;
const FECHA = String.raw`(\d{2})[./](\d{2})[./](\d{4})`;
const CUADRO = new RegExp(
  String.raw`COSTO\s+HORA\s*-?\s*HOMBRE\s+EN\s+EDIFICACI[OÓ]N\s+DEL\s+${FECHA}\s+AL\s+${FECHA}` +
    String.raw`((?:(?!COSTO\s+HORA).)*?)Costo\s+de\s+Hora\s+Hombre\s*\(HH\)\s*${PRECIO}\s*${PRECIO}\s*${PRECIO}`,
  'is',
);

/** El PDF guarda los textos sin orden: se arman las filas según su posición. */
export function porFilas(textos: readonly { str: string; transform: number[] }[]): string {
  const filas: { y: number; celdas: { x: number; str: string }[] }[] = [];
  const conTexto = textos.filter((t) => t.str.trim()).map((t) => ({ str: t.str, x: t.transform[4]!, y: t.transform[5]! }));
  for (const { str, x, y } of conTexto.sort((a, b) => b.y - a.y)) {
    const ultima = filas.at(-1);
    if (ultima && ultima.y - y < 4) ultima.celdas.push({ x, str });
    else filas.push({ y, celdas: [{ x, str }] });
  }
  return filas
    .map((f) => f.celdas.sort((a, b) => a.x - b.x).map((c) => c.str).join(' '))
    .join('\n');
}

/** Nulo si el documento no trae el cuadro completo o sus cifras no son creíbles. */
export function leerTabla(texto: string, url: string): TablaCapeco | null {
  const m = CUADRO.exec(texto.replace(/\s+/g, ' '));
  if (!m) return null;
  const [, d1, m1, a1, d2, m2, a2, medio, operario, oficial, peon] = m as unknown as string[];
  if (!/OPERARIO\s+OFICIAL\s+PE[OÓ]N/i.test(medio!)) return null;
  const desde = `${a1}-${m1}-${d1}`;
  const hasta = `${a2}-${m2}-${d2}`;
  const [o, f, p] = [operario, oficial, peon].map(Number) as [number, number, number];
  if (!(o > f && f > p && p > 5 && o < 200) || desde >= hasta) return null;
  return { operario: operario!, oficial: oficial!, peon: peon!, desde, hasta, url };
}

/** La vigente hoy; si no hay, la que venció más tarde. */
export function elegirTabla(tablas: readonly TablaCapeco[], hoy: string): TablaCapeco | null {
  const ordenadas = tablas.filter((t) => t.desde <= hoy).sort((a, b) => b.desde.localeCompare(a.desde));
  return ordenadas.find((t) => t.hasta >= hoy) ?? ordenadas[0] ?? null;
}

export const hoyEnLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
