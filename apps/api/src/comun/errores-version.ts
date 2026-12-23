import { ConflictException } from '@nestjs/common';

/** Comprueba el resultado de un updateMany filtrado por versión. */
export function exigirVersion({ count }: { count: number }): void {
  if (!count)
    throw new ConflictException('Otra persona guardó cambios antes. Recargue e intente otra vez');
}
