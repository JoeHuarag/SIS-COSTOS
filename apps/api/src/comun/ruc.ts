const PESOS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** Valida longitud, prefijo y dígito verificador de un RUC peruano. */
export function rucValido(ruc: string): boolean {
  if (!/^(10|15|16|17|20)\d{9}$/.test(ruc)) return false;
  const suma = PESOS.reduce((total, peso, i) => total + peso * Number(ruc[i]), 0);
  return (11 - (suma % 11)) % 10 === Number(ruc[10]);
}
