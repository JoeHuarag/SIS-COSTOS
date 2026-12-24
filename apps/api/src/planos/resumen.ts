import { type Escala, type Medida, resumirPlano } from '@construct-cost/motor-calculo';

/** Las áreas siempre las calcula el servidor desde los puntos guardados. */
export const resumenDe = (p: { medidas: unknown; escalas: unknown }) =>
  resumirPlano(p.medidas as Medida[], p.escalas as Escala[]);
