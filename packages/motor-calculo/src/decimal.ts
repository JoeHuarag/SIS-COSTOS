import Big from 'big.js';

/**
 * Política única de precisión del sistema: aritmética decimal exacta y
 * redondeo comercial (0.5 se aleja de cero). Los importes entran y salen
 * como texto; nunca pasan por números binarios.
 */
export const Decimal = Big();
Decimal.DP = 20;
Decimal.RM = Big.roundHalfUp;
Decimal.strict = false;
export type Decimal = Big;

/** Texto vacío o no numérico cuenta como cero: el usuario aún está escribiendo. */
export function decimal(v: string | null | undefined): Decimal {
  const t = (v ?? '').trim();
  return /^-?\d+(\.\d+)?$/.test(t) ? new Decimal(t) : new Decimal(0);
}

export const DECIMALES_IMPORTE = 2;
export const redondear = (v: Decimal, decimales = DECIMALES_IMPORTE): string =>
  v.toFixed(decimales);
