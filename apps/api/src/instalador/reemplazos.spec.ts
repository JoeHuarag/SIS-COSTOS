import { calcularCotizacion } from '@construct-cost/motor-calculo';
import { describe, expect, it } from 'vitest';
import { elegirPartidas } from '../cotizaciones/estimacion.js';
import { INSUMOS, METRADOS, PARTIDAS } from './datos-excel.js';
import { PARTIDAS_MAESTRO } from './datos-maestro.js';
import { lineasDe } from './maestro.js';
import { gruposDeReemplazos, REEMPLAZOS } from './reemplazos.js';

const sinReemplazo = ['Protección de pisos', 'Cama de arena', 'Subbase granular', 'Tablero eléctrico'];

describe('reemplazo de las partidas del Excel', () => {
  it('cubre todas menos las que no tienen equivalente', () => {
    const nombres = REEMPLAZOS.map((r) => r[0]);
    expect(new Set(nombres).size).toBe(nombres.length);
    expect([...nombres, ...sinReemplazo].sort()).toEqual(PARTIDAS.map((p) => p[1]).sort());
  });

  it('cada partida nueva existe y toma su metrado de una sola del Excel', () => {
    const conMetrado = REEMPLAZOS.flatMap((r) => r[1].filter((x) => x[1]).map((x) => x[0]));
    expect(new Set(conMetrado).size).toBe(conMetrado.length);
    for (const [, nuevas] of REEMPLAZOS)
      for (const [codigo] of nuevas) {
        expect(PARTIDAS_MAESTRO.some((p) => p[0] === codigo), codigo).toBe(true);
        expect(conMetrado, codigo).toContain(codigo);
      }
  });

  it('imprimación y pinturas forman un solo grupo', () => {
    const grupo = gruposDeReemplazos().find((g) => g.some((r) => r[0] === 'Imprimación'))!;
    expect(grupo.map((r) => r[0]).sort()).toEqual(['Imprimación', 'Pintura de cielo raso', 'Pintura interior, dos manos']);
    expect(gruposDeReemplazos().flat()).toHaveLength(REEMPLAZOS.length);
  });

  it('estima una vivienda de 3 pisos de 100 m²', () => {
    const base = { rendimiento: null, horasJornada: '8' };
    const viejas = METRADOS.map(([nombre, metodo, cantidadBase, sugerida]) => {
      const p = PARTIDAS.find((x) => x[1] === nombre)!;
      const linea = { modo: 'CANTIDAD' as const, desperdicio: '0' };
      const lineas = [
        ...p[3].map(([n, valor]) => ({ ...linea, tipo: 'MATERIAL' as const, valor, precio: INSUMOS.find((i) => i[0] === n)![2] })),
        { ...linea, tipo: 'MANO_OBRA' as const, valor: p[4], precio: '20' },
      ];
      return { id: nombre, unidad: p[2], metodo, cantidadBase, incluida: sugerida, reemplaza: [] as string[], apu: { ...base, lineas } };
    });
    const nuevas = REEMPLAZOS.flatMap(([nombre, l]) => l.filter((x) => x[1]).map(([codigo, factor]) => {
      const p = PARTIDAS_MAESTRO.find((x) => x[0] === codigo)!;
      const vieja = viejas.find((x) => x.id === nombre)!;
      return {
        ...vieja,
        id: codigo,
        unidad: p[2],
        cantidadBase: String(+(Number(vieja.cantidadBase) * factor).toFixed(4)),
        reemplaza: REEMPLAZOS.filter((r) => r[1].some((x) => x[0] === codigo)).map((r) => r[0]),
        apu: { ...base, rendimiento: p[3], lineas: lineasDe(p).map(({ insumo, ...x }) => ({ ...x, tipo: insumo.tipo, precio: insumo.precio })) },
      };
    }));
    const elegidas = elegirPartidas([...viejas, ...nuevas].map((p) => ({ ...p, especialidadId: 's' })) as never) as unknown as typeof viejas;
    const r = calcularCotizacion({
      areas: ['100', '100', '100'],
      tasas: { contingencia: '0', imprevistos: '0', transporte: '0', gastosGenerales: '10', utilidad: '8', igv: '18' },
      descuentoModo: 'MONTO',
      descuento: '0',
      secciones: [{ id: 's', padreId: null, incluida: true }],
      partidas: elegidas.map((p) => ({ ...p, seccionId: 's', metradoManual: null, precioManual: null })),
    });
    const deExcel = elegidas.filter((p) => p.incluida && !p.reemplaza.length).map((p) => p.id);
    expect(deExcel).toEqual(['Trazo y replanteo', 'Relleno compactado', 'Impermeabilización', 'Ventana de aluminio', 'Lavatorio instalado', 'Limpieza final']);
    expect(elegidas.filter((p) => p.incluida)).toHaveLength(41);
    expect({ costoDirecto: r.costoDirecto, total: r.total, porM2: r.porM2 }).toEqual({ costoDirecto: '393157.73', total: '547432.82', porM2: '1824.78' });
  });
});
