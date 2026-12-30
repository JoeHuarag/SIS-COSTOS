import { type Cantidad, type Escala, type Medida, resumirCantidades, resumirPlano } from '@construct-cost/motor-calculo';

/** Las áreas siempre las calcula el servidor desde los puntos guardados. */
export const resumenDe = (p: { medidas: unknown; escalas: unknown }) =>
  resumirPlano(p.medidas as Medida[], p.escalas as Escala[]);

export function cantidadesDe(p: {
  medidas: unknown;
  escalas: unknown;
  cantidades: unknown;
  alturaMuros: object | string | null;
}) {
  const { areas, pendientes } = resumenDe(p);
  if (pendientes.length) return { metrados: {}, pendientes: [] };
  return resumirCantidades(p.cantidades as Cantidad[], p.medidas as Medida[], areas, p.alturaMuros === null ? null : String(p.alturaMuros));
}
