/** COT-2026-0001, y COT-2026-0001-V2 desde la segunda versión. */
export const numero = (c: { anio: number; correlativo: number; revision: number }) =>
  `COT-${c.anio}-${String(c.correlativo).padStart(4, '0')}${c.revision > 1 ? `-V${c.revision}` : ''}`;
