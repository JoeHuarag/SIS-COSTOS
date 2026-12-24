const HASTA_29 =
  'CERO UNO DOS TRES CUATRO CINCO SEIS SIETE OCHO NUEVE DIEZ ONCE DOCE TRECE CATORCE QUINCE DIECISÉIS DIECISIETE DIECIOCHO DIECINUEVE VEINTE VEINTIUNO VEINTIDÓS VEINTITRÉS VEINTICUATRO VEINTICINCO VEINTISÉIS VEINTISIETE VEINTIOCHO VEINTINUEVE'.split(
    ' ',
  );
const DECENAS = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const CENTENAS =
  ' CIENTO DOSCIENTOS TRESCIENTOS CUATROCIENTOS QUINIENTOS SEISCIENTOS SETECIENTOS OCHOCIENTOS NOVECIENTOS'.split(' ');

function hasta999(n: number): string {
  if (n === 100) return 'CIEN';
  const resto = n % 100;
  const menor =
    resto < 30 ? HASTA_29[resto]! : DECENAS[Math.floor(resto / 10)]! + (resto % 10 ? ` Y ${HASTA_29[resto % 10]}` : '');
  return [CENTENAS[Math.floor(n / 100)], resto || !n ? menor : ''].filter(Boolean).join(' ');
}
/** UNO se acorta delante de un sustantivo: VEINTIÚN MIL, UN MILLÓN. */
const corto = (t: string) => t.replace(/VEINTIUNO$/, 'VEINTIÚN').replace(/UNO$/, 'UN');

function enLetras(n: number): string {
  if (n < 1000) return hasta999(n);
  if (n < 1e6) {
    const miles = Math.floor(n / 1000);
    const resto = n % 1000;
    return (miles === 1 ? 'MIL' : `${corto(hasta999(miles))} MIL`) + (resto ? ` ${hasta999(resto)}` : '');
  }
  if (n < 1e12) {
    const millones = Math.floor(n / 1e6);
    const resto = n % 1e6;
    return (millones === 1 ? 'UN MILLÓN' : `${corto(enLetras(millones))} MILLONES`) + (resto ? ` ${enLetras(resto)}` : '');
  }
  const billones = Math.floor(n / 1e12);
  const resto = n % 1e12;
  return (billones === 1 ? 'UN BILLÓN' : `${corto(enLetras(billones))} BILLONES`) + (resto ? ` ${enLetras(resto)}` : '');
}

/** «1234.50» → MIL DOSCIENTOS TREINTA Y CUATRO CON 50/100 SOLES */
export function importeEnLetras(importe: string, moneda: string): string {
  const [entero = '0', centimos = '00'] = importe.split('.');
  return `${enLetras(Number(entero))} CON ${centimos.padEnd(2, '0')}/100 ${moneda}`;
}
