import { describe, expect, it } from 'vitest';
import { type Cantidad, type ClaseCantidad, resumirCantidades } from './cantidades.js';
import type { Medida } from './plano.js';

const contorno = (id: string, pisos: number[]): Medida => ({ id, pagina: 1, tipo: 'AREA', nombre: id, pisos, puntos: [] });
const c = (clase: ClaseCantidad, cantidad: string, ancho: string | null = null, alto: string | null = null, mas: Partial<Cantidad> = {}): Cantidad => ({
  id: `${clase}${cantidad}${ancho}`, medidaId: 'tipica', clase, codigo: '', cantidad, ancho, alto, confirmada: true, lugares: [], ...mas,
});
const DOS = [contorno('tipica', [1, 2])];
const AREAS = ['50', '50'];
const planta = [
  c('PUERTA', '3', '0.8'),
  c('INODORO', '1'),
  c('VENTANA', '1', '2', '1', { codigo: 'V1' }),
  c('MAMPARA', '1', '2.5', '2.4', { codigo: 'M1' }),
  c('MURO', '10', '0.15'),
  c('MURO_PERIMETRO', '20', '0.15'),
  c('MURO_PERIMETRO', '5', '0.25'),
  c('MURO_BAJO', '4', '0.15', '1'),
  c('COLUMNA', '4', '0.25', '0.4'),
];

describe('cantidades del plano', () => {
  it('multiplica por los pisos y convierte a metrados', () => {
    expect(resumirCantidades(planta, DOS, AREAS, '2.5')).toEqual({
      pendientes: [],
      metrados: {
        PUERTAS: '6.000',
        INODOROS: '2.000',
        VENTANAS: '4.000',
        MAMPARAS: '12.000',
        // 2 pisos × (30 m × 2.50 + 4 m × 1.00) − 4 m² de ventanas
        MURO_SOGA: '154.000',
        MURO_CABEZA: '25.000',
        // 2 × (10 × 2 caras + 25) × 2.50 + 8 − 4
        TARRAJEO_INTERIOR: '229.000',
        PINTURA_INTERIOR: '229.000',
        EMPASTADO: '329.000',
        CONCRETO_COLUMNAS: '2.000',
        ENCOFRADO_COLUMNAS: '26.000',
      },
    });
  });

  it('sin altura no inventa muros ni columnas', () => {
    const r = resumirCantidades(planta, DOS, AREAS, null);
    expect(Object.keys(r.metrados)).toEqual(['PUERTAS', 'INODOROS', 'VENTANAS', 'MAMPARAS']);
    expect(r.pendientes).toEqual(['Escriba la altura de piso a techo para medir muros y columnas.']);
  });

  it('lo que falta confirmar o medir no entra', () => {
    const r = resumirCantidades(
      [c('PUERTA', '3'), c('PUERTA', '1', '0.9', null, { confirmada: false }), c('VENTANA', '1', '2', null, { codigo: 'V8' })],
      DOS, AREAS, null,
    );
    expect(r.metrados).toEqual({ PUERTAS: '6.000' });
    expect(r.pendientes).toEqual([
      '1 por confirmar. No entran al presupuesto hasta marcarlas.',
      'Falta el ancho o el alto de V8.',
    ]);
  });

  it('con un piso sin leer sigue estimando', () => {
    const r = resumirCantidades(planta, [...DOS, contorno('azotea', [3])], [...AREAS, '30'], '2.5');
    expect(r.metrados).toEqual({});
    expect(r.pendientes).toEqual(['Faltan las cantidades del piso 3. Mientras tanto todo se estima por área.']);
  });

  it('un plano sin cantidades no cambia nada', () => {
    expect(resumirCantidades([], DOS, AREAS, null)).toEqual({ metrados: {}, pendientes: [] });
  });
});
