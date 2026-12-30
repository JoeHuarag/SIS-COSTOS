import type { ClaseCantidad, Punto } from '@construct-cost/motor-calculo';
import { leerCantidades } from './cantidades-plano';
import type { Trazo } from './iman';
import type { Texto } from './lectura-plano';

/** Unidades de página por metro. */
const E = 50;
type P = [number, number];
const pag = ([x, y]: P): Punto => [100 + x * E, 100 + y * E];

class Dibujo {
  trazos: Trazo[] = [];
  textos: Texto[] = [];
  linea(capa: string, ...p: P[]) {
    this.trazos.push({ capa, puntos: p.map(pag), curvo: false });
    return this;
  }
  caja(capa: string, x: number, y: number, w: number, h: number) {
    return this.linea(capa, [x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]);
  }
  arco(capa: string, c: P, r: number, desde: number, hasta: number) {
    const p = Array.from({ length: 13 }, (_, i): P => {
      const a = desde + ((hasta - desde) * i) / 12;
      return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
    });
    this.trazos.push({ capa, puntos: p.map(pag), curvo: true });
    return this;
  }
  texto(texto: string, x: number, y: number) {
    const [a, b] = pag([x, y]);
    this.textos.push({ texto, x: a, y: b, alto: 8 });
    return this;
  }
}
const LOTE: P[] = [[0, 0], [8, 0], [8, 6], [0, 6]];

/** Planta de 8 × 6 m con un baño de 2.5 × 2 m en una esquina. */
function planta() {
  const d = new Dibujo();
  d.caja('EJES', 0, 0, 8, 6).caja('EJES', 0.15, 0.15, 7.7, 5.7);
  // Muro vertical del baño y muro horizontal con una puerta de 0.80.
  d.linea('EJES', [2.5, 0.15], [2.5, 2.15]).linea('EJES', [2.65, 0.15], [2.65, 2.15]);
  d.linea('EJES', [0.15, 2], [1.5, 2]).linea('EJES', [0.15, 2.15], [1.5, 2.15]);
  d.linea('A-Puertas', [1.55, 2.1], [1.55, 2.9]).arco('A-Puertas', [1.55, 2.1], 0.8, 0, Math.PI / 2);
  d.texto('P-1', 1.9, 2.5).texto('SS.HH', 1.2, 1);
  // Inodoro: taza y tanque. Lavatorio: mesa y poza.
  d.caja('EST3', 0.3, 0.2, 0.45, 0.18).arco('EST3', [0.525, 0.65], 0.21, 0, 2 * Math.PI).caja('EST3', 0.33, 0.38, 0.39, 0.1);
  d.caja('EST3', 1.5, 0.2, 0.5, 0.45).arco('EST3', [1.75, 0.42], 0.16, 0, 2 * Math.PI);
  // Fuera del baño: una lámpara redonda no es un lavatorio.
  d.caja('EST3', 5, 4, 0.45, 0.45).arco('EST3', [5.2, 4.2], 0.2, 0, 2 * Math.PI);
  d.caja('A-Columnas', 0, 0, 0.25, 0.4);
  // Mampara de 2 m, y la escalera que no debe contarse como muro.
  d.linea('CASCO', [4, 4.5], [6, 4.5]).texto('M3', 5, 4.7);
  for (let i = 0; i < 8; i++) d.linea('', [6.5, 1 + i * 0.25], [7.7, 1 + i * 0.25]);
  d.linea('MUEBLES', [4, 1], [6, 1]).linea('MUEBLES', [4, 1.15], [6, 1.15]);
  return d;
}
const leer = (d: Dibujo) => leerCantidades(d.trazos, d.textos, LOTE.map(pag), 1 / E)!;
const de = (d: Dibujo, clase: ClaseCantidad) => leer(d).filter((h) => h.clase === clase);

describe('leerCantidades', () => {
  it('une cada puerta con su código y mide su hoja', () => {
    expect(de(planta(), 'PUERTA')).toMatchObject([{ codigo: 'P1', cantidad: 1, ancho: 0.8, claro: true }]);
  });

  it('una puerta sin código o sin dibujo queda por confirmar', () => {
    const d = planta().arco('A-Puertas', [6, 2.5], 0.9, 0, Math.PI / 2).texto('P7', 3.5, 5.5);
    expect(de(d, 'PUERTA').filter((h) => !h.claro)).toMatchObject([{ codigo: 'P7', ancho: null }, { codigo: '', ancho: 0.9 }]);
  });

  it('mide los muros por su largo, sin escaleras ni muebles', () => {
    const [perimetro, ...mas] = de(planta(), 'MURO_PERIMETRO');
    expect(mas).toEqual([]);
    // 2 × (7.70 + 5.70)
    expect(Math.abs(perimetro!.cantidad - 26.8)).toBeLessThan(0.8);
    const interiores = de(planta(), 'MURO');
    expect(Math.abs(interiores.reduce((t, h) => t + h.cantidad, 0) - 3.35)).toBeLessThan(0.3);
    expect(interiores.every((h) => h.ancho === 0.15)).toBe(true);
  });

  it('el borde de un balcón es un muro bajo y se confirma', () => {
    const d = planta().texto('BALCÓN', 4, 5.4);
    expect(de(d, 'MURO_BAJO')).toMatchObject([{ claro: false }]);
  });

  it('cuenta los aparatos del baño y no los de otro ambiente', () => {
    expect(de(planta(), 'INODORO')).toMatchObject([{ cantidad: 1 }]);
    expect(de(planta(), 'LAVATORIO')).toMatchObject([{ cantidad: 1 }]);
  });

  it('reconoce una ducha por su sumidero', () => {
    const d = planta().arco('sanitarios', [2.1, 1.6], 0.03, 0, 2 * Math.PI);
    d.linea('sanitarios', [2.08, 1.6], [1.7, 1.2]).linea('sanitarios', [2.1, 1.57], [2.4, 1.2]).linea('sanitarios', [2.12, 1.6], [2.4, 1.9]);
    expect(de(d, 'DUCHA')).toMatchObject([{ cantidad: 1 }]);
  });

  it('lee mamparas y columnas', () => {
    expect(de(planta(), 'MAMPARA')).toMatchObject([{ codigo: 'M3', ancho: 2, alto: null, claro: true }]);
    expect(de(planta(), 'COLUMNA')).toMatchObject([{ cantidad: 1, ancho: 0.25, alto: 0.4 }]);
  });

  it('no adivina en un dibujo lleno de tramas', () => {
    const d = planta();
    for (let i = 0; i < 12_100; i++) d.linea('', [1, i / 3000], [7, i / 3000]);
    expect(leerCantidades(d.trazos, d.textos, LOTE.map(pag), 1 / E)).toBeNull();
  });
});
