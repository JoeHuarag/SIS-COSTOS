import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

export const Recortar = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
export const VacioANulo = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));

/** Porcentaje como texto: 0 a 100 con hasta dos decimales. */
export const EsPorcentaje = () =>
  Matches(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, {
    message: '$property debe estar entre 0 y 100, con 2 decimales',
  });

/** Número no negativo como texto. Los decimales nunca viajan como número binario. */
export const EsDecimal = (enteros: number, decimales: number) =>
  Matches(new RegExp(`^\\d{1,${enteros}}(\\.\\d{1,${decimales}})?$`), {
    message: `$property debe ser un número positivo con hasta ${decimales} decimales`,
  });
