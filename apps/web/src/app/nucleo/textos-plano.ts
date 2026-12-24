import type { Texto } from './lectura-plano';

/** Une los textos del PDF con los que AutoCAD guarda como notas cuando la letra es de trazos (SHX). */
export function textosDe(
  contenido: { items: readonly object[] },
  notas: readonly unknown[],
  m: readonly number[],
): Texto[] {
  const en = (x: number, y: number) => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!] as const;
  const lista: Texto[] = [];
  for (const i of contenido.items as { str?: string; transform: number[]; width: number }[]) {
    if (!i.str?.trim()) continue;
    const [a, b, c, d, e, f] = i.transform as [number, number, number, number, number, number];
    const alto = Math.hypot(c, d) || 1;
    const l = Math.hypot(a, b) || 1;
    const [x, y] = en(
      e + ((a / l) * i.width) / 2 + ((c / alto) * alto) / 3,
      f + ((b / l) * i.width) / 2 + ((d / alto) * alto) / 3,
    );
    lista.push({ texto: i.str.trim(), x, y, alto });
  }
  for (const n of notas as { rect?: number[]; contentsObj?: { str?: string } }[]) {
    const texto = n.contentsObj?.str?.trim();
    if (!texto || n.rect?.length !== 4) continue;
    const [x1, y1, x2, y2] = n.rect as [number, number, number, number];
    const [x, y] = en((x1 + x2) / 2, (y1 + y2) / 2);
    lista.push({ texto, x, y, alto: Math.min(Math.abs(x2 - x1), Math.abs(y2 - y1)) });
  }
  return lista;
}
