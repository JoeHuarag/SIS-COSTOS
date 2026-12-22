import { randomInt } from 'node:crypto';

// Sin caracteres que se confunden al dictarlos o copiarlos (0/O, 1/l/I).
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

/** Clave temporal: Keycloak obliga a cambiarla en el primer ingreso. */
export function claveTemporal(): string {
  const caracteres = Array.from({ length: 16 }, () => ALFABETO[randomInt(ALFABETO.length)]);
  return caracteres.join('').replace(/(.{4})(?=.)/g, '$1-');
}
