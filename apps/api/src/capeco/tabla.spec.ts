import { expect, it } from 'vitest';
import { elegirTabla, leerTabla, porFilas } from './tabla.js';

const documento = (anio: number, precios = 'S/28.95 S/22.68 S/20.54') =>
  `TABLA DE PORCENTAJES 112.20 12.25 COSTO HORA - HOMBRE EN EDIFICACION DEL 01.01.${anio} AL 31.12.${anio}
   CATEGORIAS CONCEPTO OPERARIO OFICIAL PEON 1 Remuneración Básica S/. 89.30 S/. 69.75 S/. 62.80
   Total por día de 8 horas S/231.62 S/181.46 S/164.34 Costo de Hora Hombre (HH) ${precios}
   COSTO HORA - HOMBRE EN EDIFICACION DEL 01.01.${anio} AL 31.12.${anio} BAE Costo de Hora Hombre (HH) S/29.95 S/30.08 S/32.08`;
const de = (anio: number) => leerTabla(documento(anio), 'u')!;

it('lee el cuadro de edificación y no el de alta especialización', () =>
  expect(de(2026)).toEqual({
    operario: '28.95', oficial: '22.68', peon: '20.54', desde: '2026-01-01', hasta: '2026-12-31', url: 'u',
  }));
it('ordena por posición los textos sueltos del PDF', () => {
  const t = (str: string, x: number, y: number) => ({ str, transform: [1, 0, 0, 1, x, y] });
  expect(porFilas([t('S/20.54', 90, 10), t('HH', 5, 11.5), t('Título', 5, 50), t('S/28.95', 40, 10)])).toBe(
    'Título\nHH S/28.95 S/20.54',
  );
});
it.each([
  ['otro documento', 'Convención colectiva 2027. Operario: S/ 4.00'],
  ['cifras en desorden', documento(2026, 'S/20.54 S/22.68 S/28.95')],
  ['cifras imposibles', documento(2026, 'S/931.00 S/22.68 S/20.54')],
  ['cuadro incompleto', documento(2026, 'S/28.95 S/22.68')],
])('rechaza %s', (_, texto) => expect(leerTabla(texto, 'u')).toBeNull());
it('usa la vigente, no la que aún no empieza', () =>
  expect(elegirTabla([de(2027), de(2026)], '2026-12-31')!.desde).toBe('2026-01-01'));
it('desde el 1 de enero usa la nueva', () =>
  expect(elegirTabla([de(2026), de(2027)], '2027-01-01')!.desde).toBe('2027-01-01'));
it('sin la nueva, devuelve la vencida para poder avisar', () =>
  expect(elegirTabla([de(2025), de(2026)], '2027-01-05')!.hasta).toBe('2026-12-31'));
