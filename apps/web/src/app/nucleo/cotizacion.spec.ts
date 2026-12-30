import { calcularCotizacion } from '@construct-cost/motor-calculo';
import { describe, expect, it } from 'vitest';
import { advertencias, avance, type Cotizacion, paraCalcular, type PartidaCotizada } from './cotizacion';

const partida = (p: Partial<PartidaCotizada>): PartidaCotizada => ({
  id: 'p',
  seccionId: 's',
  incluida: true,
  unidad: 'm²',
  metodo: 'AREA_TOTAL',
  cantidadBase: '190',
  metradoManual: null,
  precioManual: '10',
  apu: null,
  origenId: null,
  origenPlano: null,
  codigo: '1',
  nombre: 'Zapatas',
  especificacion: null,
  ...p,
});
const revisar = (p: Partial<PartidaCotizada>, areas = ['100']) => {
  const c = {
    areas,
    margenes: null,
    secciones: [{ id: 's', padreId: null, incluida: true, codigo: '1', nombre: 'S' }],
    partidas: [partida(p)],
  } as unknown as Cotizacion;
  return advertencias(c, calcularCotizacion(paraCalcular(c))).join(' ');
};

describe('avance', () => {
  const pasos = (partidas: PartidaCotizada[]) => {
    const c = {
      areas: ['100'],
      margenes: null,
      secciones: [{ id: 's', padreId: null, incluida: true, codigo: '1', nombre: 'S' }],
      partidas,
    } as unknown as Cotizacion;
    return avance(c, calcularCotizacion(paraCalcular(c))).map((p) => (p.listo ? 'listo' : p.detalle));
  };
  it('empieza por agregar partidas', () =>
    expect(pasos([])).toEqual(['Agregue la primera', 'Pendiente', 'Pendiente', 'Pendiente']));
  it('pide el metrado y el precio que faltan', () => {
    expect(pasos([partida({ cantidadBase: '0' })])).toEqual(['listo', 'Falta 1 por llenar', 'Pendiente', 'Pendiente']);
    expect(pasos([partida({ precioManual: '0' })])).toEqual(['listo', 'listo', 'Falta 1 por cotizar', 'Pendiente']);
  });
  it('completa queda lista para aprobar', () =>
    expect(pasos([partida({})])).toEqual(['listo', 'listo', 'listo', 'Lista para aprobar']));
});

describe('advertencias', () => {
  it('no molesta cuando todo está bien', () => expect(revisar({})).toBe(''));
  it('avisa si se estima un edificio alto', () => {
    expect(revisar({}, Array(4).fill('100'))).toContain('hasta 3 pisos');
    expect(revisar({ metradoManual: '5' }, Array(4).fill('100'))).toBe('');
  });
  it('avisa de cantidades y precios en cero', () => {
    expect(revisar({ cantidadBase: '0' })).toContain('Falta el metrado de: Zapatas');
    expect(revisar({ precioManual: '0' })).toContain('Falta el precio de: Zapatas');
  });
  it('avisa si falta cotizar un insumo, salvo que haya precio manual', () => {
    const linea = { tipo: 'MATERIAL', modo: 'CANTIDAD', valor: '1', desperdicio: '0', simulado: false } as const;
    const apu = {
      horasJornada: '8',
      rendimiento: null,
      lineas: [
        { ...linea, precio: '5' },
        { ...linea, precio: '0' },
      ],
    };
    expect(revisar({ apu, precioManual: null })).toContain('incompleto: Zapatas');
    expect(revisar({ apu })).toBe('');
  });
  it('ignora lo excluido', () => expect(revisar({ cantidadBase: '0', incluida: false })).toBe(''));
});
