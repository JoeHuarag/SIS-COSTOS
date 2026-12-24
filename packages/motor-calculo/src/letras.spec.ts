import { expect, it } from 'vitest';
import { importeEnLetras } from './letras.js';

it.each([
  ['0.00', 'CERO CON 00/100'],
  ['1.05', 'UNO CON 05/100'],
  ['21.00', 'VEINTIUNO CON 00/100'],
  ['100.00', 'CIEN CON 00/100'],
  ['1234.50', 'MIL DOSCIENTOS TREINTA Y CUATRO CON 50/100'],
  ['21000.00', 'VEINTIÚN MIL CON 00/100'],
  ['31101.10', 'TREINTA Y UN MIL CIENTO UNO CON 10/100'],
  ['547432.82', 'QUINIENTOS CUARENTA Y SIETE MIL CUATROCIENTOS TREINTA Y DOS CON 82/100'],
  ['1000000.00', 'UN MILLÓN CON 00/100'],
  ['2100500.00', 'DOS MILLONES CIEN MIL QUINIENTOS CON 00/100'],
  ['1001000000.00', 'MIL UN MILLONES CON 00/100'],
])('%s', (n, letras) => expect(importeEnLetras(n, 'SOLES')).toBe(`${letras} SOLES`));
