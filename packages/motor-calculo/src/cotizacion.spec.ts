import { describe, expect, it } from 'vitest';
import {
  calcularCotizacion,
  type DatosCotizacion,
  estimarMetrado,
  type PartidaCotizacion,
} from './cotizacion.js';
import { Decimal } from './decimal.js';

const partida = (id: string, p: Partial<PartidaCotizacion> = {}): PartidaCotizacion => ({
  id,
  seccionId: 'a',
  incluida: true,
  unidad: 'm²',
  metodo: null,
  cantidadBase: null,
  metradoManual: '1',
  precioManual: '100',
  apu: null,
  ...p,
});
const datos = (d: Partial<DatosCotizacion> = {}): DatosCotizacion => ({
  areas: ['100'],
  tasas: { contingencia: '0', imprevistos: '0', transporte: '0', gastosGenerales: '10', utilidad: '8', igv: '18' },
  descuentoModo: 'MONTO',
  descuento: '0',
  secciones: [
    { id: 'a', padreId: null, incluida: true },
    { id: 'h', padreId: 'a', incluida: true },
  ],
  partidas: [partida('1'), partida('2', { seccionId: 'h', precioManual: '300' })],
  ...d,
});

describe('estimarMetrado', () => {
  it.each([
    ['AREA_TOTAL', ['90'], '20.539', '43.36', 'm²'],
    ['PERIMETRO', ['90'], '36.986', '38', 'm'],
    ['FACHADA', ['90'], '114.113', '234.48', 'm²'],
    ['AREA_TOTAL', ['90'], '5.000', '10', 'und'],
    ['NIVELES', ['90'], '4.000', '8', 'und'],
    ['AREA_TOTAL', ['95', '95'], '3.000', '3', 'und'],
    ['FIJO', ['0'], '0.000', '1', 'und'],
  ] as const)('%s con %j da %s, como el Excel', (metodo, areas, esperado, base, unidad) =>
    expect(estimarMetrado(metodo, base, unidad, areas)).toBe(esperado),
  );

  it('admite un área distinta por piso', () => {
    expect(estimarMetrado('AREA_TOTAL', '190', 'm²', ['100', '60'])).toBe('160.000');
    expect(estimarMetrado('AREA_PLANTA', '95', 'm²', ['100', '60'])).toBe('100.000');
  });
});

describe('calcularCotizacion', () => {
  it('suma en cadena hasta el total', () => {
    expect(calcularCotizacion(datos())).toMatchObject({
      costoDirecto: '400.00',
      gastosGenerales: '40.00',
      utilidad: '32.00',
      subtotal: '472.00',
      igv: '84.96',
      total: '556.96',
      porM2: '5.57',
    });
  });

  it('resta el descuento antes del IGV y nunca deja un total negativo', () => {
    const r = calcularCotizacion(datos({ descuentoModo: 'PORCENTAJE', descuento: '10' }));
    expect(r).toMatchObject({ descuento: '47.20', baseImponible: '424.80', igv: '76.46', total: '501.26' });
    expect(calcularCotizacion(datos({ descuento: '9999' })).total).toBe('0.00');
  });

  it('apagar una especialidad apaga sus subespecialidades', () => {
    const r = calcularCotizacion(
      datos({
        secciones: [
          { id: 'a', padreId: null, incluida: false },
          { id: 'h', padreId: 'a', incluida: true },
        ],
      }),
    );
    expect(r.costoDirecto).toBe('0.00');
    expect(r.partidas['2']).toMatchObject({ activa: false, parcial: '0.00', precioUnitario: '300.00' });
    expect(r.secciones['a']!.participacion).toBe('0.0');
  });

  it('la especialidad acumula a sus subespecialidades', () => {
    const r = calcularCotizacion(datos());
    expect(r.secciones['a']).toMatchObject({ total: '400.00', participacion: '100.0' });
    expect(r.secciones['h']).toMatchObject({ total: '300.00', participacion: '75.0' });
  });

  it('el desglose por rubro suma el costo directo', () => {
    const apu = {
      horasJornada: '8',
      rendimiento: null,
      lineas: (['MATERIAL', 'MANO_OBRA', 'EQUIPO'] as const).map((tipo, i) => ({
        tipo,
        modo: 'CANTIDAD' as const,
        valor: `0.${i + 3}37`,
        desperdicio: '3',
        precio: '7.77',
      })),
    };
    const partidas = Array.from({ length: 200 }, (_, i) =>
      partida(`${i}`, { metradoManual: `${i}.${i}7`, precioManual: i % 5 ? null : '3.33', apu }),
    );
    const r = calcularCotizacion(datos({ partidas }));
    const suma = Object.values(r.porRubro).reduce((t, v) => t.plus(v), new Decimal(0));
    expect(suma.toFixed(2)).toBe(r.costoDirecto);
  });

  it('sin área no divide entre cero', () => {
    expect(calcularCotizacion(datos({ areas: [] })).porM2).toBe('0.00');
  });
});
